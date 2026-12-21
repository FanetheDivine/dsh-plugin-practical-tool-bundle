/**
 * 右侧栏 Shell 卡片剪贴板快捷键增强：导出跨平台按键判定与粘贴完成计划纯函数及捕获阶段控制器，
 * 为 `[data-sidebar-terminal]` 内的 `@xterm/xterm` 提供 `Ctrl+C` 条件复制/中断与 `Ctrl+V` 单次粘贴并无选中态。
 */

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
  | { readonly kind: 'copy'; readonly clearSelection: true }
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
      return { kind: 'copy', clearSelection: true };
    }
    if (input.repeat || !input.writable) return { kind: 'suppress' };
    return { kind: 'paste', allowNativePaste: true };
  }

  if (!input.ctrlKey || input.metaKey) {
    return { kind: 'passthrough' };
  }

  if (normalizedKey === 'c') {
    if (input.shiftKey) {
      if (input.repeat || !input.hasSelection) return { kind: 'suppress' };
      return { kind: 'copy', clearSelection: true };
    }
    if (input.repeat) {
      return input.hasSelection || input.copyHoldActive
        ? { kind: 'suppress' }
        : { kind: 'passthrough' };
    }
    if (input.hasSelection) {
      return { kind: 'copy', clearSelection: true };
    }
    return { kind: 'passthrough' };
  }

  if (input.repeat || !input.writable) return { kind: 'suppress' };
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

/** 将选中文本写入系统剪贴板并清除终端选区。 */
function copyTerminalSelection(text: string, xterm: Element, platform: TerminalPlatform): void {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (typeof clipboard?.writeText === 'function') {
    const pending = clipboard.writeText(text);
    clearXtermSelection(xterm, platform);
    void pending.catch(() => undefined);
    return;
  }
  try {
    document.execCommand?.('copy');
  } catch {
    // 忽略非安全上下文下回退复制失败
  }
  clearXtermSelection(xterm, platform);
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
  const pendingCleanups = new Set<() => void>();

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
    if (disposed) return;
    if (!event.ctrlKey && !event.metaKey) return;

    const terminal = resolveActiveTerminal(event.target);
    if (terminal === undefined) return;

    // 仅在命中候选按键时才探测选区，避免非 C/V 快捷键触发多余事件
    const candidateKey = normalizeShortcutKey(event.code, event.key);
    if (candidateKey === null) return;

    const selectedText = candidateKey === 'c' ? readXtermSelection(terminal.xterm) : '';
    const isComposing = event.isComposing || event.keyCode === IME_COMPOSITION_KEY_CODE;
    const altGraph =
      typeof event.getModifierState === 'function' && event.getModifierState('AltGraph');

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
      writable: !terminal.textarea.readOnly,
      copyHoldActive,
    });

    if (decision.kind === 'passthrough') return;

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
      copyTerminalSelection(selectedText, terminal.xterm, platform);
      return;
    }

    if (document.activeElement !== terminal.textarea) {
      terminal.textarea.focus({ preventScroll: true });
    }
    // 仅阻止传播跳过 xterm keydown（避免发送 ^V），保留默认行为让浏览器派发可信原生 paste
    event.stopPropagation();
    schedulePasteCompletion(terminal.root, terminal.textarea);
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

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);
  if (typeof window !== 'undefined') {
    window.addEventListener('blur', onBlur);
  }

  return () => {
    disposed = true;
    copyHoldActive = false;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('keyup', onKeyUp, true);
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', onBlur);
    }
    for (const cleanup of [...pendingCleanups]) {
      cleanup();
    }
    pendingCleanups.clear();
  };
}
