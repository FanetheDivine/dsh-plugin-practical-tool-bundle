/**
 * 编辑态注释切换：按语言与文件路径解析注释语法，提供 CodeMirror 语言数据回退与切换命令。
 * 导出 `resolveCommentTokens`、`resolveCommentTokensAt` 与 `commentLanguageData`。
 */
import { EditorState, type Extension } from '@codemirror/state';

/** 当前文件语言的注释语法；缺少行或块标记表示不支持对应切换方式。 */
export interface CommentTokens {
  readonly line?: string;
  readonly block?: {
    readonly open: string;
    readonly close: string;
  };
}

const SLASH_BLOCK: CommentTokens = { line: '//', block: { open: '/*', close: '*/' } };
const SLASH_ONLY: CommentTokens = { line: '//' };
const HASH_ONLY: CommentTokens = { line: '#' };
const HASH_PS_BLOCK: CommentTokens = { line: '#', block: { open: '<#', close: '#>' } };
const HASH_JL_BLOCK: CommentTokens = { line: '#', block: { open: '#=', close: '=#' } };
const HASH_C_BLOCK: CommentTokens = { line: '#', block: { open: '/*', close: '*/' } };
const SQL_TOKENS: CommentTokens = { line: '--', block: { open: '/*', close: '*/' } };
const LUA_TOKENS: CommentTokens = { line: '--', block: { open: '--[[', close: ']]' } };
const HASKELL_TOKENS: CommentTokens = { line: '--', block: { open: '{-', close: '-}' } };
const BATCH_TOKENS: CommentTokens = { line: '::' };
const CLOJURE_TOKENS: CommentTokens = { line: ';' };
const PERCENT_TOKENS: CommentTokens = { line: '%' };
const VIM_TOKENS: CommentTokens = { line: '"' };
const RST_TOKENS: CommentTokens = { line: '..' };
const CSS_TOKENS: CommentTokens = { block: { open: '/*', close: '*/' } };
const HTML_TOKENS: CommentTokens = { block: { open: '<!--', close: '-->' } };
const OCAML_TOKENS: CommentTokens = { block: { open: '(*', close: '*)' } };

/** 按后缀登记的注释语法表。 */
const COMMENT_TOKENS_BY_EXT = new Map<string, CommentTokens>();

/** 批量登记同一注释语法对应的后缀列表。 */
function registerExtensions(extensions: readonly string[], tokens: CommentTokens): void {
  for (const ext of extensions) COMMENT_TOKENS_BY_EXT.set(ext, tokens);
}

registerExtensions(
  [
    'ts',
    'tsx',
    'mts',
    'cts',
    'js',
    'jsx',
    'mjs',
    'cjs',
    'java',
    'kt',
    'kts',
    'scala',
    'c',
    'h',
    'cpp',
    'cc',
    'cxx',
    'hpp',
    'cs',
    'go',
    'rs',
    'swift',
    'm',
    'mm',
    'dart',
    'php',
    'proto',
    'sol',
    'wgsl',
    'glsl',
    'hlsl',
    'gradle',
    'groovy',
    'vue',
  ],
  SLASH_BLOCK,
);
registerExtensions(['json', 'jsonc', 'jsonl', 'prisma', 'zig'], SLASH_ONLY);
registerExtensions(
  [
    'yaml',
    'yml',
    'py',
    'pyw',
    'pyi',
    'sh',
    'bash',
    'zsh',
    'fish',
    'toml',
    'ini',
    'conf',
    'cfg',
    'env',
    'properties',
    'rb',
    'r',
    'ex',
    'exs',
    'graphql',
    'gql',
    'tf',
    'tfvars',
    'hcl',
    'cmake',
    'dockerfile',
    'gitignore',
    'gitattributes',
    'dockerignore',
    'editorconfig',
    'npmrc',
    'nvmrc',
  ],
  HASH_ONLY,
);
registerExtensions(['eslintrc', 'prettierrc', 'babelrc'], SLASH_BLOCK);
registerExtensions(['ps1', 'psm1'], HASH_PS_BLOCK);
registerExtensions(['jl'], HASH_JL_BLOCK);
registerExtensions(['nix'], HASH_C_BLOCK);
registerExtensions(['sql'], SQL_TOKENS);
registerExtensions(['lua'], LUA_TOKENS);
registerExtensions(['hs'], HASKELL_TOKENS);
registerExtensions(['bat', 'cmd'], BATCH_TOKENS);
registerExtensions(['clj'], CLOJURE_TOKENS);
registerExtensions(['tex', 'bib', 'erl'], PERCENT_TOKENS);
registerExtensions(['vim'], VIM_TOKENS);
registerExtensions(['rst'], RST_TOKENS);
registerExtensions(['css', 'scss', 'sass', 'less'], CSS_TOKENS);
registerExtensions(
  [
    'html',
    'htm',
    'xhtml',
    'xml',
    'svg',
    'xsd',
    'xsl',
    'plist',
    'md',
    'markdown',
    'mdx',
    'svelte',
    'astro',
  ],
  HTML_TOKENS,
);
registerExtensions(['ml'], OCAML_TOKENS);

