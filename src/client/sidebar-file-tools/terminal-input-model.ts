/**
 * 右侧栏 Shell 卡片纯函数输入模型：导出 Unicode 列宽映射、Shell 提示符边界识别、
 * 选区删除/替换规划、多行上下换行规划、差分撤销重做栈与连续撤销预期快照推进，无任何 DOM 依赖。
 */

/** 识别到的交互式 Shell 方言类别。 */
export type TerminalShellKind = 'posix' | 'powershell' | 'cmd';

/** 终端视口内光标快照。 */
export interface TerminalCursorSnapshot {
  readonly row: number;
  readonly col: number;
  readonly visible: boolean;
}

/** 规范化后的终端选区范围（`endCol` 不含）。 */
export interface TerminalSelectionRange {
  readonly startRow: number;
  readonly startCol: number;
  readonly endRow: number;
  readonly endCol: number;
  readonly text: string;
}

/** 当前活动命令行的提示符与行范围信息。 */
export interface TerminalPromptInfo {
  readonly startRow: number;
  readonly endRow: number;
  readonly promptEndCol: number;
  readonly promptPrefix: string;
  readonly shellKind: TerminalShellKind;
}

/** 当前命令锁定的提示符前缀快照，避免命令体内的 `$` 干扰识别。 */
export interface TerminalLockedPrompt {
  readonly startRow: number;
  readonly prefix: string;
  readonly shellKind: TerminalShellKind;
}

/** 提示符边界解析的输入快照。 */
export interface TerminalDetectPromptInput {
  readonly rows: readonly string[];
  readonly cols: number;
  readonly cursor: TerminalCursorSnapshot;
  readonly awaitingNewPrompt: boolean;
  readonly lockedPrompt?: TerminalLockedPrompt | undefined;
}

/** 命令行可编辑文本与光标字符偏移快照。 */
export interface TerminalEditSnapshot {
  readonly text: string;
  readonly cursorOffset: number;
}

/** 向终端有序派发的输入步骤。 */
export type TerminalTextStep =
  | { readonly kind: 'move-left'; readonly count: number }
  | { readonly kind: 'move-right'; readonly count: number }
  | { readonly kind: 'backspace'; readonly count: number }
  | { readonly kind: 'insert-text'; readonly text: string; readonly bracketed: boolean };

/** 常见 PowerShell 提示符正则（`PS D:\path> `）。 */
const POWERSHELL_PROMPT_RE = /^(PS [^\r\n>]*>\s)/u;

/** PowerShell PSReadLine 多行续行提示符正则（`>> `）。 */
const POWERSHELL_CONT_RE = /^(>>\s)/u;

/** Windows 命令提示符正则（盘符或 UNC 路径后接 `>`）。 */
const CMD_PROMPT_RE = /^((?:[A-Za-z]:|\\\\[^\\]+\\[^\\]+)\\[^>\r\n]*>)/u;

