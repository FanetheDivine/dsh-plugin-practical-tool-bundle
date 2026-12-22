/**
 * 右侧栏 Shell 卡片剪贴板快捷键增强：导出跨平台按键判定与粘贴完成计划纯函数及捕获阶段控制器，
 * 为 `[data-sidebar-terminal]` 内的 `@xterm/xterm` 提供 `Ctrl+C` 条件复制（保留选区）/中断与 `Ctrl+V` 单次粘贴并无选中态。
 */

import {
  countCodePoints,
  decideBackspaceGuard,
  decideSelectionKeyInteraction,
  decideTerminalUndoShortcut,
  detectTerminalPrompt,
  extractCommandTextAndCursor,
  planLineNavigation,
  planSelectionDeleteSequence,
  planTextDiffSequence,
  stringDisplayWidth,
  type TerminalCursorSnapshot,
  type TerminalLockedPrompt,
  type TerminalPromptInfo,
  type TerminalSelectionRange,
  type TerminalTextStep,
  TerminalUndoDispatcher,
  TerminalUndoStack,
  validateEditableSelection,
} from './terminal-input-model.ts';

/** 客户端运行平台分类，决定终端剪贴板主修饰键规则。 */
export type TerminalPlatform = 'macos' | 'other';

/** 终端剪贴板快捷键纯逻辑判定输入快照。 */
export interface TerminalShortcutInput {
  readonly platform: TerminalPlatform;
  readonly code: string;
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly altGraph: boolean;
  readonly isComposing: boolean;
  readonly repeat: boolean;
  readonly hasSelection: boolean;
  readonly writable: boolean;
  readonly copyHoldActive: boolean;
}

/** 终端剪贴板快捷键纯逻辑判定结果。 */
export type TerminalShortcutDecision =
  | { readonly kind: 'copy' }
  | { readonly kind: 'paste'; readonly allowNativePaste: true }
  | { readonly kind: 'suppress' }
  | { readonly kind: 'passthrough' };

/** 终端粘贴完成后按顺序执行的动作。 */
export type TerminalPasteCompletionStep = 'paste-clipboard' | 'clear-selection-highlight';

/** 终端粘贴完成计划的输入快照。 */
export interface TerminalPasteCompletionInput {
  readonly nativePasteSeen: boolean;
  readonly clipboardText: string | null;
  readonly targetReady: boolean;
}

