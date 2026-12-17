/**
 * 右侧文档区「引用文本」浮窗控制器：
 * 1. 对齐宿主 `dsh-message-quotes` 胶囊按钮样式与 `text-interaction` 定位规则；
 * 2. 仅在文件无未保存修改时，于代码/源码编辑态与 Markdown 渲染预览态选中非空文本后展示；
 * 3. 点击后复用宿主 `conversation.input.for().addReferences` 在光标处写入原生引用芯片并聚焦。
 */
import type { PracticalToolKey } from '../locales.ts';
import {
  isDraftDirty,
  parseFileResourceAddress,
  readDiskFile,
  sidebarDraftStore,
} from './draft-store.ts';
import type { CodeEditorSelection, ViewportRect } from './editor-engine.ts';
import {
  type HostServicesLike,
  type MentionReference,
  notifyMentionFailure,
  resolveSessionInput,
  resolveSidebarSessionId,
  type SessionInputLike,
} from './hover-mention.ts';
import {
  formatTextQuote,
  formatTextQuoteChipLabel,
  resolveAbsoluteQuotePath,
  resolveMarkdownSourceRange,
  TEXT_QUOTE_SOURCE_NAME,
  type TextQuotePayload,
} from './text-quote-format.ts';
import { resolveSessionCwd } from './text-quote-jump.ts';

/** 浮窗样式 `<style>` 节点 id。 */
export const QUOTE_POPOVER_STYLE_ID = 'dsh-sft-quote-popover-style';

/** 浮窗根容器 DOM 标记属性。 */
export const QUOTE_POPOVER_ATTR = 'data-dsh-sft-quote-popover';

/** 浮窗按钮 DOM 标记属性。 */
export const QUOTE_BUTTON_ATTR = 'data-dsh-sft-quote-btn';

/** 浮窗与选区矩形之间的垂直间距（px），对齐宿主 `text-interaction.ts`。 */
const POPOVER_GAP_PX = 8;

/** 浮窗样式：复用 DSH `dsh-message-quotes` 原生 `--dsw-*` 主题令牌与胶囊外观。 */
export const QUOTE_POPOVER_STYLE_CSS = [
  '.dsh-sft-quote-popover {',
  '  position: fixed;',
  '  z-index: 9998;',
  '  pointer-events: auto;',
  '}',
  '.dsh-sft-quote-btn {',
  '  padding: 5px 10px;',
  '  border: none;',
  '  border-radius: 999px;',
  '  corner-shape: round;',
  '  background: var(--dsw-alias-button-floating-fill);',
  '  --dsw-elevation-stroke-color: var(--dsw-alias-border-l3);',
  '  box-shadow: var(--dsw-elevation-panel);',
  '  color: var(--dsw-alias-label-primary);',
  '  font: var(--dsw-font-xs-13);',
  '  cursor: pointer;',
  '  white-space: nowrap;',
  '  line-height: 1.2;',
  '}',
  '.dsh-sft-quote-btn:focus-visible {',
  '  background: var(--dsw-alias-button-floating-hover);',
  '}',
  '@media (hover: hover) {',
  '  .dsh-sft-quote-btn:hover {',
  '    background: var(--dsw-alias-button-floating-hover);',
  '  }',
  '}',
].join('\n');

/** 代码编辑器上报的当前活跃选区快照。 */
export interface ActiveCodeSelection {
  readonly address: string;
  readonly shellEl: HTMLElement;
  readonly selection: CodeEditorSelection;
  readonly getAnchorRect: () => ViewportRect | undefined;
  readonly clearSelection: () => void;
}

/** 浮窗插入结果。 */
export type TextQuoteInsertResult =
  | { readonly ok: true; readonly input: SessionInputLike }
  | {
      readonly ok: false;
      readonly reason: 'invalid' | 'unavailable' | 'rejected' | 'error';
      readonly input?: SessionInputLike;
    };

