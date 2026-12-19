import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type UserConfig } from 'tsdown';

/** 仓库根目录，用于精确匹配共享源码模块的路径别名。 */
const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

/** 平台种子模块：宿主冻结模块表提供的浏览器模块，bundle 必须保持 external。 */
const PLATFORM_MODULES = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-web-react',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-attachment',
  '@deepseek-ai/dsh-client-schema-form',
] as const;

/** 浏览器产物注册 id，必须与 package.json 的 name 一致。 */
const CLIENT_ID = 'dsh-plugin-practical-tool-bundle';

/** 分包间共享代理定义：把包内模块或外部依赖重定向到已由宿主预加载的 `deps` 分包导出。 */
export interface SharedChunkAlias {
  /** 待拦截的模块 specifier 或仓库绝对文件路径。 */
  readonly target: string;
  /** 目标分包相对引用（须同时列在 `deps` 中），例如 `./client.cm-core.js`。 */
  readonly chunkSpecifier: `./client.${string}.js`;
  /** 当目标模块从分包命名空间字段读取时指定属性名；整包直转时省略。 */
  readonly exportProperty?: string;
}

/** 单个浏览器按需分包构建描述。 */
export interface ClientChunkSpec {
  /** 输出文件名，必须符合 `client.<name>.js`。 */
  readonly fileName: `client.${string}.js`;
  /** 入口源码路径。 */
  readonly entry: string;
  /** 由宿主在 materialize 前并行拉取的前置分包依赖。 */
  readonly deps?: readonly `./client.${string}.js`[];
  /** 重定向到前置分包单例的共享依赖映射。 */
  readonly aliases?: readonly SharedChunkAlias[];
  /** 分包专用的 Rolldown 构建插件。 */
  readonly extraPlugins?: readonly unknown[];
}