/** 清除终端选区时合成 `mousedown` 需携带的修饰键。 */
export interface ClearSelectionMouseModifiers {
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/** 宿主右侧栏终端卡片根容器选择器。 */
const SIDEBAR_TERMINAL_SELECTOR = '[data-sidebar-terminal]';

/** `@xterm/xterm` 根容器选择器。 */
const XTERM_SELECTOR = '.xterm';

/** `@xterm/xterm` 屏幕区域选择器。 */
const XTERM_SCREEN_SELECTOR = '.xterm-screen';

/** `@xterm/xterm` 输入辅助文本框选择器。 */
const XTERM_TEXTAREA_SELECTOR = 'textarea.xterm-helper-textarea';

/** `@xterm/xterm` 视口行容器选择器。 */
const XTERM_ROWS_SELECTOR = '.xterm-rows';

/** `@xterm/xterm` 光标单元格选择器。 */
const XTERM_CURSOR_SELECTOR = '.xterm-cursor';

/** `@xterm/xterm` 滚动视口选择器。 */
const XTERM_VIEWPORT_SELECTOR = '.xterm-viewport';

/** `@xterm/xterm` 选区遮罩容器选择器。 */
const XTERM_SELECTION_SELECTOR = '.xterm-selection';

/** `@xterm/xterm` 启用终端鼠标上报时附加在 `.xterm` 上的类名。 */
const XTERM_MOUSE_EVENTS_CLASS = 'enable-mouse-events';

/** 输入法组合态在部分平台下上报的固定虚拟键码。 */
const IME_COMPOSITION_KEY_CODE = 229;

/** 按平台标识或 User-Agent 识别客户端是否为 macOS/Apple 平台。 */
export function detectTerminalPlatform(
  platformText?: string,
  userAgent?: string,
): TerminalPlatform {
  const source = `${platformText ?? ''} ${userAgent ?? ''}`;
  return /darwin|mac|iphone|ipad/iu.test(source) ? 'macos' : 'other';
}

/** 优先按物理键码、回退按逻辑键名归一化目标剪贴板按键（仅识别 `c` 与 `v`）。 */
export function normalizeShortcutKey(code: string, key: string): 'c' | 'v' | null {
  if (code === 'KeyC') return 'c';
  if (code === 'KeyV') return 'v';
  if (code !== '') return null;
  const lower = key.toLowerCase();
  if (lower === 'c' || lower === 'v') return lower;
  return null;
}

/** 根据按键、修饰键、平台、选区与可写状态决定终端剪贴板快捷键动作。 */
export function decideTerminalClipboardShortcut(
  input: TerminalShortcutInput,
): TerminalShortcutDecision {
  if (input.isComposing || input.altGraph || input.altKey) {
    return { kind: 'passthrough' };
  }
  const normalizedKey = normalizeShortcutKey(input.code, input.key);
  if (normalizedKey === null) return { kind: 'passthrough' };

  if (input.platform === 'macos') {
    if (!input.metaKey || input.ctrlKey || input.shiftKey) {
      return { kind: 'passthrough' };
    }
    if (normalizedKey === 'c') {
      if (input.repeat || !input.hasSelection) return { kind: 'suppress' };
      return { kind: 'copy' };
    }
    if (!input.writable) return { kind: 'suppress' };
    return { kind: 'paste', allowNativePaste: true };
  }

  if (!input.ctrlKey || input.metaKey) {
    return { kind: 'passthrough' };
  }

  if (normalizedKey === 'c') {
    if (input.shiftKey) {
      if (input.repeat || !input.hasSelection) return { kind: 'suppress' };
      return { kind: 'copy' };
    }
    if (input.repeat) {
      return input.hasSelection || input.copyHoldActive
        ? { kind: 'suppress' }
        : { kind: 'passthrough' };
    }
    if (input.hasSelection) {
      return { kind: 'copy' };
    }
    return { kind: 'passthrough' };
  }

  if (!input.writable) return { kind: 'suppress' };
  return { kind: 'paste', allowNativePaste: true };
}

/** 根据原生粘贴观测结果与剪贴板读取结果规划粘贴完成后的动作序列。 */
export function planTerminalPasteCompletion(
  input: TerminalPasteCompletionInput,
): readonly TerminalPasteCompletionStep[] {
  if (!input.targetReady) return [];
  if (input.nativePasteSeen) return ['clear-selection-highlight'];
  if (input.clipboardText === null || input.clipboardText === '') return [];
  return ['paste-clipboard', 'clear-selection-highlight'];
}

/** 计算清除 xterm 选区时合成单击 `mousedown` 所需的平台修饰键。 */
export function resolveClearSelectionMouseModifiers(
  platform: TerminalPlatform,
  mouseEventsActive: boolean,
): ClearSelectionMouseModifiers {
  if (!mouseEventsActive) return { shiftKey: false, altKey: false };
  return platform === 'macos'
    ? { shiftKey: false, altKey: true }
    : { shiftKey: true, altKey: false };
}

/** 读取当前运行环境的客户端平台类型。 */
function readRuntimePlatform(): TerminalPlatform {
  const desktopPlatform =
    typeof document !== 'undefined' ? document.documentElement?.dataset?.platform : undefined;
  const navPlatform = typeof navigator !== 'undefined' ? navigator.platform : undefined;
  const navUserAgent = typeof navigator !== 'undefined' ? navigator.userAgent : undefined;
  return detectTerminalPlatform(desktopPlatform ?? navPlatform, navUserAgent);
}

/** 活跃右侧栏终端卡片的最小 DOM 引用集合。 */
interface ActiveTerminalElements {
  readonly root: Element;
  readonly xterm: Element;
  readonly textarea: HTMLTextAreaElement;
}

/** 从 `DomRenderer` 提取的视口文本行、列数、单元格尺寸与光标坐标快照。 */
interface TerminalDomSnapshot {
  readonly rows: readonly string[];
  readonly cols: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly cursor: TerminalCursorSnapshot;
}

/** 按终端实例隔离的提示符追踪与输入状态。 */
interface TerminalRuntimeState {
  awaitingNewPrompt: boolean;
  submittedRow: number;
  lockedPrompt: TerminalLockedPrompt | undefined;
  preferredNavigationCol: number | null;
  readonly undoStack: TerminalUndoStack;
  readonly undoDispatcher: TerminalUndoDispatcher;
  lastBackspaceSnapshotKey: string;
  pendingBackspaces: number;
  lastBackspaceAt: number;
}

/** 从 `@xterm/xterm` 的 `DomRenderer` DOM 中无侵入读取当前视口行与光标快照。 */
function readTerminalDomSnapshot(xterm: Element): TerminalDomSnapshot {
  const rowsEl = xterm.querySelector(XTERM_ROWS_SELECTOR);
  if (rowsEl === null || rowsEl.children.length === 0) {
    return {
      rows: [],
      cols: 80,
      cellWidth: 8,
      cellHeight: 16,
      cursor: { row: -1, col: 0, visible: false },
    };
  }

  const rowElements = Array.from(rowsEl.children) as HTMLElement[];
  const firstRow = rowElements[0];
  if (firstRow === undefined) {
    return {
      rows: [],
      cols: 80,
      cellWidth: 8,
      cellHeight: 16,
      cursor: { row: -1, col: 0, visible: false },
    };
  }
  const viewport = xterm.querySelector(XTERM_VIEWPORT_SELECTOR);
  const scrolledUp =
    viewport !== null &&
    viewport.scrollHeight > viewport.clientHeight + 1 &&
    viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 2;
  const mouseEventsActive = xterm.classList.contains(XTERM_MOUSE_EVENTS_CLASS);
  const cursorSpan = rowsEl.querySelector<HTMLElement>(XTERM_CURSOR_SELECTOR);

  let cursorRow = -1;
  let cursorCol = 0;
  const rows: string[] = [];

  for (let r = 0; r < rowElements.length; r += 1) {
    const rowEl = rowElements[r];
    if (rowEl === undefined) continue;
    if (cursorSpan !== null && rowEl.contains(cursorSpan)) {
      cursorRow = r;
      let beforeText = '';
      let afterText = '';
      let seenCursor = false;
      for (const node of Array.from(rowEl.childNodes)) {
        const chunk = (node.textContent ?? '').replace(/\u00a0/gu, ' ');
        if (node === cursorSpan || (node instanceof Element && node.contains(cursorSpan))) {
          seenCursor = true;
          afterText += chunk;
          continue;
        }
        if (!seenCursor) beforeText += chunk;
        else afterText += chunk;
      }
      cursorCol = stringDisplayWidth(beforeText);
      rows.push(`${beforeText}${afterText.trimEnd()}`);
      continue;
    }
    rows.push((rowEl.textContent ?? '').replace(/\u00a0/gu, ' ').trimEnd());
  }

  const firstRowRect = firstRow.getBoundingClientRect();
  const cellHeight =
    firstRowRect.height > 0 ? firstRowRect.height : Number.parseFloat(firstRow.style.height) || 16;
  let approxCellWidth = 8;
  if (cursorSpan !== null) {
    const spanWidth = cursorSpan.getBoundingClientRect().width;
    const cursorChar = (cursorSpan.textContent ?? ' ').replace(/\u00a0/gu, ' ') || ' ';
    const cursorCols = Math.max(1, stringDisplayWidth(cursorChar));
    if (spanWidth > 0) approxCellWidth = spanWidth / cursorCols;
  }
  const rowWidth =
    firstRowRect.width > 0 ? firstRowRect.width : Number.parseFloat(firstRow.style.width) || 640;
  const cols = approxCellWidth > 0 ? Math.max(2, Math.round(rowWidth / approxCellWidth)) : 80;
  const cellWidth = rowWidth > 0 && cols > 0 ? rowWidth / cols : approxCellWidth;

  const visible = cursorRow >= 0 && !scrolledUp && !mouseEventsActive;
  return {
    rows,
    cols,
    cellWidth,
    cellHeight,
    cursor: { row: cursorRow, col: cursorCol, visible },
  };
}

/** 结合提交状态与提示符锁定刷新并返回当前活动命令行提示符信息。 */
function resolveActivePrompt(
  snapshot: TerminalDomSnapshot,
  state: TerminalRuntimeState,
): TerminalPromptInfo | undefined {
  if (state.awaitingNewPrompt && snapshot.cursor.visible) {
    const candidate = detectTerminalPrompt({
      rows: snapshot.rows,
      cols: snapshot.cols,
      cursor: snapshot.cursor,
      awaitingNewPrompt: false,
    });
    if (candidate !== undefined) {
      const isNewPromptRow =
        snapshot.cursor.row > state.submittedRow ||
        (candidate.startRow === snapshot.cursor.row &&
          snapshot.cursor.col === candidate.promptEndCol) ||
        (snapshot.cursor.row < state.submittedRow && snapshot.cursor.col >= candidate.promptEndCol);
      if (isNewPromptRow) {
        state.awaitingNewPrompt = false;
      }
    }
  }

  const prompt = detectTerminalPrompt({
    rows: snapshot.rows,
    cols: snapshot.cols,
    cursor: snapshot.cursor,
    awaitingNewPrompt: state.awaitingNewPrompt,
    lockedPrompt: state.lockedPrompt,
  });

  if (prompt !== undefined) {
    state.lockedPrompt = {
      startRow: prompt.startRow,
      prefix: prompt.promptPrefix,
      shellKind: prompt.shellKind,
    };
  }
  return prompt;
}

/** 从 `.xterm-selection` 子矩形读取规范化选区视口行列范围。 */
function readXtermSelectionRange(
  xterm: Element,
  snapshot: TerminalDomSnapshot,
  selectedText: string,
): TerminalSelectionRange | undefined {
  if (selectedText === '') return undefined;
  const container = xterm.querySelector(XTERM_SELECTION_SELECTOR);
  if (container === null || snapshot.cellHeight <= 0 || snapshot.cellWidth <= 0) {
    return undefined;
  }

  const rects: Array<{
    readonly r0: number;
    readonly r1: number;
    readonly c0: number;
    readonly c1: number;
  }> = [];

  for (const child of Array.from(container.children) as HTMLElement[]) {
    const height = Number.parseFloat(child.style.height);
    const width = Number.parseFloat(child.style.width);
    if (!Number.isFinite(height) || !Number.isFinite(width) || height <= 0.5 || width <= 0.5) {
      continue;
    }
    const top = Number.parseFloat(child.style.top) || 0;
    const left = Number.parseFloat(child.style.left) || 0;
    const r0 = Math.max(0, Math.round(top / snapshot.cellHeight));
    const rowSpan = Math.max(1, Math.round(height / snapshot.cellHeight));
    const r1 = r0 + rowSpan - 1;
    const c0 = Math.max(0, Math.round(left / snapshot.cellWidth));
    const c1 = Math.max(c0, Math.round((left + width) / snapshot.cellWidth));
    rects.push({ r0, r1, c0, c1 });
  }

  if (rects.length === 0) return undefined;
  rects.sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
  const first = rects[0];
  const last = rects[rects.length - 1];
  if (first === undefined || last === undefined) return undefined;

  return {
    startRow: first.r0,
    startCol: first.c0,
    endRow: last.r1,
    endCol: last.c1,
    text: selectedText,
  };
}

/** 控制键名与 `xterm` `evaluateKeyboardEvent` 所需 `keyCode` 映射。 */
const CONTROL_KEY_CODES: Readonly<
  Record<'Backspace' | 'Delete' | 'ArrowLeft' | 'ArrowRight', number>
> = {
  Backspace: 8,
  Delete: 46,
  ArrowLeft: 37,
  ArrowRight: 39,
};

/** 向 `.xterm-helper-textarea` 派发合成控制键事件驱动 `xterm` 发送标准转义序列。 */
function dispatchTerminalControlKey(
  textarea: HTMLTextAreaElement,
  key: 'Backspace' | 'Delete' | 'ArrowLeft' | 'ArrowRight',
): void {
  if (!textarea.isConnected || textarea.readOnly) return;
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      code: key,
      keyCode: CONTROL_KEY_CODES[key],
      which: CONTROL_KEY_CODES[key],
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** 向 `.xterm-helper-textarea` 派发 `insertText` 输入事件插入单行文本。 */
function dispatchTerminalInsertText(textarea: HTMLTextAreaElement, text: string): void {
  if (!textarea.isConnected || textarea.readOnly || text === '') return;
  if (typeof InputEvent === 'undefined') return;
  textarea.dispatchEvent(
    new InputEvent('input', {
      inputType: 'insertText',
      data: text,
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** 按步骤序列有序执行光标移动、退格删除与文本插入。 */
function executeTerminalTextSteps(
  textarea: HTMLTextAreaElement,
  steps: readonly TerminalTextStep[],
): void {
  for (const step of steps) {
    if (step.kind === 'move-left') {
      for (let i = 0; i < step.count; i += 1) {
        dispatchTerminalControlKey(textarea, 'ArrowLeft');
      }
      continue;
    }
    if (step.kind === 'move-right') {
      for (let i = 0; i < step.count; i += 1) {
        dispatchTerminalControlKey(textarea, 'ArrowRight');
      }
      continue;
    }
    if (step.kind === 'backspace') {
      for (let i = 0; i < step.count; i += 1) {
        dispatchTerminalControlKey(textarea, 'Backspace');
      }
      continue;
    }
    if (step.bracketed) {
      dispatchSyntheticPaste(textarea, step.text);
      dispatchSyntheticPaste(textarea, '');
    } else {
      dispatchTerminalInsertText(textarea, step.text);
    }
  }
}

/** 判断键盘事件是否为纯修饰键，避免按住修饰键清空连续撤销预期快照。 */
function isModifierKeyEvent(event: KeyboardEvent): boolean {
  return (
    event.key === 'Shift' ||
    event.key === 'Control' ||
    event.key === 'Alt' ||
    event.key === 'Meta' ||
    event.code === 'ShiftLeft' ||
    event.code === 'ShiftRight' ||
    event.code === 'ControlLeft' ||
    event.code === 'ControlRight' ||
    event.code === 'AltLeft' ||
    event.code === 'AltRight' ||
    event.code === 'MetaLeft' ||
    event.code === 'MetaRight'
  );
}

/** 解析当前键盘事件或焦点所属的右侧栏终端卡片 DOM 结构。 */
function resolveActiveTerminal(target: EventTarget | null): ActiveTerminalElements | undefined {
  const candidate =
    target instanceof Element
      ? target
      : document.activeElement instanceof Element
        ? document.activeElement
        : null;
  if (candidate === null) return undefined;
  const xterm = candidate.closest(XTERM_SELECTOR);
  if (xterm === null) return undefined;
  const root = xterm.closest(SIDEBAR_TERMINAL_SELECTOR);
  if (root === null) return undefined;
  const textarea = xterm.querySelector<HTMLTextAreaElement>(XTERM_TEXTAREA_SELECTOR);
  if (textarea === null) return undefined;
  return { root, xterm, textarea };
}

/** 通过非冒泡 `copy` 事件无副作用地读取 xterm 当前选中文本。 */
function readXtermSelection(xterm: Element): string {
  if (typeof DataTransfer === 'undefined' || typeof ClipboardEvent === 'undefined') return '';
  try {
    const dt = new DataTransfer();
    const probe = new ClipboardEvent('copy', {
      bubbles: false,
      cancelable: true,
      clipboardData: dt,
    });
    xterm.dispatchEvent(probe);
    if (!probe.defaultPrevented) return '';
    return dt.getData('text/plain');
  } catch {
    return '';
  }
}

/** 向 `.xterm` 派发非冒泡单击事件清除当前选区，避免触发鼠标上报或 PTY 输出。 */
function clearXtermSelection(xterm: Element, platform: TerminalPlatform): void {
  const screen = xterm.querySelector(XTERM_SCREEN_SELECTOR) ?? xterm;
  const rect = screen.getBoundingClientRect();
  const mouseEventsActive = xterm.classList.contains(XTERM_MOUSE_EVENTS_CLASS);
  const modifiers = resolveClearSelectionMouseModifiers(platform, mouseEventsActive);
  try {
    xterm.dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: false,
        cancelable: true,
        button: 0,
        detail: 1,
        clientX: rect.left + 1,
        clientY: rect.top + 1,
        shiftKey: modifiers.shiftKey,
        altKey: modifiers.altKey,
      }),
    );
    document.dispatchEvent(
      new MouseEvent('mouseup', {
        bubbles: false,
        cancelable: true,
        button: 0,
        altKey: false,
      }),
    );
  } catch {
    // 忽略受限 DOM 环境下的选区清除异常
  }
}

/** 将选中文本写入系统剪贴板并保留终端选区。 */
function copyTerminalSelection(text: string): void {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (typeof clipboard?.writeText === 'function') {
    const pending = clipboard.writeText(text);
    void pending.catch(() => undefined);
    return;
  }
  try {
    document.execCommand?.('copy');
  } catch {
    // 忽略非安全上下文下回退复制失败
  }
}

/**
 * 向 xterm 输入文本框派发合成 `paste` 事件，复用其换行归一化与括号粘贴。
 * 空文本用于按当前括号粘贴模式发送空括号帧以清除活动选区，并清空输入框残留值。
 */
function dispatchSyntheticPaste(textarea: HTMLTextAreaElement, text: string): void {
  if (!textarea.isConnected || textarea.readOnly) return;
  if (typeof DataTransfer === 'undefined' || typeof ClipboardEvent === 'undefined') return;
  try {
    const dt = new DataTransfer();
    if (text !== '') dt.setData('text/plain', text);
    textarea.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      }),
    );
  } catch {
    // 忽略受限环境下的合成粘贴异常
  }
}