/** 活跃浮窗绑定载荷。 */
interface ActivePopoverTarget {
  readonly kind: 'code' | 'markdown';
  readonly address: string;
  readonly containerEl: HTMLElement;
  readonly payload: TextQuotePayload;
  readonly getAnchorRect: () => ViewportRect | undefined;
  readonly clearSelection: () => void;
}

/** 浮窗定位结果。 */
export interface PopoverPlacement {
  readonly left: number;
  readonly top: number;
  readonly visible: boolean;
}

/** 判断两个视口矩形是否相交。 */
function rectsIntersect(a: ViewportRect, b: ViewportRect): boolean {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

/**
 * 按宿主 `text-interaction.ts` 规则计算浮窗固定坐标：
 * 水平居中于锚点与可视区交集，优先置于锚点上方 8px，顶部空间不足时落至下方 8px 并钳制在可视边界内。
 */
export function computePopoverPosition(
  anchor: ViewportRect,
  visible: ViewportRect,
  size: { readonly width: number; readonly height: number },
): PopoverPlacement {
  if (
    visible.right <= visible.left ||
    visible.bottom <= visible.top ||
    !rectsIntersect(anchor, visible)
  ) {
    return { left: 0, top: 0, visible: false };
  }
  const overlapLeft = Math.max(anchor.left, visible.left);
  const overlapRight = Math.min(anchor.right, visible.right);
  const rawX = (overlapLeft + overlapRight - size.width) / 2;
  const above = anchor.top - POPOVER_GAP_PX - size.height;
  const below = anchor.bottom + POPOVER_GAP_PX;
  const preferredY = above >= visible.top ? above : below;
  const maxLeft = Math.max(visible.left, visible.right - size.width);
  const maxTop = Math.max(visible.top, visible.bottom - size.height);
  return {
    left: Math.max(visible.left, Math.min(rawX, maxLeft)),
    top: Math.max(visible.top, Math.min(preferredY, maxTop)),
    visible: true,
  };
}

/** 将文本引用载荷封装为宿主原生引用芯片插入对象。 */
export function buildTextQuoteReference(payload: TextQuotePayload): MentionReference | undefined {
  if (payload.path.trim() === '' || payload.text.length === 0) return undefined;
  const label = formatTextQuoteChipLabel(payload.path, payload);
  const serialized = formatTextQuote(payload);
  return {
    source: TEXT_QUOTE_SOURCE_NAME as 'reference',
    ref: serialized,
    label,
    appearance: 'file',
    clipboardText: serialized,
  };
}

/** 通过宿主 `conversation.input` 把文本引用芯片写入当前会话光标位置并聚焦输入框。 */
export function insertTextQuote(
  host: HostServicesLike,
  sessionId: string,
  payload: TextQuotePayload,
): TextQuoteInsertResult {
  const reference = buildTextQuoteReference(payload);
  if (reference === undefined) return { ok: false, reason: 'invalid' };
  const input = resolveSessionInput(host, sessionId);
  if (input === undefined) return { ok: false, reason: 'unavailable' };
  try {
    if (!input.canInsertReferences()) return { ok: false, reason: 'unavailable', input };
    if (!input.addReferences([reference])) return { ok: false, reason: 'rejected', input };
    input.focus();
    return { ok: true, input };
  } catch {
    return { ok: false, reason: 'error', input };
  }
}

/** 检查指定地址或编辑器节点是否存在未保存修改（存在时严格禁止弹出浮窗）。 */
export function isFileDirtyForQuote(address: string, containerEl?: Element | null): boolean {
  if (sidebarDraftStore.isAddressDirty(address)) return true;
  const draft = sidebarDraftStore.getDraft(address);
  if (isDraftDirty(draft)) return true;
  if (containerEl !== undefined && containerEl !== null) {
    const editorEl = containerEl.matches('[data-dsh-sft-editor="true"]')
      ? containerEl
      : containerEl.querySelector('[data-dsh-sft-editor="true"]');
    if (editorEl?.getAttribute('data-dsh-sft-dirty') === 'true') return true;
    if (editorEl?.getAttribute('data-dsh-sft-draft-preview') === 'true') return true;
  }
  return false;
}

type CodeSelectionListener = (selection: ActiveCodeSelection | null) => void;

const codeSelectionListeners = new Set<CodeSelectionListener>();
let latestCodeSelection: ActiveCodeSelection | null = null;

/** 由代码编辑器在选区变化时上报当前活跃选区（折叠或卸载时传 null）。 */
export function reportCodeEditorSelection(selection: ActiveCodeSelection | null): void {
  latestCodeSelection = selection;
  for (const listener of codeSelectionListeners) {
    listener(selection);
  }
}

/** 计算容器在当前视口中的有效裁剪边界（参考 `text-interaction.ts`）。 */
function visibleBoundsForContainer(container: HTMLElement): ViewportRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  let left = 0;
  let top = 0;
  let right = vw;
  let bottom = vh;
  const body = container.closest<HTMLElement>('[data-textpreview-body]') ?? container;
  for (let node: HTMLElement | null = body; node !== null; node = node.parentElement) {
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const style = window.getComputedStyle(node);
    if (/(auto|scroll|hidden|clip)/u.test(style.overflowX)) {
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }
    if (/(auto|scroll|hidden|clip)/u.test(style.overflowY)) {
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
  }
  return { left, top, right, bottom };
}

/** 读取 DOM 选区首个可见客户端矩形。 */
function firstVisibleRangeRect(range: Range, visible: ViewportRect): ViewportRect | undefined {
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 || r.height > 0);
  if (rects.length === 0) {
    const bounding = range.getBoundingClientRect();
    if (bounding.width <= 0 && bounding.height <= 0) return undefined;
    return {
      left: bounding.left,
      top: bounding.top,
      right: bounding.right,
      bottom: bounding.bottom,
    };
  }
  for (const r of rects) {
    const rect: ViewportRect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    if (rectsIntersect(rect, visible)) return rect;
  }
  const first = rects[0];
  return first === undefined
    ? undefined
    : { left: first.left, top: first.top, right: first.right, bottom: first.bottom };
}