/** 归一化路径为 POSIX 小写（Windows 盘符路径大小写无关）以便精确比对。 */
function normalizeFsPath(value: string): string {
  const resolved = path.resolve(value).replaceAll('\\', '/');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * 为 `client.cm-core.js` 解析 CodeMirror/Lezer 传递单例依赖（`@lezer/common`、`@lezer/lr`、
 * `@codemirror/autocomplete`），无需在 package.json 重复声明直接依赖。
 */
function createCmTransitivePlugin() {
  const req = createRequire(import.meta.url);
  const langImporter = req.resolve('@codemirror/language');
  const yamlImporter = req.resolve('@codemirror/lang-yaml');
  const VIRTUAL_ID = '\0dsh-cm-transitive';

  const importerByPkg: Readonly<Record<string, string>> = {
    '@lezer/common': langImporter,
    '@lezer/lr': langImporter,
    '@codemirror/autocomplete': yamlImporter,
  };

  return {
    name: 'dsh-cm-transitive',
    resolveId(
      this: {
        resolve(
          source: string,
          importer?: string,
          options?: { skipSelf?: boolean },
        ): Promise<unknown>;
      },
      source: string,
      importer: string | undefined,
    ) {
      if (source === 'virtual:cm-transitive') return VIRTUAL_ID;
      if (importer === VIRTUAL_ID && source in importerByPkg) {
        return this.resolve(source, importerByPkg[source], { skipSelf: true });
      }
      return null;
    },
    load(id: string) {
      if (id !== VIRTUAL_ID) return null;
      return [
        "import * as lezerCommon from '@lezer/common';",
        "import * as lezerLr from '@lezer/lr';",
        "import * as cmAutocomplete from '@codemirror/autocomplete';",
        'export { cmAutocomplete, lezerCommon, lezerLr };',
      ].join('\n');
    },
  };
}

/** 构造 Rolldown 虚拟代理插件，将共享模块定向到 `__dshRequire(chunkSpecifier)`。 */
function createSharedChunkAliasPlugin(aliases: readonly SharedChunkAlias[]) {
  if (aliases.length === 0) return undefined;

  const bareMap = new Map<string, SharedChunkAlias>();
  const pathMap = new Map<string, SharedChunkAlias>();
  for (const alias of aliases) {
    if (alias.target.startsWith('src/') || alias.target.startsWith('./src/')) {
      pathMap.set(normalizeFsPath(path.join(ROOT_DIR, alias.target)), alias);
    } else {
      bareMap.set(alias.target, alias);
    }
  }

  const VIRTUAL_PREFIX = '\0dsh-chunk-proxy:';
  const proxyEntries = new Map<string, SharedChunkAlias>();

  return {
    name: 'dsh-shared-chunk-alias',
    resolveId(source: string, importer: string | undefined) {
      const byBare = bareMap.get(source);
      if (byBare !== undefined) {
        const key = `${VIRTUAL_PREFIX}${byBare.target}`;
        proxyEntries.set(key, byBare);
        return key;
      }
      if (importer !== undefined && (source.startsWith('.') || path.isAbsolute(source))) {
        const baseDir = importer.startsWith(VIRTUAL_PREFIX) ? ROOT_DIR : path.dirname(importer);
        const candidate = normalizeFsPath(path.resolve(baseDir, source));
        const byPath = pathMap.get(candidate);
        if (byPath !== undefined) {
          const key = `${VIRTUAL_PREFIX}${candidate}`;
          proxyEntries.set(key, byPath);
          return key;
        }
      }
      return null;
    },
    load(id: string) {
      const alias = proxyEntries.get(id);
      if (alias === undefined) return null;
      const lookup =
        alias.exportProperty !== undefined
          ? `__dshRequire(${JSON.stringify(alias.chunkSpecifier)})[${JSON.stringify(alias.exportProperty)}]`
          : `__dshRequire(${JSON.stringify(alias.chunkSpecifier)})`;
      return `module.exports = ${lookup};`;
    },
  };
}

/** 构造单个浏览器端入口或按需分包的 tsdown 配置。 */
function buildClientBundleConfig(options: {
  readonly name: string;
  readonly entry: string;
  readonly fileName: string;
  readonly chunkName?: `client.${string}.js`;
  readonly deps?: readonly `./client.${string}.js`[];
  readonly aliases?: readonly SharedChunkAlias[];
  readonly extraPlugins?: readonly unknown[];
}): UserConfig {
  const headerFields = [
    `id: ${JSON.stringify(CLIENT_ID)}`,
    ...(options.chunkName !== undefined ? [`chunk: ${JSON.stringify(options.chunkName)}`] : []),
    ...(options.deps !== undefined && options.deps.length > 0
      ? [`deps: ${JSON.stringify(options.deps)}`]
      : []),
  ].join(', ');
  const aliasPlugin = createSharedChunkAliasPlugin(options.aliases ?? []);
  const plugins = [
    ...(options.extraPlugins ?? []),
    ...(aliasPlugin !== undefined ? [aliasPlugin] : []),
  ];

  return {
    name: `${CLIENT_ID}/${options.name}`,
    entry: { [options.name]: options.entry },
    outDir: 'dist',
    format: 'cjs',
    platform: 'browser',
    target: 'es2024',
    dts: false,
    clean: false,
    define: {
      'process.env.VITEST': 'false',
    },
    deps: {
      // 平台种子不得内联；其余模块或由 aliasPlugin 代理，或内联到当前分包
      neverBundle: [...PLATFORM_MODULES],
      alwaysBundle: (id: string) => !(PLATFORM_MODULES as readonly string[]).includes(id),
    },
    ...(plugins.length > 0 ? { plugins: plugins as UserConfig['plugins'] } : {}),
    outputOptions: {
      entryFileNames: options.fileName,
      banner: `window.__ModuleLoader__.load({ ${headerFields}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro:
        'var __dshRequire = require; var module = { exports: {} }; var exports = module.exports;',
    },
  };
}

/** `sidebar-file-tools` 子分包共用的单例状态与轻工具别名映射。 */
const SFT_SHARED_ALIASES: readonly SharedChunkAlias[] = [
  'src/client/sidebar-file-tools/shared-entry.ts',
  'src/client/sidebar-file-tools/draft-store.ts',
  'src/client/sidebar-file-tools/editor-shortcut-bridge.ts',
  'src/client/sidebar-file-tools/text-quote-jump.ts',
  'src/client/sidebar-file-tools/file-ops-api.ts',
  'src/client/sidebar-file-tools/file-clipboard.ts',
  'src/client/sidebar-file-tools/font-size.ts',
  'src/client/sidebar-file-tools/language-meta.ts',
  'src/client/sidebar-file-tools/tab-title-and-close.tsx',
  'src/client/sidebar-file-tools/tab-sync.ts',
  'src/client/sidebar-file-tools/text-quote-format.ts',
  'src/client/sidebar-file-tools/sft-styles.ts',
  'src/client/locales.ts',
  'src/rows.ts',
].map((target) => ({ target, chunkSpecifier: './client.sft-shared.js' as const }));

/** CodeMirror 6 与 Lezer 核心单例包映射，统一重定向到 `./client.cm-core.js`。 */
const CM_CORE_ALIASES: readonly SharedChunkAlias[] = [
  {
    target: '@codemirror/autocomplete',
    chunkSpecifier: './client.cm-core.js',
    exportProperty: 'cmAutocomplete',
  },
  {
    target: '@codemirror/commands',
    chunkSpecifier: './client.cm-core.js',
    exportProperty: 'cmCommands',
  },
  {
    target: '@codemirror/language',
    chunkSpecifier: './client.cm-core.js',
    exportProperty: 'cmLanguage',
  },
  {
    target: '@codemirror/search',
    chunkSpecifier: './client.cm-core.js',
    exportProperty: 'cmSearch',
  },
  { target: '@codemirror/state', chunkSpecifier: './client.cm-core.js', exportProperty: 'cmState' },
  { target: '@codemirror/view', chunkSpecifier: './client.cm-core.js', exportProperty: 'cmView' },
  { target: '@lezer/common', chunkSpecifier: './client.cm-core.js', exportProperty: 'lezerCommon' },
  {
    target: '@lezer/highlight',
    chunkSpecifier: './client.cm-core.js',
    exportProperty: 'lezerHighlight',
  },
  { target: '@lezer/lr', chunkSpecifier: './client.cm-core.js', exportProperty: 'lezerLr' },
];

const LANG_CSS_ALIAS: SharedChunkAlias = {
  target: '@codemirror/lang-css',
  chunkSpecifier: './client.lang-css.js',
  exportProperty: 'cmLangCss',
};

const LANG_JS_ALIAS: SharedChunkAlias = {
  target: '@codemirror/lang-javascript',
  chunkSpecifier: './client.lang-javascript.js',
  exportProperty: 'cmLangJavascript',
};

const LANG_HTML_ALIAS: SharedChunkAlias = {
  target: '@codemirror/lang-html',
  chunkSpecifier: './client.lang-html.js',
  exportProperty: 'cmLangHtml',
};

/** 按阶段逐步注册的浏览器按需分包清单。 */
const CLIENT_CHUNKS: readonly ClientChunkSpec[] = [
  {
    fileName: 'client.sweeper.js',
    entry: 'src/client/sweeper.tsx',
  },
  {
    fileName: 'client.restart.js',
    entry: 'src/client/restart.tsx',
  },
  {
    fileName: 'client.mobile.js',
    entry: 'src/client/mobile.ts',
  },
  {
    fileName: 'client.perf-optimization.js',
    entry: 'src/client/perf-optimization.ts',
  },
  {
    fileName: 'client.official-features.js',
    entry: 'src/client/official-features.tsx',
  },
  {
    fileName: 'client.official-config.js',
    entry: 'src/client/official-config-panel.tsx',
  },
  {
    fileName: 'client.agent-optimization.js',
    entry: 'src/client/agent-optimization.tsx',
  },
  {
    fileName: 'client.sft-shared.js',
    entry: 'src/client/sidebar-file-tools/shared-entry.ts',
  },
  {
    fileName: 'client.sft-dir-browser.js',
    entry: 'src/client/sidebar-file-tools/dir-browser-tab.tsx',
    deps: ['./client.sft-shared.js'],
    aliases: SFT_SHARED_ALIASES,
  },
  {
    fileName: 'client.sft-draft-preview.js',
    entry: 'src/client/sidebar-file-tools/draft-preview.tsx',
    deps: ['./client.sft-shared.js'],
    aliases: SFT_SHARED_ALIASES,
  },
  {
    fileName: 'client.sidebar-file-tools.js',
    entry: 'src/client/sidebar-file-tools/index.tsx',
    deps: ['./client.sft-shared.js'],
    aliases: SFT_SHARED_ALIASES,
  },
  {
    fileName: 'client.cm-core.js',
    entry: 'src/client/sidebar-file-tools/cm-core.ts',
    extraPlugins: [createCmTransitivePlugin()],
  },
  {
    fileName: 'client.editor.js',
    entry: 'src/client/sidebar-file-tools/editor-entry.ts',
    deps: ['./client.cm-core.js', './client.sft-shared.js'],
    aliases: [...CM_CORE_ALIASES, ...SFT_SHARED_ALIASES],
  },
  {
    fileName: 'client.lang-css.js',
    entry: 'src/client/sidebar-file-tools/lang/css.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-javascript.js',
    entry: 'src/client/sidebar-file-tools/lang/javascript.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-html.js',
    entry: 'src/client/sidebar-file-tools/lang/html.ts',
    deps: ['./client.cm-core.js', './client.lang-css.js', './client.lang-javascript.js'],
    aliases: [...CM_CORE_ALIASES, LANG_CSS_ALIAS, LANG_JS_ALIAS],
  },
  {
    fileName: 'client.lang-json.js',
    entry: 'src/client/sidebar-file-tools/lang/json.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-markdown.js',
    entry: 'src/client/sidebar-file-tools/lang/markdown.ts',
    deps: ['./client.cm-core.js', './client.lang-html.js'],
    aliases: [...CM_CORE_ALIASES, LANG_HTML_ALIAS],
  },
  {
    fileName: 'client.lang-python.js',
    entry: 'src/client/sidebar-file-tools/lang/python.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-sql.js',
    entry: 'src/client/sidebar-file-tools/lang/sql.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-vue.js',
    entry: 'src/client/sidebar-file-tools/lang/vue.ts',
    deps: [
      './client.cm-core.js',
      './client.lang-css.js',
      './client.lang-javascript.js',
      './client.lang-html.js',
    ],
    aliases: [...CM_CORE_ALIASES, LANG_CSS_ALIAS, LANG_JS_ALIAS, LANG_HTML_ALIAS],
  },
  {
    fileName: 'client.lang-xml.js',
    entry: 'src/client/sidebar-file-tools/lang/xml.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
  {
    fileName: 'client.lang-yaml.js',
    entry: 'src/client/sidebar-file-tools/lang/yaml.ts',
    deps: ['./client.cm-core.js'],
    aliases: CM_CORE_ALIASES,
  },
];

/** 宿主入口清单：键名对应 `dist/<name>.mjs`，值为源码路径。 */
export const HOST_ENTRIES = {
  index: 'src/index.ts',
  sweeper: 'src/sweeper/index.ts',
  'reasoning-reset': 'src/reasoning-reset/index.ts',
  'claude-skills': 'src/claude-skills/index.ts',
  restart: 'src/restart/index.ts',
  mobile: 'src/mobile/index.ts',
  'official-features': 'src/official-features/index.ts',
  'codex-behavior': 'src/codex-behavior/index.ts',
  'lite-send-message': 'src/lite-send-message/index.ts',
  'lite-preset': 'src/lite-preset.ts',
  'agent-optimization': 'src/agent-optimization.ts',
  'sidebar-file-tools': 'src/sidebar-file-tools/index.ts',
  'perf-optimization': 'src/perf-optimization/index.ts',
} as const satisfies Record<string, string>;

/** 全部浏览器构建产物文件名（主入口与按需分包）。 */
export const CLIENT_BUNDLE_FILES: readonly string[] = [
  'client.js',
  ...CLIENT_CHUNKS.map((spec) => spec.fileName),
];

/**
 * 两组构建：
 * 1) 每个宿主入口一个 dist/<name>.mjs。宿主依赖保持 external，
 *    `yaml` 打进使用它的入口；类型声明由 tsc -p tsconfig.build.json 生成。
 * 2) 浏览器主入口 dist/client.js 与按需分包 dist/client.<name>.js。
 */
export default defineConfig([
  {
    name: `${CLIENT_ID}/host`,
    entry: { ...HOST_ENTRIES },
    outDir: 'dist',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    deps: {
      // 运行时使用宿主提供的依赖实例
      neverBundle: true,
      // 需要打包进产物的依赖
      alwaysBundle: ['yaml'],
    },
    fixedExtension: true,
    dts: false,
    clean: true,
  },
  buildClientBundleConfig({
    name: 'client',
    entry: 'src/client/index.ts',
    fileName: 'client.js',
  }),
  ...CLIENT_CHUNKS.map((spec) =>
    buildClientBundleConfig({
      name: spec.fileName.replace(/\.js$/, ''),
      entry: spec.entry,
      fileName: spec.fileName,
      chunkName: spec.fileName,
      ...(spec.deps !== undefined ? { deps: spec.deps } : {}),
      ...(spec.aliases !== undefined ? { aliases: spec.aliases } : {}),
      ...(spec.extraPlugins !== undefined ? { extraPlugins: spec.extraPlugins } : {}),
    }),
  ),
]);