/** 按粘贴完成计划顺序派发回退文本粘贴与空粘贴清除高亮。 */
function runPasteCompletionSteps(
  steps: readonly TerminalPasteCompletionStep[],
  textarea: HTMLTextAreaElement,
  clipboardText: string | null,
): void {
  for (const step of steps) {
    if (step === 'paste-clipboard') {
      if (typeof clipboardText === 'string' && clipboardText !== '') {
        dispatchSyntheticPaste(textarea, clipboardText);
      }
      continue;
    }
    dispatchSyntheticPaste(textarea, '');
  }
}

/**
 * 安装右侧栏 Shell 卡片的 `Ctrl+C`/`Ctrl+V`（macOS `Cmd+C`/`Cmd+V`）剪贴板快捷键增强。
 * @returns 清理函数，移除全部监听与待执行回退定时器。
 */
export function installTerminalShortcuts(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  const platform = readRuntimePlatform();
  let disposed = false;
  let copyHoldActive = false;
  let dispatchingSynthetic = false;
  const pendingCleanups = new Set<() => void>();
  const runtimeStates = new WeakMap<Element, TerminalRuntimeState>();

  const runSynthetic = (fn: () => void): void => {
    dispatchingSynthetic = true;
    try {
      fn();
    } finally {
      dispatchingSynthetic = false;
    }
  };

  const getRuntimeState = (xterm: Element): TerminalRuntimeState => {
    let state = runtimeStates.get(xterm);
    if (state === undefined) {
      state = {
        awaitingNewPrompt: false,
        submittedRow: -1,
        lockedPrompt: undefined,
        preferredNavigationCol: null,
        undoStack: new TerminalUndoStack(),
        undoDispatcher: new TerminalUndoDispatcher(),
        lastBackspaceSnapshotKey: '',
        pendingBackspaces: 0,
        lastBackspaceAt: 0,
      };
      runtimeStates.set(xterm, state);
    }
    return state;
  };

  const schedulePasteCompletion = (root: Element, textarea: HTMLTextAreaElement): void => {
    let nativePasteSeen = false;
    const onNativePaste = (event: Event): void => {
      // 仅浏览器原生粘贴置位，避免合成空粘贴再次触发完成流程
      if (event.isTrusted) nativePasteSeen = true;
    };
    root.addEventListener('paste', onNativePaste, true);

    let timerId: ReturnType<typeof setTimeout> | undefined;
    const cleanup = (): void => {
      root.removeEventListener('paste', onNativePaste, true);
      if (timerId !== undefined) {
        clearTimeout(timerId);
        timerId = undefined;
      }
      pendingCleanups.delete(cleanup);
    };
    pendingCleanups.add(cleanup);

    const completePaste = (clipboardText: string | null): void => {
      const steps = planTerminalPasteCompletion({
        nativePasteSeen,
        clipboardText,
        targetReady: !disposed && textarea.isConnected && !textarea.readOnly,
      });
      runPasteCompletionSteps(steps, textarea, clipboardText);
    };

    timerId = setTimeout(() => {
      cleanup();
      if (disposed || !textarea.isConnected || textarea.readOnly) return;
      if (nativePasteSeen) {
        completePaste(null);
        return;
      }
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
      if (typeof clipboard?.readText !== 'function') {
        completePaste(null);
        return;
      }
      void clipboard
        .readText()
        .then((text) => {
          completePaste(typeof text === 'string' ? text : null);
        })
        .catch(() => undefined);
    }, 0);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed || dispatchingSynthetic) return;

    const terminal = resolveActiveTerminal(event.target);
    if (terminal === undefined) return;

    const isComposing = event.isComposing || event.keyCode === IME_COMPOSITION_KEY_CODE;
    const altGraph =
      typeof event.getModifierState === 'function' && event.getModifierState('AltGraph');
    const writable = !terminal.textarea.readOnly;
    const state = getRuntimeState(terminal.xterm);

    const isArrowUp = event.key === 'ArrowUp' || event.code === 'ArrowUp';
    const isArrowDown = event.key === 'ArrowDown' || event.code === 'ArrowDown';

    if (event.ctrlKey || event.metaKey) {
      state.preferredNavigationCol = null;
      state.pendingBackspaces = 0;
      const candidateKey = normalizeShortcutKey(event.code, event.key);
      if (candidateKey === null) {
        const snapshot = readTerminalDomSnapshot(terminal.xterm);
        const prompt = resolveActivePrompt(snapshot, state);
        const undoDecision = decideTerminalUndoShortcut({
          platform,
          code: event.code,
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          altGraph,
          isComposing,
          writable,
          hasActivePrompt: prompt !== undefined,
        });
        if (undoDecision === 'passthrough' || prompt === undefined) {
          if (!isModifierKeyEvent(event)) state.undoDispatcher.invalidate();
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (readXtermSelection(terminal.xterm) !== '') {
          clearXtermSelection(terminal.xterm, platform);
        }
        const domLive = extractCommandTextAndCursor(
          snapshot.rows,
          snapshot.cols,
          prompt,
          snapshot.cursor,
        );
        const step = state.undoDispatcher.plan(state.undoStack, undoDecision, domLive);
        if (step === undefined) return;
        const steps = planTextDiffSequence(step.current, step.target);
        runSynthetic(() => {
          executeTerminalTextSteps(terminal.textarea, steps);
        });
        return;
      }

      const selectedText = candidateKey === 'c' ? readXtermSelection(terminal.xterm) : '';
      const decision = decideTerminalClipboardShortcut({
        platform,
        code: event.code,
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        altGraph,
        isComposing,
        repeat: event.repeat,
        hasSelection: selectedText !== '',
        writable,
        copyHoldActive,
      });

      if (decision.kind === 'passthrough') {
        if (
          candidateKey === 'c' &&
          event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          !isComposing &&
          writable
        ) {
          const snapshot = readTerminalDomSnapshot(terminal.xterm);
          state.awaitingNewPrompt = true;
          state.submittedRow = snapshot.cursor.row;
          state.lockedPrompt = undefined;
          state.undoStack.reset();
          state.undoDispatcher.invalidate();
        }
        return;
      }

      if (decision.kind === 'suppress') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (decision.kind === 'copy') {
        event.preventDefault();
        event.stopPropagation();
        if (event.ctrlKey && !event.shiftKey) {
          copyHoldActive = true;
        }
        copyTerminalSelection(selectedText);
        return;
      }

      if (document.activeElement !== terminal.textarea) {
        terminal.textarea.focus({ preventScroll: true });
      }
      state.undoDispatcher.invalidate();
      // 粘贴前记录撤销快照；若存在可编辑鼠标选区则先删除以实现替换
      const snapshot = readTerminalDomSnapshot(terminal.xterm);
      const prompt = resolveActivePrompt(snapshot, state);
      if (prompt !== undefined) {
        const live = extractCommandTextAndCursor(
          snapshot.rows,
          snapshot.cols,
          prompt,
          snapshot.cursor,
        );
        state.undoStack.recordBeforeEdit(live, 'atomic', Date.now());
      }
      const pasteSelectionText = readXtermSelection(terminal.xterm);
      if (pasteSelectionText !== '') {
        const selRange = readXtermSelectionRange(terminal.xterm, snapshot, pasteSelectionText);
        clearXtermSelection(terminal.xterm, platform);
        if (prompt !== undefined && selRange !== undefined) {
          const editableSel = validateEditableSelection(
            snapshot.rows,
            snapshot.cols,
            prompt,
            selRange,
          );
          if (editableSel !== undefined) {
            const live = extractCommandTextAndCursor(
              snapshot.rows,
              snapshot.cols,
              prompt,
              snapshot.cursor,
            );
            const steps = planSelectionDeleteSequence(
              live.text,
              live.cursorOffset,
              editableSel.startOffset,
              editableSel.endOffset,
            );
            runSynthetic(() => {
              executeTerminalTextSteps(terminal.textarea, steps);
            });
          }
        }
      }
      // 仅阻止传播跳过 xterm keydown（避免发送 ^V），保留默认行为让浏览器派发可信原生 paste
      event.stopPropagation();
      schedulePasteCompletion(terminal.root, terminal.textarea);
      return;
    }

    if (!writable || isComposing || altGraph) return;
    if (!isModifierKeyEvent(event)) state.undoDispatcher.invalidate();

    const snapshot = readTerminalDomSnapshot(terminal.xterm);
    const prompt = resolveActivePrompt(snapshot, state);

    if (!isArrowUp && !isArrowDown) {
      state.preferredNavigationCol = null;
    }

    if (event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter') {
      state.awaitingNewPrompt = true;
      state.submittedRow = snapshot.cursor.row;
      state.lockedPrompt = undefined;
      state.undoStack.reset();
      return;
    }

    if (isArrowUp || isArrowDown) {
      const navDecision = planLineNavigation({
        writable,
        isComposing,
        altGraph,
        hasModifier: event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
        direction: isArrowUp ? 'up' : 'down',
        rows: snapshot.rows,
        cols: snapshot.cols,
        prompt,
        cursor: snapshot.cursor,
        preferredCol: state.preferredNavigationCol,
      });
      if (navDecision.kind === 'move') {
        event.preventDefault();
        event.stopPropagation();
        if (readXtermSelection(terminal.xterm) !== '') {
          clearXtermSelection(terminal.xterm, platform);
        }
        state.preferredNavigationCol = navDecision.preferredCol;
        runSynthetic(() => {
          executeTerminalTextSteps(terminal.textarea, navDecision.steps);
        });
        return;
      }
      state.preferredNavigationCol = null;
      state.undoStack.reset();
      return;
    }

    const selectedText = readXtermSelection(terminal.xterm);
    if (selectedText !== '') {
      const selRange = readXtermSelectionRange(terminal.xterm, snapshot, selectedText);
      const editableSel =
        prompt !== undefined && selRange !== undefined
          ? validateEditableSelection(snapshot.rows, snapshot.cols, prompt, selRange)
          : undefined;
      const selDecision = decideSelectionKeyInteraction({
        writable,
        isComposing,
        altGraph,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        key: event.key,
        code: event.code,
        hasSelection: true,
        selectionEditable: editableSel !== undefined,
      });

      if (
        selDecision.kind === 'delete-selection' &&
        editableSel !== undefined &&
        prompt !== undefined
      ) {
        event.preventDefault();
        event.stopPropagation();
        clearXtermSelection(terminal.xterm, platform);
        const live = extractCommandTextAndCursor(
          snapshot.rows,
          snapshot.cols,
          prompt,
          snapshot.cursor,
        );
        state.undoStack.recordBeforeEdit(live, 'atomic', Date.now());
        const steps = planSelectionDeleteSequence(
          live.text,
          live.cursorOffset,
          editableSel.startOffset,
          editableSel.endOffset,
        );
        runSynthetic(() => {
          executeTerminalTextSteps(terminal.textarea, steps);
        });
        return;
      }

      if (selDecision.kind === 'clear-selection-only') {
        event.preventDefault();
        event.stopPropagation();
        clearXtermSelection(terminal.xterm, platform);
        return;
      }

      if (
        selDecision.kind === 'replace-selection-char' &&
        editableSel !== undefined &&
        prompt !== undefined
      ) {
        event.preventDefault();
        event.stopPropagation();
        clearXtermSelection(terminal.xterm, platform);
        const live = extractCommandTextAndCursor(
          snapshot.rows,
          snapshot.cols,
          prompt,
          snapshot.cursor,
        );
        state.undoStack.recordBeforeEdit(live, 'atomic', Date.now());
        const steps = planSelectionDeleteSequence(
          live.text,
          live.cursorOffset,
          editableSel.startOffset,
          editableSel.endOffset,
        );
        runSynthetic(() => {
          executeTerminalTextSteps(terminal.textarea, [
            ...steps,
            { kind: 'insert-text', text: selDecision.char, bracketed: false },
          ]);
        });
        return;
      }

      if (selDecision.kind === 'clear-and-passthrough') {
        clearXtermSelection(terminal.xterm, platform);
        if (prompt !== undefined) {
          const live = extractCommandTextAndCursor(
            snapshot.rows,
            snapshot.cols,
            prompt,
            snapshot.cursor,
          );
          const editKind = event.key === ' ' ? 'atomic' : 'typing';
          state.undoStack.recordBeforeEdit(live, editKind, Date.now());
        }
        return;
      }
    }

    const isBackspaceKey = event.key === 'Backspace' || event.code === 'Backspace';
    if (!isBackspaceKey) {
      state.pendingBackspaces = 0;
    }

    const backspaceSnapshotKey = `${snapshot.cursor.row}:${snapshot.cursor.col}:${snapshot.rows[snapshot.cursor.row] ?? ''}`;
    const now = Date.now();
    if (
      backspaceSnapshotKey !== state.lastBackspaceSnapshotKey ||
      now - state.lastBackspaceAt > 150
    ) {
      state.pendingBackspaces = 0;
      state.lastBackspaceSnapshotKey = backspaceSnapshotKey;
    }

    const effectiveCursorForGuard =
      prompt !== undefined && snapshot.cursor.row === prompt.startRow
        ? {
            ...snapshot.cursor,
            col: Math.max(0, snapshot.cursor.col - state.pendingBackspaces),
          }
        : snapshot.cursor;

    if (
      decideBackspaceGuard({
        writable,
        isComposing,
        altGraph,
        hasModifier: event.ctrlKey || event.metaKey || event.altKey,
        key: event.key,
        code: event.code,
        prompt,
        cursor: effectiveCursorForGuard,
      }) === 'suppress'
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (isBackspaceKey) {
      state.pendingBackspaces += 1;
      state.lastBackspaceAt = now;
      state.lastBackspaceSnapshotKey = backspaceSnapshotKey;
    }

    if (prompt !== undefined && !event.altKey) {
      const isDeleteKey = isBackspaceKey || event.key === 'Delete' || event.code === 'Delete';
      const isPrintable =
        countCodePoints(event.key) === 1 && (event.key.codePointAt(0) ?? 0) >= 0x20;
      if (isDeleteKey || isPrintable) {
        const live = extractCommandTextAndCursor(
          snapshot.rows,
          snapshot.cols,
          prompt,
          snapshot.cursor,
        );
        const editKind = isDeleteKey ? 'delete' : event.key === ' ' ? 'atomic' : 'typing';
        state.undoStack.recordBeforeEdit(live, editKind, now);
      }
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (!copyHoldActive) return;
    if (
      normalizeShortcutKey(event.code, event.key) === 'c' ||
      event.key === 'Control' ||
      event.code === 'ControlLeft' ||
      event.code === 'ControlRight'
    ) {
      copyHoldActive = false;
    }
  };

  const onBlur = (): void => {
    copyHoldActive = false;
  };

  const onMouseDown = (event: MouseEvent): void => {
    if (disposed || !event.isTrusted) return;
    const terminal = resolveActiveTerminal(event.target);
    if (terminal === undefined) return;
    const state = getRuntimeState(terminal.xterm);
    state.preferredNavigationCol = null;
    state.undoDispatcher.invalidate();
  };

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);
  document.addEventListener('mousedown', onMouseDown, true);
  if (typeof window !== 'undefined') {
    window.addEventListener('blur', onBlur);
  }

  return () => {
    disposed = true;
    copyHoldActive = false;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('keyup', onKeyUp, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', onBlur);
    }
    for (const cleanup of [...pendingCleanups]) {
      cleanup();
    }
    pendingCleanups.clear();
  };
}