/** 隐藏配置文件与无通用后缀文件的注释语法覆盖表。 */
const FILE_NAME_TOKENS = new Map<string, CommentTokens>([
  ['.gitignore', HASH_ONLY],
  ['.gitattributes', HASH_ONLY],
  ['.dockerignore', HASH_ONLY],
  ['.editorconfig', HASH_ONLY],
  ['.npmrc', HASH_ONLY],
  ['.nvmrc', HASH_ONLY],
  ['.eslintrc', SLASH_BLOCK],
  ['.prettierrc', SLASH_BLOCK],
  ['.babelrc', SLASH_BLOCK],
]);

/** 按文件名解析隐藏配置文件与 `.env`、`Dockerfile` 等特殊文件。 */
function resolveFileNameTokens(base: string): CommentTokens | undefined {
  if (base === '.env' || base.startsWith('.env.') || base.endsWith('.env')) return HASH_ONLY;
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return HASH_ONLY;
  if (base === 'makefile' || base === 'cmakelists.txt') return HASH_ONLY;
  return FILE_NAME_TOKENS.get(base);
}

/**
 * 按文件路径解析注释语法。
 * @param filePath - 文件路径或资源地址。
 * @returns 注释语法；无可用语法时返回 undefined。
 */
export function resolveCommentTokens(filePath: string): CommentTokens | undefined {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const slash = normalized.lastIndexOf('/');
  const base = normalized.slice(slash + 1);
  if (base === '') return undefined;
  const byName = resolveFileNameTokens(base);
  if (byName !== undefined) return byName;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return undefined;
  return COMMENT_TOKENS_BY_EXT.get(base.slice(dot + 1));
}

/**
 * 读取文档指定位置的注释语法，优先使用语言扩展提供的数据。
 * @param state - 编辑器状态。
 * @param pos - 文档位置。
 * @returns 注释语法；缺少数据时返回 undefined。
 */
export function resolveCommentTokensAt(
  state: EditorState,
  pos: number,
): CommentTokens | undefined {
  const data = state.languageDataAt<CommentTokens>('commentTokens', pos, 1);
  return data.length > 0 ? data[0] : undefined;
}

/**
 * 构造路径注释语法的语言数据回退扩展；需在语言扩展之后挂载，让语言数据优先。
 * @param filePath - 当前文件路径。
 * @returns 语言数据扩展；无可用语法时返回空扩展。
 */
export function commentLanguageData(filePath: string): Extension {
  const tokens = resolveCommentTokens(filePath);
  if (tokens === undefined) return [];
  return EditorState.languageData.of(() => [{ commentTokens: tokens }]);
}