/** 提取渲染态 Markdown DOM 选区的前后文与相对位置比例，辅助源码精确反查。 */
function extractMarkdownSelectionContext(
  markdownRoot: HTMLElement,
  range: Range,
): { readonly prefix: string; readonly suffix: string; readonly ratio: number } {
  const totalText = markdownRoot.textContent ?? '';
  let prefixFull = '';
  let suffixFull = '';
  try {
    const preRange = markdownRoot.ownerDocument.createRange();
    preRange.selectNodeContents(markdownRoot);
    preRange.setEnd(range.startContainer, range.startOffset);
    prefixFull = preRange.toString();

    const postRange = markdownRoot.ownerDocument.createRange();
    postRange.selectNodeContents(markdownRoot);
    postRange.setStart(range.endContainer, range.endOffset);
    suffixFull = postRange.toString();
  } catch {
    // 异常 DOM 节点下忽略前后文并回退默认比例
  }
  const totalLen = Math.max(1, totalText.length);
  return {
    prefix: prefixFull.slice(-120),
    suffix: suffixFull.slice(0, 120),
    ratio: Math.max(0, Math.min(1, prefixFull.length / totalLen)),
  };
}

/** 判断节点是否位于交互控件内部（避免按钮或输入框文字误触发引用浮窗）。 */
function isInsideInteractiveControl(node: Node | null): boolean {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  if (el === null) return false;
  return (
    el.closest(
      'button, input, textarea, [contenteditable="true"], [data-text-interaction-exclude]',
    ) !== null
  );
}