/** POSIX 极简提示符前缀正则（`$ `、`# `、`% `、`❯ `）。 */
const POSIX_BARE_PROMPT_RE = /^((?:\$|#|%|❯)\s)/u;

/** POSIX 带主机或路径的提示符前缀正则（`bash-5.2$ `、`user@host:~/p$ ` 等）。 */
const POSIX_PREFIXED_PROMPT_RE = /^([^\r\n]*?(?:\S(?:\$|#|%)|❯)\s)/u;

/** 判断 Unicode 码点是否为零宽组合或格式字符。 */
function isZeroWidthCodePoint(codePoint: number): boolean {
  if (codePoint === 0) return true;
  if (codePoint >= 0x0300 && codePoint <= 0x036f) return true;
  if (codePoint >= 0x1ab0 && codePoint <= 0x1aff) return true;
  if (codePoint >= 0x1dc0 && codePoint <= 0x1dff) return true;
  if (codePoint >= 0x200b && codePoint <= 0x200f) return true;
  if (codePoint >= 0x202a && codePoint <= 0x202e) return true;
  if (codePoint >= 0x20d0 && codePoint <= 0x20ff) return true;
  if (codePoint >= 0xfe00 && codePoint <= 0xfe0f) return true;
  if (codePoint >= 0xfe20 && codePoint <= 0xfe2f) return true;
  if (codePoint >= 0xe0100 && codePoint <= 0xe01ef) return true;
  return false;
}

/** 判断 Unicode 码点是否为东亚全角、CJK 或宽 Emoji 字符（占 2 列）。 */
function isWideCodePoint(codePoint: number): boolean {
  if (codePoint < 0x1100) return false;
  return (
    codePoint <= 0x115f ||
    codePoint === 0x2329 ||
    codePoint === 0x232a ||
    (codePoint >= 0x2e80 && codePoint <= 0x303e) ||
    (codePoint >= 0x3040 && codePoint <= 0x3247) ||
    (codePoint >= 0x3250 && codePoint <= 0x4dbf) ||
    (codePoint >= 0x4e00 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xa960 && codePoint <= 0xa97f) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff01 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1b000 && codePoint <= 0x1b001) ||
    (codePoint >= 0x1f200 && codePoint <= 0x1f251) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
    (codePoint >= 0x20000 && codePoint <= 0x3fffd)
  );
}

/** 计算单个 Unicode 码点在终端网格中占据的显示列数（0、1 或 2）。 */
export function charDisplayWidth(codePoint: number): number {
  if (codePoint < 0x20 || (codePoint >= 0x7f && codePoint < 0xa0)) return 0;
  if (isZeroWidthCodePoint(codePoint)) return 0;
  return isWideCodePoint(codePoint) ? 2 : 1;
}

/** 计算整段文本在终端中的总显示列宽。 */
export function stringDisplayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += charDisplayWidth(ch.codePointAt(0) ?? 0);
  }
  return width;
}

/** 将显示列号映射为安全的 UTF-16 字符索引（命中宽字符中间时对齐字符起点）。 */
export function displayColToCharIndex(text: string, targetCol: number): number {
  if (targetCol <= 0) return 0;
  let col = 0;
  let index = 0;
  while (index < text.length) {
    if (col >= targetCol) return index;
    const cp = text.codePointAt(index) ?? 0;
    const charLen = cp > 0xffff ? 2 : 1;
    const w = charDisplayWidth(cp);
    if (w > 0 && col + w > targetCol) return index;
    col += w;
    index += charLen;
  }
  return text.length;
}

/** 将 UTF-16 字符索引换算为对应的终端显示列号。 */
export function charIndexToDisplayCol(text: string, charIndex: number): number {
  if (charIndex <= 0) return 0;
  const clamped = Math.min(charIndex, text.length);
  let col = 0;
  let index = 0;
  while (index < clamped) {
    const cp = text.codePointAt(index) ?? 0;
    const charLen = cp > 0xffff ? 2 : 1;
    col += charDisplayWidth(cp);
    index += charLen;
  }
  return col;
}

/** 按终端显示列范围截取文本片段（`endCol` 不含）。 */
export function sliceByDisplayCols(text: string, startCol: number, endCol = Infinity): string {
  const startIdx = displayColToCharIndex(text, startCol);
  if (!Number.isFinite(endCol)) return text.slice(startIdx);
  const endIdx = displayColToCharIndex(text, endCol);
  return text.slice(startIdx, Math.max(startIdx, endIdx));
}

/** 识别行首的 Shell 提示符前缀与方言，未命中返回 `undefined`。 */
export function matchShellPromptPrefix(
  rowText: string,
): { readonly prefix: string; readonly shellKind: TerminalShellKind } | undefined {
  if (rowText === '') return undefined;
  const psMatch = POWERSHELL_PROMPT_RE.exec(rowText);
  if (psMatch?.[1] !== undefined) {
    return { prefix: psMatch[1], shellKind: 'powershell' };
  }
  const psContMatch = POWERSHELL_CONT_RE.exec(rowText);
  if (psContMatch?.[1] !== undefined) {
    return { prefix: psContMatch[1], shellKind: 'powershell' };
  }
  const cmdMatch = CMD_PROMPT_RE.exec(rowText);
  if (cmdMatch?.[1] !== undefined) {
    return { prefix: cmdMatch[1], shellKind: 'cmd' };
  }
  const bareMatch = POSIX_BARE_PROMPT_RE.exec(rowText);
  if (bareMatch?.[1] !== undefined) {
    return { prefix: bareMatch[1], shellKind: 'posix' };
  }
  const prefixedMatch = POSIX_PREFIXED_PROMPT_RE.exec(rowText);
  if (prefixedMatch?.[1] !== undefined) {
    return { prefix: prefixedMatch[1], shellKind: 'posix' };
  }
  return undefined;
}

/** 判断两行之间是否为终端自动软折行而非显式硬换行。 */
export function isSoftWrappedRow(rowText: string, nextRowText: string, cols: number): boolean {
  if (cols <= 0) return false;
  const rowWidth = stringDisplayWidth(rowText);
  if (rowWidth >= cols) return true;
  if (nextRowText === '') return false;
  const firstNextCp = nextRowText.codePointAt(0) ?? 0;
  return charDisplayWidth(firstNextCp) === 2 && rowWidth === cols - 1;
}

/** 在单行或跨软折行长路径提示符内匹配提示符起止位置，返回提示符末尾所在行与局部前缀。 */
function matchWrappedPromptAtRow(
  rows: readonly string[],
  cols: number,
  row: number,
):
  | { readonly startRow: number; readonly prefix: string; readonly shellKind: TerminalShellKind }
  | undefined {
  const line = rows[row] ?? '';
  const direct = matchShellPromptPrefix(line);
  if (direct !== undefined) {
    return { startRow: row, prefix: direct.prefix, shellKind: direct.shellKind };
  }
  if (row > 0 && isSoftWrappedRow(rows[row - 1] ?? '', line, cols)) {
    let blockStart = row - 1;
    while (
      blockStart > 0 &&
      isSoftWrappedRow(rows[blockStart - 1] ?? '', rows[blockStart] ?? '', cols)
    ) {
      blockStart -= 1;
    }
    let joined = '';
    for (let k = blockStart; k <= row; k += 1) {
      joined += rows[k] ?? '';
    }
    const wrapped = matchShellPromptPrefix(joined);
    if (wrapped !== undefined) {
      let remainingCols = stringDisplayWidth(wrapped.prefix);
      let promptRow = blockStart;
      while (promptRow < row) {
        const w = stringDisplayWidth(rows[promptRow] ?? '');
        if (remainingCols <= w) break;
        remainingCols -= w;
        promptRow += 1;
      }
      const localPrefix = sliceByDisplayCols(rows[promptRow] ?? '', 0, remainingCols);
      return { startRow: promptRow, prefix: localPrefix, shellKind: wrapped.shellKind };
    }
  }
  return undefined;
}

/** 从当前视口行与光标快照推导活动命令行的提示符与起止行范围。 */
export function detectTerminalPrompt(
  input: TerminalDetectPromptInput,
): TerminalPromptInfo | undefined {
  const { rows, cols, cursor, awaitingNewPrompt, lockedPrompt } = input;
  if (awaitingNewPrompt || !cursor.visible) return undefined;
  if (cursor.row < 0 || cursor.row >= rows.length || cursor.col < 0) return undefined;

  let startRow = -1;
  let prefix = '';
  let shellKind: TerminalShellKind = 'posix';

  for (let r = cursor.row; r >= 0; r -= 1) {
    const line = rows[r] ?? '';
    if (
      lockedPrompt !== undefined &&
      r === lockedPrompt.startRow &&
      line.startsWith(lockedPrompt.prefix)
    ) {
      startRow = r;
      prefix = lockedPrompt.prefix;
      shellKind = lockedPrompt.shellKind;
      break;
    }
    const matched = matchWrappedPromptAtRow(rows, cols, r);
    if (matched !== undefined) {
      startRow = matched.startRow;
      prefix = matched.prefix;
      shellKind = matched.shellKind;
      break;
    }
  }

  if (startRow < 0) return undefined;
  const promptEndCol = stringDisplayWidth(prefix);
  if (promptEndCol < 1) return undefined;
  if (cursor.row === startRow && cursor.col < promptEndCol) return undefined;

  let endRow = cursor.row;
  for (let r = cursor.row + 1; r < rows.length; r += 1) {
    const line = rows[r] ?? '';
    if (matchShellPromptPrefix(line) !== undefined) break;
    if (line !== '') endRow = r;
  }

  return {
    startRow,
    endRow,
    promptEndCol,
    promptPrefix: prefix,
    shellKind,
  };
}

/** 退格提示符边界保护判定的输入快照。 */
export interface TerminalBackspaceGuardInput {
  readonly writable: boolean;
  readonly isComposing: boolean;
  readonly altGraph: boolean;
  readonly hasModifier: boolean;
  readonly key: string;
  readonly code: string;
  readonly prompt?: TerminalPromptInfo | undefined;
  readonly cursor: TerminalCursorSnapshot;
}

/** 判定普通 Backspace 是否触及提示符起点边界，命中时阻断以防止擦除 `$ ` 等提示符。 */
export function decideBackspaceGuard(
  input: TerminalBackspaceGuardInput,
): 'suppress' | 'passthrough' {
  if (!input.writable || input.isComposing || input.altGraph || input.hasModifier) {
    return 'passthrough';
  }
  if (input.key !== 'Backspace' && input.code !== 'Backspace') {
    return 'passthrough';
  }
  if (input.prompt === undefined || !input.cursor.visible) {
    return 'passthrough';
  }
  if (input.cursor.row === input.prompt.startRow && input.cursor.col <= input.prompt.promptEndCol) {
    return 'suppress';
  }
  return 'passthrough';
}

/** 选中文本按键交互判定的输入快照。 */
export interface TerminalSelectionKeyInput {
  readonly writable: boolean;
  readonly isComposing: boolean;
  readonly altGraph: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly key: string;
  readonly code: string;
  readonly hasSelection: boolean;
  readonly selectionEditable: boolean;
}

/** 选中文本按键交互决策结果。 */
export type TerminalSelectionKeyDecision =
  | { readonly kind: 'passthrough' }
  | { readonly kind: 'delete-selection' }
  | { readonly kind: 'clear-selection-only' }
  | { readonly kind: 'replace-selection-char'; readonly char: string }
  | { readonly kind: 'clear-and-passthrough' };

/** 统计字符串中的 Unicode 码点数量（代理对计为 1）。 */
export function countCodePoints(text: string): number {
  let count = 0;
  for (const _ of text) {
    count += 1;
  }
  return count;
}

/** 校验终端选区是否完全落在当前可编辑命令区域内，返回相对命令文本的字符偏移。 */
export function validateEditableSelection(
  rows: readonly string[],
  cols: number,
  prompt: TerminalPromptInfo,
  selection: TerminalSelectionRange,
): { readonly startOffset: number; readonly endOffset: number } | undefined {
  if (selection.text === '') return undefined;
  if (selection.startRow < prompt.startRow || selection.endRow > prompt.endRow) {
    return undefined;
  }
  if (selection.startRow === prompt.startRow && selection.startCol < prompt.promptEndCol) {
    return undefined;
  }

  let accLen = 0;
  let startOffset = -1;
  let endOffset = -1;

  for (let r = prompt.startRow; r <= prompt.endRow; r += 1) {
    const rawRow = rows[r] ?? '';
    const minCol = r === prompt.startRow ? prompt.promptEndCol : 0;
    const rowWidth = stringDisplayWidth(rawRow);
    const segment = sliceByDisplayCols(rawRow, minCol);

    if (r === selection.startRow) {
      if (selection.startRow === selection.endRow && selection.startCol >= rowWidth) {
        return undefined;
      }
      const clampedStart = Math.min(Math.max(selection.startCol, minCol), rowWidth);
      startOffset = accLen + sliceByDisplayCols(rawRow, minCol, clampedStart).length;
    }

    if (r === selection.endRow) {
      const clampedEnd = Math.min(Math.max(selection.endCol, minCol), rowWidth);
      endOffset = accLen + sliceByDisplayCols(rawRow, minCol, clampedEnd).length;
    }

    accLen += segment.length;
    if (r < prompt.endRow) {
      const nextRaw = rows[r + 1] ?? '';
      if (!isSoftWrappedRow(rawRow, nextRaw, cols)) {
        accLen += 1;
      }
    }
  }

  if (startOffset < 0 || endOffset <= startOffset) return undefined;
  return { startOffset, endOffset };
}

/** 规划将当前光标移动至选区末尾并删除选区字符的终端输入步骤。 */
export function planSelectionDeleteSequence(
  commandText: string,
  cursorOffset: number,
  selStartOffset: number,
  selEndOffset: number,
): readonly TerminalTextStep[] {
  if (selEndOffset <= selStartOffset) return [];
  const steps: TerminalTextStep[] = [];
  if (cursorOffset < selEndOffset) {
    const moveCount = countCodePoints(commandText.slice(cursorOffset, selEndOffset));
    if (moveCount > 0) steps.push({ kind: 'move-right', count: moveCount });
  } else if (cursorOffset > selEndOffset) {
    const moveCount = countCodePoints(commandText.slice(selEndOffset, cursorOffset));
    if (moveCount > 0) steps.push({ kind: 'move-left', count: moveCount });
  }

  const delCount = countCodePoints(commandText.slice(selStartOffset, selEndOffset));
  if (delCount > 0) {
    steps.push({ kind: 'backspace', count: delCount });
  }
  return steps;
}

/** 根据选区可编辑性与当前按键决定删除、替换或清除选区行为。 */
export function decideSelectionKeyInteraction(
  input: TerminalSelectionKeyInput,
): TerminalSelectionKeyDecision {
  if (
    !input.writable ||
    !input.hasSelection ||
    input.isComposing ||
    input.altGraph ||
    input.ctrlKey ||
    input.metaKey ||
    input.altKey
  ) {
    return { kind: 'passthrough' };
  }

  const isDeleteKey =
    input.key === 'Backspace' ||
    input.code === 'Backspace' ||
    input.key === 'Delete' ||
    input.code === 'Delete';
  if (isDeleteKey) {
    return input.selectionEditable
      ? { kind: 'delete-selection' }
      : { kind: 'clear-selection-only' };
  }

  const isPrintable = countCodePoints(input.key) === 1 && (input.key.codePointAt(0) ?? 0) >= 0x20;
  if (isPrintable) {
    return input.selectionEditable
      ? { kind: 'replace-selection-char', char: input.key }
      : { kind: 'clear-and-passthrough' };
  }

  return { kind: 'passthrough' };
}

/** 多行/折行上下键导航判定的输入快照。 */
export interface TerminalLineNavigationInput {
  readonly writable: boolean;
  readonly isComposing: boolean;
  readonly altGraph: boolean;
  readonly hasModifier: boolean;
  readonly direction: 'up' | 'down';
  readonly rows: readonly string[];
  readonly cols: number;
  readonly prompt?: TerminalPromptInfo | undefined;
  readonly cursor: TerminalCursorSnapshot;
  readonly preferredCol: number | null;
}

/** 多行/折行上下键导航决策结果。 */
export type TerminalLineNavigationDecision =
  | { readonly kind: 'passthrough' }
  | {
      readonly kind: 'move';
      readonly steps: readonly TerminalTextStep[];
      readonly preferredCol: number;
    };

/** 计算多行或折行命令中按 `↑` / `↓` 的行内移动步数；到达首末行边界或非命令行时放行。 */
export function planLineNavigation(
  input: TerminalLineNavigationInput,
): TerminalLineNavigationDecision {
  const { writable, isComposing, altGraph, hasModifier, direction, rows, cols, prompt, cursor } =
    input;
  if (
    !writable ||
    isComposing ||
    altGraph ||
    hasModifier ||
    prompt === undefined ||
    !cursor.visible
  ) {
    return { kind: 'passthrough' };
  }
  if (prompt.endRow <= prompt.startRow) return { kind: 'passthrough' };
  if (prompt.shellKind === 'powershell') {
    for (let r = prompt.startRow + 1; r <= prompt.endRow; r += 1) {
      if (POWERSHELL_CONT_RE.test(rows[r] ?? '')) {
        return { kind: 'passthrough' };
      }
    }
  }

  if (direction === 'up' && cursor.row <= prompt.startRow) return { kind: 'passthrough' };
  if (direction === 'down' && cursor.row >= prompt.endRow) return { kind: 'passthrough' };

  const stickyCol = input.preferredCol ?? cursor.col;
  const targetRow = direction === 'up' ? cursor.row - 1 : cursor.row + 1;
  const targetRaw = rows[targetRow] ?? '';
  const targetMinCol = targetRow === prompt.startRow ? prompt.promptEndCol : 0;
  const targetMaxCol = Math.max(targetMinCol, stringDisplayWidth(targetRaw));
  const targetCol = Math.min(Math.max(stickyCol, targetMinCol), targetMaxCol);

  const rowMinCol = (r: number): number => (r === prompt.startRow ? prompt.promptEndCol : 0);
  const rowEditableCodePoints = (r: number): number =>
    countCodePoints(sliceByDisplayCols(rows[r] ?? '', rowMinCol(r)));
  const offsetInRow = (r: number, col: number): number => {
    const minCol = rowMinCol(r);
    return countCodePoints(sliceByDisplayCols(rows[r] ?? '', minCol, Math.max(minCol, col)));
  };

  if (direction === 'up') {
    const charsAfterTarget = rowEditableCodePoints(targetRow) - offsetInRow(targetRow, targetCol);
    const newlineStep = isSoftWrappedRow(targetRaw, rows[cursor.row] ?? '', cols) ? 0 : 1;
    const charsBeforeCursor = offsetInRow(cursor.row, cursor.col);
    const totalLeft = charsAfterTarget + newlineStep + charsBeforeCursor;
    if (totalLeft <= 0) return { kind: 'passthrough' };
    return {
      kind: 'move',
      steps: [{ kind: 'move-left', count: totalLeft }],
      preferredCol: stickyCol,
    };
  }

  const charsAfterCursor = rowEditableCodePoints(cursor.row) - offsetInRow(cursor.row, cursor.col);
  const newlineStep = isSoftWrappedRow(rows[cursor.row] ?? '', targetRaw, cols) ? 0 : 1;
  const charsBeforeTarget = offsetInRow(targetRow, targetCol);
  const totalRight = charsAfterCursor + newlineStep + charsBeforeTarget;
  if (totalRight <= 0) return { kind: 'passthrough' };
  return {
    kind: 'move',
    steps: [{ kind: 'move-right', count: totalRight }],
    preferredCol: stickyCol,
  };
}

/** 撤销/重做快捷键判定的输入快照。 */
export interface TerminalUndoShortcutInput {
  readonly platform: 'macos' | 'other';
  readonly code: string;
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly altGraph: boolean;
  readonly isComposing: boolean;
  readonly writable: boolean;
  readonly hasActivePrompt: boolean;
}

/** 撤销/重做快捷键判定结果。 */
export type TerminalUndoShortcutDecision = 'undo' | 'redo' | 'passthrough';

/** 连续键入检查点合并时间窗口（毫秒）。 */
const UNDO_BURST_WINDOW_MS = 800;

/** 单个终端撤销历史栈最大保留条目数。 */
const MAX_UNDO_ENTRIES = 100;

/** 归类编辑操作粒度以决定是否合并相邻撤销快照。 */
export type TerminalEditKind = 'typing' | 'delete' | 'atomic';

/** 判定当前按键是否触发命令行撤销、重做或放行给终端。 */
export function decideTerminalUndoShortcut(
  input: TerminalUndoShortcutInput,
): TerminalUndoShortcutDecision {
  if (
    input.isComposing ||
    input.altGraph ||
    input.altKey ||
    !input.writable ||
    !input.hasActivePrompt
  ) {
    return 'passthrough';
  }

  let normalized: 'z' | 'y' | null = null;
  if (input.code === 'KeyZ') normalized = 'z';
  else if (input.code === 'KeyY') normalized = 'y';
  else if (input.code === '') {
    const lower = input.key.toLowerCase();
    if (lower === 'z' || lower === 'y') normalized = lower;
  }
  if (normalized === null) return 'passthrough';

  if (input.platform === 'macos') {
    if (!input.metaKey || input.ctrlKey) return 'passthrough';
    if (normalized === 'z') return input.shiftKey ? 'redo' : 'undo';
    return 'passthrough';
  }

  if (!input.ctrlKey || input.metaKey) return 'passthrough';
  if (normalized === 'z') return input.shiftKey ? 'redo' : 'undo';
  return input.shiftKey ? 'passthrough' : 'redo';
}

/** 按 `TerminalEditSnapshot` 维护单个终端实例的命令行撤销与重做栈。 */
export class TerminalUndoStack {
  private readonly _undoEntries: TerminalEditSnapshot[] = [];
  private readonly _redoEntries: TerminalEditSnapshot[] = [];
  private lastKind: TerminalEditKind | undefined;
  private lastAt = 0;

  /** 当前可供撤销的历史快照列表（只读视图）。 */
  get undoEntries(): readonly TerminalEditSnapshot[] {
    return this._undoEntries;
  }

  /** 当前可供重做的历史快照列表（只读视图）。 */
  get redoEntries(): readonly TerminalEditSnapshot[] {
    return this._redoEntries;
  }

  /** 在执行编辑前按操作粒度决定是否压入新的撤销基准，并清空重做栈。 */
  recordBeforeEdit(
    snapshot: TerminalEditSnapshot,
    kind: TerminalEditKind,
    timestampMs: number,
  ): void {
    this._redoEntries.length = 0;
    const top = this._undoEntries[this._undoEntries.length - 1];
    const sameAsTop =
      top !== undefined && top.text === snapshot.text && top.cursorOffset === snapshot.cursorOffset;

    const shouldMerge =
      kind !== 'atomic' &&
      this._undoEntries.length > 0 &&
      this.lastKind === kind &&
      timestampMs - this.lastAt <= UNDO_BURST_WINDOW_MS;

    if (!shouldMerge && !sameAsTop) {
      this._undoEntries.push({ text: snapshot.text, cursorOffset: snapshot.cursorOffset });
      if (this._undoEntries.length > MAX_UNDO_ENTRIES) {
        this._undoEntries.splice(0, this._undoEntries.length - MAX_UNDO_ENTRIES);
      }
    }

    this.lastKind = kind;
    this.lastAt = timestampMs;
  }

  /** 弹出上一份可撤销快照并将当前实时快照压入重做栈。 */
  undo(current: TerminalEditSnapshot): TerminalEditSnapshot | undefined {
    while (this._undoEntries.length > 0) {
      const target = this._undoEntries.pop();
      if (target === undefined) return undefined;
      if (target.text === current.text && target.cursorOffset === current.cursorOffset) {
        continue;
      }
      const redoTop = this._redoEntries[this._redoEntries.length - 1];
      if (
        redoTop === undefined ||
        redoTop.text !== current.text ||
        redoTop.cursorOffset !== current.cursorOffset
      ) {
        this._redoEntries.push({ text: current.text, cursorOffset: current.cursorOffset });
      }
      this.lastKind = undefined;
      return target;
    }
    return undefined;
  }

  /** 弹出上一份重做快照并将当前实时快照压回撤销栈。 */
  redo(current: TerminalEditSnapshot): TerminalEditSnapshot | undefined {
    while (this._redoEntries.length > 0) {
      const target = this._redoEntries.pop();
      if (target === undefined) return undefined;
      if (target.text === current.text && target.cursorOffset === current.cursorOffset) {
        continue;
      }
      const undoTop = this._undoEntries[this._undoEntries.length - 1];
      if (
        undoTop === undefined ||
        undoTop.text !== current.text ||
        undoTop.cursorOffset !== current.cursorOffset
      ) {
        this._undoEntries.push({ text: current.text, cursorOffset: current.cursorOffset });
        if (this._undoEntries.length > MAX_UNDO_ENTRIES) {
          this._undoEntries.splice(0, this._undoEntries.length - MAX_UNDO_ENTRIES);
        }
      }
      this.lastKind = undefined;
      return target;
    }
    return undefined;
  }

  /** 清空撤销、重做栈与分组状态（命令提交、中断或历史切换后调用）。 */
  reset(): void {
    this._undoEntries.length = 0;
    this._redoEntries.length = 0;
    this.lastKind = undefined;
    this.lastAt = 0;
  }
}

/** 连续撤销/重做时使用的方向。 */
export type TerminalUndoDirection = 'undo' | 'redo';

/** 一次撤销/重做请求解析出的当前与目标命令快照。 */
export interface TerminalUndoStep {
  readonly current: TerminalEditSnapshot;
  readonly target: TerminalEditSnapshot;
}

/** 判断两份命令快照的文本与光标是否一致。 */
function isSameEditSnapshot(a: TerminalEditSnapshot, b: TerminalEditSnapshot): boolean {
  return a.text === b.text && a.cursorOffset === b.cursorOffset;
}

/**
 * 推进连续撤销/重做请求：终端回显滞后时沿用上一请求的预期快照计算下一步，
 * 屏幕已回显一致或发生新编辑时回到实际 DOM 快照。
 */
export class TerminalUndoDispatcher {
  private expected: TerminalEditSnapshot | undefined;

  /** 取本次请求的当前命令快照，屏幕已回显到预期时清除缓存。 */
  currentSnapshot(dom: TerminalEditSnapshot): TerminalEditSnapshot {
    if (this.expected === undefined) return dom;
    if (isSameEditSnapshot(this.expected, dom)) {
      this.expected = undefined;
      return dom;
    }
    return this.expected;
  }

  /** 按方向推进撤销栈并记录目标预期快照，历史栈空时返回 undefined。 */
  plan(
    stack: TerminalUndoStack,
    direction: TerminalUndoDirection,
    dom: TerminalEditSnapshot,
  ): TerminalUndoStep | undefined {
    const current = this.currentSnapshot(dom);
    const target = direction === 'undo' ? stack.undo(current) : stack.redo(current);
    this.expected = target ?? current;
    return target === undefined ? undefined : { current, target };
  }

  /** 丢弃尚未回显的预期快照，下一次请求重新读取实际命令状态。 */
  invalidate(): void {
    this.expected = undefined;
  }
}

/** 规划将当前实时命令行快照转换为目标快照的最小终端输入步骤序列。 */
export function planTextDiffSequence(
  current: TerminalEditSnapshot,
  target: TerminalEditSnapshot,
): readonly TerminalTextStep[] {
  const steps: TerminalTextStep[] = [];

  if (current.text === target.text) {
    if (current.cursorOffset < target.cursorOffset) {
      const count = countCodePoints(current.text.slice(current.cursorOffset, target.cursorOffset));
      if (count > 0) steps.push({ kind: 'move-right', count });
    } else if (current.cursorOffset > target.cursorOffset) {
      const count = countCodePoints(current.text.slice(target.cursorOffset, current.cursorOffset));
      if (count > 0) steps.push({ kind: 'move-left', count });
    }
    return steps;
  }

  const curCps = Array.from(current.text);
  const tgtCps = Array.from(target.text);
  const minLen = Math.min(curCps.length, tgtCps.length);

  let lcpCp = 0;
  while (lcpCp < minLen && curCps[lcpCp] === tgtCps[lcpCp]) {
    lcpCp += 1;
  }

  let lcsCp = 0;
  while (
    lcpCp + lcsCp < minLen &&
    curCps[curCps.length - 1 - lcsCp] === tgtCps[tgtCps.length - 1 - lcsCp]
  ) {
    lcsCp += 1;
  }

  const prefixText = curCps.slice(0, lcpCp).join('');
  const suffixText = lcsCp > 0 ? curCps.slice(curCps.length - lcsCp).join('') : '';
  const deleteEndOffset = current.text.length - suffixText.length;
  const deleteCount = curCps.length - lcpCp - lcsCp;
  const inserted = tgtCps.slice(lcpCp, tgtCps.length - lcsCp).join('');

  if (current.cursorOffset < deleteEndOffset) {
    const moveCount = countCodePoints(current.text.slice(current.cursorOffset, deleteEndOffset));
    if (moveCount > 0) steps.push({ kind: 'move-right', count: moveCount });
  } else if (current.cursorOffset > deleteEndOffset) {
    const moveCount = countCodePoints(current.text.slice(deleteEndOffset, current.cursorOffset));
    if (moveCount > 0) steps.push({ kind: 'move-left', count: moveCount });
  }

  if (deleteCount > 0) {
    steps.push({ kind: 'backspace', count: deleteCount });
  }

  if (inserted !== '') {
    steps.push({
      kind: 'insert-text',
      text: inserted,
      bracketed: inserted.includes('\n'),
    });
  }

  const afterInsertOffset = prefixText.length + inserted.length;
  if (afterInsertOffset < target.cursorOffset) {
    const moveCount = countCodePoints(target.text.slice(afterInsertOffset, target.cursorOffset));
    if (moveCount > 0) steps.push({ kind: 'move-right', count: moveCount });
  } else if (afterInsertOffset > target.cursorOffset) {
    const moveCount = countCodePoints(target.text.slice(target.cursorOffset, afterInsertOffset));
    if (moveCount > 0) steps.push({ kind: 'move-left', count: moveCount });
  }

  return steps;
}

/** 从视口行、提示符边界与光标快照中提取当前可编辑命令文本与光标字符偏移。 */
export function extractCommandTextAndCursor(
  rows: readonly string[],
  cols: number,
  prompt: TerminalPromptInfo,
  cursor: TerminalCursorSnapshot,
): TerminalEditSnapshot {
  let text = '';
  let cursorOffset = 0;
  let cursorResolved = false;

  for (let r = prompt.startRow; r <= prompt.endRow; r += 1) {
    const rawRow = rows[r] ?? '';
    const minCol = r === prompt.startRow ? prompt.promptEndCol : 0;
    const segment = sliceByDisplayCols(rawRow, minCol);

    if (r === cursor.row && !cursorResolved) {
      const clampedCol = Math.max(minCol, cursor.col);
      cursorOffset = text.length + sliceByDisplayCols(rawRow, minCol, clampedCol).length;
      cursorResolved = true;
    }

    text += segment;
    if (r < prompt.endRow) {
      const nextRaw = rows[r + 1] ?? '';
      if (!isSoftWrappedRow(rawRow, nextRaw, cols)) {
        text += '\n';
      }
    }
  }

  if (!cursorResolved) {
    cursorOffset = text.length;
  }

  return { text, cursorOffset };
}
