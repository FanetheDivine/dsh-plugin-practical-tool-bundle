/**
 * 编辑态注释切换：按语言与文件路径解析注释语法，提供 CodeMirror 语言数据回退与切换命令。
 * 导出 `resolveCommentTokens`、`resolveCommentTokensAt` 与 `commentLanguageData`。
 */
import {
  type ChangeSet,
  EditorSelection,
  EditorState,
  type Extension,
} from '@codemirror/state';
import type { Command, KeyBinding } from '@codemirror/view';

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
const JSX_BLOCK_COMMENT: NonNullable<CommentTokens['block']> = { open: '{/*', close: '*/}' };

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

/** 一次注释切换产生的事务改动与映射后选区。 */
export interface CommentTogglePlan {
  readonly changes: ChangeSet;
  readonly selection?: EditorSelection;
}

/** 选区覆盖的行号范围。 */
interface LineGroup {
  readonly startLine: number;
  readonly endLine: number;
}

/** 计算单个选区覆盖的起止行号，终点位于行首时不计入该行。 */
function resolveLineGroup(state: EditorState, range: EditorSelection['ranges'][number]): LineGroup {
  const startLine = state.doc.lineAt(range.from);
  if (range.to <= range.from) {
    return { startLine: startLine.number, endLine: startLine.number };
  }
  const endLine = state.doc.lineAt(range.to);
  if (endLine.from > startLine.from && endLine.from === range.to) {
    return { startLine: startLine.number, endLine: state.doc.lineAt(range.to - 1).number };
  }
  return { startLine: startLine.number, endLine: endLine.number };
}

/** 合并在同一行重叠的多选区行范围，避免同一行重复生成修改。 */
function mergeLineGroups(groups: readonly LineGroup[]): LineGroup[] {
  const merged: Array<{ startLine: number; endLine: number }> = [];
  for (const group of groups) {
    const last = merged[merged.length - 1];
    if (last !== undefined && group.startLine <= last.endLine) {
      last.endLine = Math.max(last.endLine, group.endLine);
    } else {
      merged.push({ startLine: group.startLine, endLine: group.endLine });
    }
  }
  return merged;
}

/**
 * 按行注释语法生成切换计划：每个选区独立判断方向，跳过空行并保留每行缩进。
 * @param state - 编辑器状态。
 * @param token - 行注释标记。
 * @returns 切换计划；没有可修改行时返回 null。
 */
export function planLineComment(state: EditorState, token: string): CommentTogglePlan | null {
  const groups = mergeLineGroups(
    state.selection.ranges.map((range) => resolveLineGroup(state, range)),
  );
  const changes: Array<{ readonly from: number; readonly to?: number; readonly insert?: string }> =
    [];
  for (const group of groups) {
    const targets: Array<{
      readonly from: number;
      readonly indent: number;
      readonly text: string;
      readonly commented: boolean;
    }> = [];
    for (let n = group.startLine; n <= group.endLine; n++) {
      const line = state.doc.line(n);
      const indent = /^\s*/.exec(line.text)?.[0].length ?? 0;
      if (indent === line.text.length) continue;
      targets.push({
        from: line.from,
        indent,
        text: line.text,
        commented: line.text.startsWith(token, indent),
      });
    }
    if (targets.length === 0) continue;
    const uncomment = targets.every((target) => target.commented);
    for (const target of targets) {
      const markerFrom = target.from + target.indent;
      if (uncomment) {
        const hasSpace = target.text[target.indent + token.length] === ' ';
        changes.push({
          from: markerFrom,
          to: markerFrom + token.length + (hasSpace ? 1 : 0),
        });
      } else {
        changes.push({ from: markerFrom, insert: `${token} ` });
      }
    }
  }
  if (changes.length === 0) return null;
  const changeSet = state.changes(changes);
  return {
    changes: changeSet,
    selection: state.selection.map(changeSet, 1),
  };
}

/** 块注释标记检测时向选区两侧搜索的最大字符数。 */
const BLOCK_SEARCH_MARGIN = 50;

/** 已检测到的块注释标记位置与需移除的相邻空白边距。 */
interface BlockMarkerPosition {
  readonly pos: number;
  readonly margin: number;
}

/** 选区两侧或内部检测到的块注释起止标记。 */
interface FoundBlockComment {
  readonly open: BlockMarkerPosition;
  readonly close: BlockMarkerPosition;
}

/** 计算选区对应的块注释目标：有选区取实际文本，无选区取当前行内容。 */
function resolveBlockTarget(
  state: EditorState,
  range: EditorSelection['ranges'][number],
): { readonly from: number; readonly to: number } {
  if (range.to > range.from) return { from: range.from, to: range.to };
  const line = state.doc.lineAt(range.head);
  const indent = /^\s*/.exec(line.text)?.[0].length ?? 0;
  return { from: line.from + indent, to: line.to };
}

