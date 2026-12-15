import { defineConfig } from 'tsdown';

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

/**
 * 两组构建：
 * 1) 每个宿主入口一个 dist/<name>.mjs。宿主依赖保持 external，
 *    `yaml` 打进使用它的入口；类型声明由 tsc -p tsconfig.build.json 生成。
 * 2) 浏览器入口 → dist/client.js。调用
 *    window.__ModuleLoader__.load({ id, factory }) 注册插件，
 *    require 只解析平台种子，其余模块内联。
 */
export default defineConfig([
  {
    name: 'dsh-plugin-practical-tool-bundle/host',
    entry: {
      index: 'src/index.ts',
      sweeper: 'src/sweeper/index.ts',
      'reasoning-reset': 'src/reasoning-reset/index.ts',
      'claude-skills': 'src/claude-skills/index.ts',
      restart: 'src/restart/index.ts',
      mobile: 'src/mobile/index.ts',
      'official-features': 'src/official-features/index.ts',
      'slim-tool-schema': 'src/slim-tool-schema/index.ts',
      'job-background-wait': 'src/job-background-wait/index.ts',
      'codex-behavior': 'src/codex-behavior/index.ts',
      'lite-send-message': 'src/lite-send-message/index.ts',
      'lite-preset': 'src/lite-preset.ts',
      'bash-instead-of-pwsh': 'src/bash-instead-of-pwsh.ts',
      'sidebar-file-tools': 'src/sidebar-file-tools/index.ts',
    },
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
  {
    name: 'dsh-plugin-practical-tool-bundle/client',
    entry: { client: 'src/client/index.ts' },
    outDir: 'dist',
    format: 'cjs',
    platform: 'browser',
    target: 'es2024',
    dts: false,
    clean: false,
    deps: {
      // 平台种子不得内联；其余依赖一律内联
      neverBundle: [...PLATFORM_MODULES],
      alwaysBundle: (id: string) => !(PLATFORM_MODULES as readonly string[]).includes(id),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(CLIENT_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
]);