/** 安装右侧文件区「引用文本」浮窗控制器。 */
export function installTextQuotePopover(options: {
  readonly host: HostServicesLike;
  readonly translate: (key: PracticalToolKey) => string;
}): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => undefined;
  }

  let styleEl = document.getElementById(QUOTE_POPOVER_STYLE_ID) as HTMLStyleElement | null;
  if (styleEl === null) {
    styleEl = document.createElement('style');
    styleEl.id = QUOTE_POPOVER_STYLE_ID;
    document.head?.appendChild(styleEl);
  }
  styleEl.textContent = QUOTE_POPOVER_STYLE_CSS;

  const popoverEl = document.createElement('div');
  popoverEl.className = 'dsh-sft-quote-popover';
  popoverEl.setAttribute(QUOTE_POPOVER_ATTR, 'true');

  const buttonEl = document.createElement('button');
  buttonEl.type = 'button';
  buttonEl.className = 'dsh-sft-quote-btn';
  buttonEl.setAttribute(QUOTE_BUTTON_ATTR, 'true');
  popoverEl.appendChild(buttonEl);

  let activeTarget: ActivePopoverTarget | null = null;
  let pointerDown = false;
  let disposed = false;
  let mdRequestToken = 0;

  /** 缓存已保存 Markdown 文件的磁盘源码，避免重复拉取。 */
  const markdownSourceCache = new Map<string, string>();
  const markdownInFlight = new Map<string, Promise<string | undefined>>();

  const hidePopover = (): void => {
    activeTarget = null;
    if (popoverEl.parentElement !== null) {
      popoverEl.remove();
    }
  };

  const positionPopover = (): void => {
    if (activeTarget === null) return;
    if (!activeTarget.containerEl.isConnected) {
      hidePopover();
      return;
    }
    if (isFileDirtyForQuote(activeTarget.address, activeTarget.containerEl)) {
      hidePopover();
      return;
    }
    const anchor = activeTarget.getAnchorRect();
    if (anchor === undefined) {
      hidePopover();
      return;
    }
    const visible = visibleBoundsForContainer(activeTarget.containerEl);
    const label = options.translate('sidebarFileTools.quote.button');
    buttonEl.textContent = label;
    buttonEl.setAttribute('aria-label', label);
    if (popoverEl.parentElement === null) {
      popoverEl.style.visibility = 'hidden';
      document.body?.appendChild(popoverEl);
    }
    const rect = popoverEl.getBoundingClientRect();
    const placement = computePopoverPosition(anchor, visible, {
      width: rect.width || 76,
      height: rect.height || 28,
    });
    if (!placement.visible) {
      popoverEl.style.visibility = 'hidden';
      return;
    }
    popoverEl.style.left = `${Math.round(placement.left)}px`;
    popoverEl.style.top = `${Math.round(placement.top)}px`;
    popoverEl.style.visibility = 'visible';
  };

  const showTarget = (target: ActivePopoverTarget): void => {
    if (disposed) return;
    if (isFileDirtyForQuote(target.address, target.containerEl)) {
      hidePopover();
      return;
    }
    activeTarget = target;
    positionPopover();
  };

  const buildPayloadForAddress = (
    address: string,
    previewEl: Element,
    range: {
      readonly startLine: number;
      readonly startCol: number;
      readonly endLine: number;
      readonly endCol: number;
    },
    text: string,
  ): TextQuotePayload | undefined => {
    const parsed = parseFileResourceAddress(address);
    if (parsed === undefined) return undefined;
    const sessionId = parsed.sessionId ?? resolveSidebarSessionId(previewEl, options.host);
    const cwd = resolveSessionCwd(options.host, sessionId);
    const absolutePath = resolveAbsoluteQuotePath(parsed.path, cwd);
    if (absolutePath.trim() === '' || text.length === 0) return undefined;
    return {
      path: absolutePath,
      startLine: range.startLine,
      startCol: range.startCol,
      endLine: range.endLine,
      endCol: range.endCol,
      text,
    };
  };

  const syncFromCodeSelection = (codeSel: ActiveCodeSelection | null): void => {
    if (pointerDown) return;
    if (codeSel === null || !codeSel.shellEl.isConnected) {
      if (activeTarget?.kind === 'code') hidePopover();
      return;
    }
    if (isFileDirtyForQuote(codeSel.address, codeSel.shellEl)) {
      hidePopover();
      return;
    }
    if (codeSel.selection.text.length === 0) {
      if (activeTarget?.kind === 'code') hidePopover();
      return;
    }
    const previewEl = codeSel.shellEl.closest('[data-textpreview-url]') ?? codeSel.shellEl;
    const payload = buildPayloadForAddress(
      codeSel.address,
      previewEl,
      codeSel.selection,
      codeSel.selection.text,
    );
    if (payload === undefined) {
      hidePopover();
      return;
    }
    showTarget({
      kind: 'code',
      address: codeSel.address,
      containerEl: codeSel.shellEl,
      payload,
      getAnchorRect: codeSel.getAnchorRect,
      clearSelection: codeSel.clearSelection,
    });
  };

  const loadMarkdownSource = async (address: string): Promise<string | undefined> => {
    const draft = sidebarDraftStore.getDraft(address);
    if (draft?.loaded === true) {
      return draft.diskText;
    }
    const cached = markdownSourceCache.get(address);
    if (cached !== undefined) return cached;
    const existing = markdownInFlight.get(address);
    if (existing !== undefined) return existing;
    const parsed = parseFileResourceAddress(address);
    if (parsed === undefined) return undefined;
    const task = readDiskFile(parsed.sessionId, parsed.path)
      .then((res) => {
        markdownInFlight.delete(address);
        if (res.ok && res.text !== undefined) {
          markdownSourceCache.set(address, res.text);
          return res.text;
        }
        return undefined;
      })
      .catch(() => {
        markdownInFlight.delete(address);
        return undefined;
      });
    markdownInFlight.set(address, task);
    return task;
  };

  const syncFromMarkdownSelection = (): void => {
    if (pointerDown || disposed) return;
    const sel = window.getSelection();
    if (sel === null || sel.isCollapsed || sel.rangeCount === 0) {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }
    const range = sel.getRangeAt(0);
    const startEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const endEl =
      range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
    const startMd = startEl?.closest<HTMLElement>('[data-document-markdown]');
    const endMd = endEl?.closest<HTMLElement>('[data-document-markdown]');
    if (startMd === null || startMd === undefined || startMd !== endMd) {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }
    // 未保存临时草稿的 Markdown 预览始终禁止弹出
    if (startMd.closest('[data-dsh-sft-draft-preview-body="true"]') !== null) {
      hidePopover();
      return;
    }
    if (
      isInsideInteractiveControl(range.startContainer) ||
      isInsideInteractiveControl(range.endContainer)
    ) {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }
    const previewEl = startMd.closest<HTMLElement>('[data-textpreview-url]');
    const address = previewEl?.getAttribute('data-textpreview-url') ?? '';
    if (previewEl === null || address === '') {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }
    if (isFileDirtyForQuote(address, previewEl)) {
      hidePopover();
      return;
    }
    const selectedText = sel.toString();
    if (selectedText.trim() === '') {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }

    const capturedRange = range.cloneRange();
    const context = extractMarkdownSelectionContext(startMd, capturedRange);
    const token = ++mdRequestToken;

    const applyWithSource = (sourceText: string | undefined): void => {
      if (disposed || token !== mdRequestToken || pointerDown) return;
      if (sourceText === undefined) {
        if (activeTarget?.kind === 'markdown') hidePopover();
        return;
      }
      if (!startMd.isConnected || isFileDirtyForQuote(address, previewEl)) {
        hidePopover();
        return;
      }
      const mapped = resolveMarkdownSourceRange(sourceText, selectedText, context);
      if (mapped === undefined) {
        if (activeTarget?.kind === 'markdown') hidePopover();
        return;
      }
      const payload = buildPayloadForAddress(address, previewEl, mapped, mapped.text);
      if (payload === undefined) {
        hidePopover();
        return;
      }
      showTarget({
        kind: 'markdown',
        address,
        containerEl: startMd,
        payload,
        getAnchorRect: () =>
          firstVisibleRangeRect(capturedRange, visibleBoundsForContainer(startMd)),
        clearSelection: () => {
          window.getSelection()?.removeAllRanges();
        },
      });
    };

    const draft = sidebarDraftStore.getDraft(address);
    if (draft?.loaded === true) {
      applyWithSource(draft.diskText);
      return;
    }
    const cached = markdownSourceCache.get(address);
    if (cached !== undefined) {
      applyWithSource(cached);
      return;
    }
    void loadMarkdownSource(address).then(applyWithSource);
  };

  buttonEl.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  buttonEl.addEventListener('mousedown', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  buttonEl.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const target = activeTarget;
    if (target === null) return;
    if (isFileDirtyForQuote(target.address, target.containerEl)) {
      hidePopover();
      return;
    }
    const previewEl = target.containerEl.closest('[data-textpreview-url]') ?? target.containerEl;
    const parsed = parseFileResourceAddress(target.address);
    const sessionId = parsed?.sessionId ?? resolveSidebarSessionId(previewEl, options.host);
    if (sessionId === undefined) {
      notifyMentionFailure(
        options.host,
        undefined,
        options.translate('sidebarFileTools.quote.unavailable'),
      );
      return;
    }
    const res = insertTextQuote(options.host, sessionId, target.payload);
    if (res.ok) {
      target.clearSelection();
      hidePopover();
      return;
    }
    const msgKey: PracticalToolKey =
      res.reason === 'unavailable'
        ? 'sidebarFileTools.quote.unavailable'
        : 'sidebarFileTools.quote.failed';
    notifyMentionFailure(options.host, res.input, options.translate(msgKey));
  });

  const onCodeSelection: CodeSelectionListener = (sel) => {
    syncFromCodeSelection(sel);
  };
  codeSelectionListeners.add(onCodeSelection);

  const onPointerDown = (event: PointerEvent): void => {
    if (event.target instanceof Node && popoverEl.contains(event.target)) return;
    pointerDown = true;
    hidePopover();
  };

  const onPointerUp = (): void => {
    if (!pointerDown) return;
    pointerDown = false;
    setTimeout(() => {
      if (disposed || pointerDown) return;
      if (latestCodeSelection !== null && latestCodeSelection.shellEl.isConnected) {
        syncFromCodeSelection(latestCodeSelection);
        return;
      }
      syncFromMarkdownSelection();
    }, 0);
  };

  const onSelectionChange = (): void => {
    if (pointerDown || disposed) return;
    const sel = window.getSelection();
    if (sel === null || sel.isCollapsed) {
      if (activeTarget?.kind === 'markdown') hidePopover();
      return;
    }
    syncFromMarkdownSelection();
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      hidePopover();
      return;
    }
    if (pointerDown || disposed) return;
    if (latestCodeSelection !== null && latestCodeSelection.shellEl.isConnected) {
      syncFromCodeSelection(latestCodeSelection);
      return;
    }
    syncFromMarkdownSelection();
  };

  const onScrollOrResize = (): void => {
    if (activeTarget !== null) {
      positionPopover();
    }
  };

  const unsubscribeDraftStore = sidebarDraftStore.subscribe(() => {
    // 任意草稿更新时刷新 Markdown 缓存，若当前展示文件已变脏则立即隐藏浮窗
    if (
      activeTarget !== null &&
      isFileDirtyForQuote(activeTarget.address, activeTarget.containerEl)
    ) {
      hidePopover();
    }
    for (const address of [...markdownSourceCache.keys()]) {
      const draft = sidebarDraftStore.getDraft(address);
      if (draft?.loaded === true) {
        markdownSourceCache.set(address, draft.diskText);
      }
    }
  });

  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUp, true);
  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('scroll', onScrollOrResize, true);
  window.addEventListener('resize', onScrollOrResize);

  return () => {
    disposed = true;
    codeSelectionListeners.delete(onCodeSelection);
    unsubscribeDraftStore();
    document.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('selectionchange', onSelectionChange);
    document.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('scroll', onScrollOrResize, true);
    window.removeEventListener('resize', onScrollOrResize);
    hidePopover();
    markdownSourceCache.clear();
    markdownInFlight.clear();
    document.getElementById(QUOTE_POPOVER_STYLE_ID)?.remove();
  };
}