/** 检测目标范围两侧或内部是否已有对应块注释标记。 */
function findBlockComment(
  state: EditorState,
  block: NonNullable<CommentTokens['block']>,
  from: number,
  to: number,
): FoundBlockComment | null {
  const { open, close } = block;
  const textBefore = state.sliceDoc(Math.max(0, from - BLOCK_SEARCH_MARGIN), from);
  const textAfter = state.sliceDoc(to, Math.min(state.doc.length, to + BLOCK_SEARCH_MARGIN));
  const spaceBefore = /\s*$/.exec(textBefore)?.[0].length ?? 0;
  const spaceAfter = /^\s*/.exec(textAfter)?.[0].length ?? 0;
  const beforeOff = textBefore.length - spaceBefore;
  if (
    textBefore.slice(beforeOff - open.length, beforeOff) === open &&
    textAfter.slice(spaceAfter, spaceAfter + close.length) === close
  ) {
    return {
      open: { pos: from - spaceBefore, margin: spaceBefore && 1 },
      close: { pos: to + spaceAfter, margin: spaceAfter && 1 },
    };
  }

  const startText =
    to - from <= 2 * BLOCK_SEARCH_MARGIN
      ? state.sliceDoc(from, to)
      : state.sliceDoc(from, from + BLOCK_SEARCH_MARGIN);
  const endText =
    to - from <= 2 * BLOCK_SEARCH_MARGIN
      ? startText
      : state.sliceDoc(to - BLOCK_SEARCH_MARGIN, to);
  const startSpace = /^\s*/.exec(startText)?.[0].length ?? 0;
  const endSpace = /\s*$/.exec(endText)?.[0].length ?? 0;
  const endOff = endText.length - endSpace - close.length;
  if (
    startText.slice(startSpace, startSpace + open.length) === open &&
    endText.slice(endOff, endOff + close.length) === close
  ) {
    return {
      open: {
        pos: from + startSpace + open.length,
        margin: /\s/.test(startText.charAt(startSpace + open.length)) ? 1 : 0,
      },
      close: {
        pos: to - endSpace - close.length,
        margin: /\s/.test(endText.charAt(endOff - 1)) ? 1 : 0,
      },
    };
  }
  return null;
}

/** 将块注释切换后的选区保持在原文本内部，便于再次按键直接撤销包裹。 */
function mapBlockSelection(state: EditorState, changeSet: ChangeSet): EditorSelection {
  const ranges = state.selection.ranges.map((range) => {
    if (range.empty) {
      return EditorSelection.cursor(changeSet.mapPos(range.head, 1));
    }
    const from = changeSet.mapPos(range.from, 1);
    const to = changeSet.mapPos(range.to, -1);
    return range.anchor <= range.head
      ? EditorSelection.range(from, to)
      : EditorSelection.range(to, from);
  });
  return EditorSelection.create(ranges, state.selection.mainIndex);
}

/** 判断全部选区目标是否都已被指定块注释标记完整包裹。 */
function allTargetsWrapped(
  state: EditorState,
  block: NonNullable<CommentTokens['block']>,
): boolean {
  if (state.selection.ranges.length === 0) return false;
  return state.selection.ranges.every((range) => {
    const target = resolveBlockTarget(state, range);
    return findBlockComment(state, block, target.from, target.to) !== null;
  });
}

/**
 * 按块注释语法生成切换计划：每个选区独立包裹或移除标记，空选区包裹当前行内容。
 * @param state - 编辑器状态。
 * @param blockOverride - 指定块注释标记，用于按语言扩展区域外的包裹状态还原。
 * @returns 切换计划；没有可修改选区时返回 null。
 */
export function planBlockComment(
  state: EditorState,
  blockOverride?: NonNullable<CommentTokens['block']>,
): CommentTogglePlan | null {
  const changes: Array<{ readonly from: number; readonly to?: number; readonly insert?: string }> =
    [];
  const seenTargets = new Set<string>();
  for (const range of state.selection.ranges) {
    const block = blockOverride ?? resolveCommentTokensAt(state, range.from)?.block;
    if (block === undefined) continue;
    const target = resolveBlockTarget(state, range);
    const key = `${target.from}:${target.to}`;
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    const found = findBlockComment(state, block, target.from, target.to);
    if (found !== null) {
      changes.push(
        { from: found.open.pos - block.open.length, to: found.open.pos + found.open.margin },
        { from: found.close.pos - found.close.margin, to: found.close.pos + block.close.length },
      );
    } else if (target.from === target.to) {
      changes.push({ from: target.from, insert: `${block.open}  ${block.close}` });
    } else {
      changes.push({ from: target.from, insert: `${block.open} ` });
      changes.push({ from: target.to, insert: ` ${block.close}` });
    }
  }
  if (changes.length === 0) return null;
  changes.sort((a, b) => a.from - b.from);
  const changeSet = state.changes(changes);
  return { changes: changeSet, selection: mapBlockSelection(state, changeSet) };
}

/**
 * 切换当前选区注释的 CodeMirror 命令。
 * @param target - 携带编辑器状态与派发器的目标。
 * @returns 是否处理了本次按键。
 */
export const toggleComment: Command = (target) => {
  const { state } = target;
  if (state.readOnly) return false;
  const tokens = resolveCommentTokensAt(state, state.selection.main.head);
  if (tokens === undefined) return false;
  const plan =
    tokens.line !== undefined
      ? tokens.line === '//' && allTargetsWrapped(state, JSX_BLOCK_COMMENT)
        ? planBlockComment(state, JSX_BLOCK_COMMENT)
        : planLineComment(state, tokens.line)
      : tokens.block !== undefined
        ? planBlockComment(state)
        : null;
  if (plan === null) return false;
  target.dispatch(
    state.update(
      plan.selection === undefined
        ? { changes: plan.changes }
        : { changes: plan.changes, selection: plan.selection },
    ),
  );
  return true;
};

/** 编辑态注释切换键位：Ctrl/Cmd 斜杠、问号与 Shift 斜杠组合。 */
export const COMMENT_KEY_BINDINGS: readonly KeyBinding[] = [
  { key: 'Mod-/', run: toggleComment },
  { key: 'Mod-?', run: toggleComment },
  { key: 'Mod-Shift-/', run: toggleComment },
];
