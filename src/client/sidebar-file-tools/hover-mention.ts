/**
 * 右侧文件树悬停 @ 能力：解析行条目、生成宿主引用芯片并复用会话输入框写入。
 * 界面通过纯 CSS 伪元素挂载在行主操作元素 `::after` 紧邻名称右侧展示 `@`，0 额外 DOM 节点与 0 MutationObserver。
 */

/** 支持悬停引用的文件树条目类型。 */
export type MentionEntryKind = 'file' | 'directory';

/** 宿主引用插入载荷，字段与宿主原生「添加到对话」一致。 */
export interface MentionReference {
  readonly source: 'reference';
  readonly ref: string;
  readonly label: string;
  readonly appearance: 'file' | 'folder';
  readonly clipboardText: string;
}

/** 会话输入框最小接口。 */
export interface SessionInputLike {
  canInsertReferences(): boolean;
  addReferences(references: readonly MentionReference[]): boolean;
  focus(): void;
  notify?(level: 'info' | 'error', text: string): void;
}

/** 会话服务最小接口。 */
export interface SessionsLike {
  binding?(sessionId: string): { readonly ctx: unknown } | undefined;
}

/** 会话输入解析服务最小接口。 */
export interface ConversationLike {
  readonly input?: {
    for(actx: unknown): SessionInputLike | null | undefined;
  };
}

/** 右侧栏服务最小接口。 */
export interface SidebarRightLike {
  readonly mounted?: { getSnapshot(): string | undefined };
}

/** 宿主服务读取入口。 */
export interface HostServicesLike {
  get(name: string): unknown;
}

/** 写入结果。 */
export type MentionInsertResult =
  | { readonly ok: true; readonly input: SessionInputLike }
  | {
      readonly ok: false;
      readonly reason: 'invalid-path' | 'unavailable' | 'rejected' | 'error';
      readonly input?: SessionInputLike;
    };

/** 判断是否含引号或控制字符，与宿主 `formatFileMention` 的可表示范围一致。 */
function hasUnsupportedChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) || value[index] === '"') return true;
  }
  return false;
}

/** 取得路径末段，兼容 `/` 与 `\` 分隔符。 */
export function baseNameOf(path: string): string {
  const trimmed = path.replace(/[/\\]+$/, '');
  const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return trimmed.slice(slash + 1);
}

/**
 * 生成与宿主 `formatFileMention` 一致的 `@` 提及文本。
 * 文件夹补结尾 `/`；含空白时使用闭合引号；含引号或控制字符时返回 undefined。
 */
export function formatPathMention(path: string, kind: MentionEntryKind): string | undefined {
  if (path === '') return undefined;
  const target = kind === 'directory' ? `${path.replace(/[/\\]+$/, '')}/` : path;
  if (hasUnsupportedChar(target)) return undefined;
  return /\s/u.test(target) ? `@"${target}"` : `@${target}`;
}

/** 构造宿主引用芯片载荷。 */
export function buildMentionReference(
  path: string,
  kind: MentionEntryKind,
): MentionReference | undefined {
  const mention = formatPathMention(path, kind);
  if (mention === undefined) return undefined;
  const name = baseNameOf(path);
  return {
    source: 'reference',
    ref: mention,
    label: kind === 'directory' ? `${name || path}/` : name || path,
    appearance: kind === 'directory' ? 'folder' : 'file',
    clipboardText: mention,
  };
}

/** 把 DOM 的 `data-files-entry` 收窄为受支持的条目类型。 */
export function parseEntryKind(value: string | null): MentionEntryKind | undefined {
  return value === 'file' || value === 'directory' ? value : undefined;
}

/** 从行节点读取所属右侧栏会话 id，缺失时回退当前挂载会话。 */
export function resolveSidebarSessionId(row: Element, host: HostServicesLike): string | undefined {
  const holder = row.closest('[data-sidebar-right-session]');
  const fromDom = holder?.getAttribute('data-sidebar-right-session')?.trim();
  if (fromDom !== undefined && fromDom !== '') return fromDom;
  const sidebarRight = host.get('sidebarRight') as SidebarRightLike | undefined;
  try {
    const mounted = sidebarRight?.mounted?.getSnapshot()?.trim();
    return mounted !== undefined && mounted !== '' ? mounted : undefined;
  } catch {
    return undefined;
  }
}

/** 按会话 id 解析宿主输入框，服务缺失或绑定失效时返回 undefined。 */
export function resolveSessionInput(
  host: HostServicesLike,
  sessionId: string,
): SessionInputLike | undefined {
  try {
    const sessions = host.get('sessions') as SessionsLike | undefined;
    const binding = sessions?.binding?.(sessionId);
    if (binding === undefined) return undefined;
    const conversation = host.get('conversation') as ConversationLike | undefined;
    const resolver = conversation?.input;
    if (resolver === undefined || typeof resolver.for !== 'function') return undefined;
    const input = resolver.for(binding.ctx);
    if (
      input === null ||
      input === undefined ||
      typeof input.canInsertReferences !== 'function' ||
      typeof input.addReferences !== 'function' ||
      typeof input.focus !== 'function'
    ) {
      return undefined;
    }
    return input;
  } catch {
    return undefined;
  }
}

/** 判断当前会话与条目路径是否可写入引用。 */
export function canInsertMention(
  host: HostServicesLike,
  sessionId: string,
  path: string,
  kind: MentionEntryKind,
): boolean {
  if (buildMentionReference(path, kind) === undefined) return false;
  const input = resolveSessionInput(host, sessionId);
  if (input === undefined) return false;
  try {
    return input.canInsertReferences();
  } catch {
    return false;
  }
}

/**
 * 复用宿主原生引用写入，把条目芯片插入当前光标位置并聚焦输入框。
 * 宿主拒绝或路径不可表示时不修改草稿。
 */
export function insertMention(
  host: HostServicesLike,
  sessionId: string,
  path: string,
  kind: MentionEntryKind,
): MentionInsertResult {
  const reference = buildMentionReference(path, kind);
  if (reference === undefined) return { ok: false, reason: 'invalid-path' };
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

/** 通过输入框或宿主菜单服务展示本地化失败提示。 */
export function notifyMentionFailure(
  host: HostServicesLike,
  input: SessionInputLike | undefined,
  message: string,
): void {
  if (input?.notify !== undefined) {
    try {
      input.notify('error', message);
      return;
    } catch {
      // 输入框提示不可用时继续尝试宿主菜单提示
    }
  }
  try {
    const menus = host.get('contextMenus') as
      | { notify?: (text: string, success?: boolean) => void }
      | undefined;
    menus?.notify?.(message, false);
  } catch {
    // 提示服务不可用时静默忽略
  }
}

/** 悬停 @ 控制器使用的本地化文案键。 */
export type HoverMentionTextKey =
  | 'sidebarFileTools.mention.button'
  | 'sidebarFileTools.mention.addToChat'
  | 'sidebarFileTools.mention.unavailable'
  | 'sidebarFileTools.mention.failed';

/** 注入悬停 `@` 伪元素样式的 `<style>` 元素 id。 */
export const MENTION_STYLE_ID = 'dsh-sft-mention-style';

/** 标记当前指针正悬停在 `@` 热区内的主操作元素属性名。 */
export const MENTION_HOVER_ATTR = 'data-dsh-sft-mention-hover';

/** 行内新建/重命名宿主容器属性名，避免在重命名行展示 `@`。 */
const INLINE_HOST_ATTR = 'data-dsh-sft-inline-host';

/** 宿主文件树 `.action` 默认间距与 `@` 伪元素默认尺寸（px）。 */
const DEFAULT_ACTION_GAP = 6;
const DEFAULT_AT_SIZE = 20;
const HIT_PADDING_PX = 2;

/** 文件与目录行悬停时指向主操作元素（可打开 button / 不可打开 span）的选择器列表。 */
const HOVER_ACTION_SELECTORS = [
  `li[data-files-entry="file"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > button:first-child`,
  `li[data-files-entry="file"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > span:first-child`,
  `li[data-files-entry="directory"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > button:first-child`,
  `li[data-files-entry="directory"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > span:first-child`,
];

/** 纯 CSS 伪元素 `@` 样式：仅在文件或目录行悬停时于名称右侧绘制 `::after`，指针悬停热区自身时呈绿色。 */
export const MENTION_STYLE_CSS = [
  `${HOVER_ACTION_SELECTORS.map((selector) => `${selector}::after`).join(',\n')} {`,
  '  content: "@";',
  '  display: inline-flex;',
  '  flex: 0 0 auto;',
  '  align-items: center;',
  '  justify-content: center;',
  '  box-sizing: border-box;',
  '  min-width: 20px;',
  '  height: 20px;',
  '  padding: 0 5px;',
  '  border-radius: 6px;',
  '  background: transparent;',
  '  color: var(--dsw-alias-label-tertiary);',
  '  font: var(--dsw-font-xxxs-strong-11);',
  '  line-height: 1;',
  '  white-space: nowrap;',
  '  transition: color 120ms ease;',
  '}',
  `${HOVER_ACTION_SELECTORS.map((selector) => `${selector}[${MENTION_HOVER_ATTR}="true"]`).join(',\n')} {`,
  '  cursor: pointer;',
  '}',
  `${HOVER_ACTION_SELECTORS.map((selector) => `${selector}[${MENTION_HOVER_ATTR}="true"]::after`).join(',\n')} {`,
  '  color: var(--dsw-alias-state-success-primary);',
  '}',
  '@media (prefers-reduced-motion: reduce) {',
  `  ${HOVER_ACTION_SELECTORS.map((selector) => `${selector}::after`).join(',\n  ')} {`,
  '    transition: none;',
  '  }',
  '}',
].join('\n');

/** 最小元素矩形框视图。 */
export interface RectLike {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** 最小元素接口，便于单测注入轻量 DOM 桩。 */
export interface ElementLike {
  readonly tagName?: string;
  readonly children?: ArrayLike<ElementLike>;
  readonly firstElementChild?: ElementLike | null;
  readonly lastElementChild?: ElementLike | null;
  readonly parentElement?: ElementLike | null;
  textContent?: string | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute?(name: string): void;
  hasAttribute(name: string): boolean;
  remove?(): void;
  closest?(selector: string): ElementLike | null;
  getBoundingClientRect?(): RectLike;
}

/** 最小文档接口，便于单测注入轻量 DOM 桩。 */
export interface DocumentLike {
  readonly head?: { appendChild(node: unknown): unknown } | null;
  getElementById(id: string): ElementLike | null;
  createElement(tag: string): ElementLike;
  addEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
}

/** 挂载悬停 @ 控制器的可选参数。 */
export interface InstallHoverMentionOptions {
  readonly host: HostServicesLike;
  readonly translate: (key: HoverMentionTextKey) => string;
  readonly document?: DocumentLike;
}

/** 判断对象是否具备元素查询能力。 */
function isElementLike(value: unknown): value is ElementLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ElementLike).getAttribute === 'function'
  );
}

/** 取得容器的首个元素子节点。 */
function firstChildOf(element: ElementLike): ElementLike | null {
  if (element.firstElementChild !== undefined) return element.firstElementChild;
  const children = element.children;
  if (children === undefined || children.length === 0) return null;
  return children[0] ?? null;
}

/** 取得容器的最后一个元素子节点。 */
function lastChildOf(element: ElementLike): ElementLike | null {
  if (element.lastElementChild !== undefined) return element.lastElementChild;
  const children = element.children;
  if (children === undefined || children.length === 0) return null;
  return children[children.length - 1] ?? null;
}

/** 解析 CSS 正像素数值。 */
function parsePositivePx(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

/**
 * 校验目标是否为受支持文件树条目的行主操作元素（`button` 或 `span`）。
 * 排除 `other` 条目与行内新建/重命名输入行。
 */
export function resolveMentionActionElement(target: unknown):
  | {
      readonly entry: ElementLike;
      readonly action: ElementLike;
      readonly kind: MentionEntryKind;
      readonly path: string;
    }
  | undefined {
  if (!isElementLike(target)) return undefined;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag !== 'BUTTON' && tag !== 'SPAN') return undefined;

  const row = target.parentElement ?? null;
  if (
    row === null ||
    (row.tagName ?? '').toUpperCase() !== 'DIV' ||
    row.hasAttribute(INLINE_HOST_ATTR) ||
    firstChildOf(row) !== target
  ) {
    return undefined;
  }

  const entry = row.parentElement ?? null;
  if (entry === null || (entry.tagName ?? '').toUpperCase() !== 'LI') return undefined;
  const kind = parseEntryKind(entry.getAttribute('data-files-entry'));
  const path = entry.getAttribute('data-files-path') ?? '';
  if (kind === undefined || path === '') return undefined;

  return { entry, action: target, kind, path };
}

/** 计算主操作元素末尾 `@` 伪元素的交互热区矩形；缺少有效布局信息时返回 undefined。 */
export function resolveMentionHitBox(action: ElementLike):
  | {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    }
  | undefined {
  const actionRect = action.getBoundingClientRect?.();
  const labelEl = lastChildOf(action);
  const labelRect = labelEl?.getBoundingClientRect?.();
  if (actionRect === undefined || labelRect === undefined) return undefined;
  if (actionRect.width <= 0 || actionRect.height <= 0) return undefined;

  let gap = DEFAULT_ACTION_GAP;
  let atWidth = DEFAULT_AT_SIZE;
  let atHeight = DEFAULT_AT_SIZE;
  if (typeof getComputedStyle === 'function') {
    try {
      const actionStyle = getComputedStyle(action as unknown as Element);
      gap =
        parsePositivePx(actionStyle.columnGap) ??
        parsePositivePx(actionStyle.gap) ??
        DEFAULT_ACTION_GAP;
      const afterStyle = getComputedStyle(action as unknown as Element, '::after');
      atWidth = parsePositivePx(afterStyle.width) ?? DEFAULT_AT_SIZE;
      atHeight = parsePositivePx(afterStyle.height) ?? DEFAULT_AT_SIZE;
    } catch {
      // 非标准 DOM 桩走默认尺寸
    }
  }

  const rawLeft = labelRect.right + gap;
  const left = Math.max(labelRect.right + 1, rawLeft - HIT_PADDING_PX);
  const right = Math.min(actionRect.right, rawLeft + atWidth + HIT_PADDING_PX);
  if (left >= right) return undefined;

  const centerY = (actionRect.top + actionRect.bottom) / 2;
  const top = Math.max(actionRect.top, centerY - atHeight / 2 - HIT_PADDING_PX);
  const bottom = Math.min(actionRect.bottom, centerY + atHeight / 2 + HIT_PADDING_PX);
  if (top >= bottom) return undefined;

  return { left, right, top, bottom };
}

/**
 * 判断指定指针坐标是否命中文件树条目名称右侧的 `@` 伪元素热区。
 * 命中时返回条目元素、主操作元素、类型与路径；否则返回 undefined。
 */
export function resolveMentionActionHit(
  target: unknown,
  clientX: unknown,
  clientY: unknown,
):
  | {
      readonly entry: ElementLike;
      readonly action: ElementLike;
      readonly kind: MentionEntryKind;
      readonly path: string;
    }
  | undefined {
  if (typeof clientX !== 'number' || typeof clientY !== 'number') return undefined;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return undefined;
  const resolved = resolveMentionActionElement(target);
  if (resolved === undefined) return undefined;
  const box = resolveMentionHitBox(resolved.action);
  if (box === undefined) return undefined;
  if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) {
    return undefined;
  }
  return resolved;
}

/**
 * 安装右侧文件树悬停 `@` 伪元素、热区高亮与点击委托。
 * 不向文件树注入任何 DOM 节点，不注册 MutationObserver。
 * @returns 移除样式、悬停状态与事件监听的清理函数。
 */
export function installHoverMentionEnhancement(options: InstallHoverMentionOptions): () => void {
  const doc =
    options.document ??
    (typeof document !== 'undefined' ? (document as unknown as DocumentLike) : undefined);
  if (doc === undefined) return () => undefined;

  const { host, translate } = options;

  let style = doc.getElementById(MENTION_STYLE_ID);
  if (style === null) {
    style = doc.createElement('style');
    style.setAttribute('id', MENTION_STYLE_ID);
    doc.head?.appendChild(style);
  }
  style.textContent = MENTION_STYLE_CSS;

  let disposed = false;
  let activeHoverAction: ElementLike | null = null;

  const setHoverAction = (next: ElementLike | null): void => {
    if (activeHoverAction === next) return;
    activeHoverAction?.removeAttribute?.(MENTION_HOVER_ATTR);
    activeHoverAction = next;
    activeHoverAction?.setAttribute(MENTION_HOVER_ATTR, 'true');
  };

  /** 指针在文件树主操作元素上移动时同步 `@` 自身悬停绿色状态。 */
  const onPointerMove = (event: unknown): void => {
    if (disposed || typeof event !== 'object' || event === null) return;
    const ev = event as { target?: unknown; clientX?: unknown; clientY?: unknown };
    const hit = resolveMentionActionHit(ev.target, ev.clientX, ev.clientY);
    setHoverAction(hit?.action ?? null);
  };

  /** 指针离开当前主操作元素（或移入内部文字/图标子元素）时清除 `@` 绿色状态。 */
  const onPointerOut = (event: unknown): void => {
    if (disposed || activeHoverAction === null || typeof event !== 'object' || event === null) {
      return;
    }
    if ((event as { target?: unknown }).target === activeHoverAction) {
      setHoverAction(null);
    }
  };

  /** 点击名称右侧 `@` 伪元素热区时阻止冒泡并复用宿主引用写入。 */
  const onClick = (event: unknown): void => {
    if (disposed || typeof event !== 'object' || event === null) return;
    const ev = event as {
      target?: unknown;
      clientX?: unknown;
      clientY?: unknown;
      preventDefault?: () => void;
      stopPropagation?: () => void;
    };
    const hit = resolveMentionActionHit(ev.target, ev.clientX, ev.clientY);
    if (hit === undefined) return;

    ev.preventDefault?.();
    ev.stopPropagation?.();

    const sessionId = resolveSidebarSessionId(hit.entry as unknown as Element, host);
    if (sessionId === undefined) {
      notifyMentionFailure(host, undefined, translate('sidebarFileTools.mention.failed'));
      return;
    }
    const result = insertMention(host, sessionId, hit.path, hit.kind);
    if (result.ok) return;
    const message =
      result.reason === 'unavailable'
        ? translate('sidebarFileTools.mention.unavailable')
        : translate('sidebarFileTools.mention.failed');
    notifyMentionFailure(host, result.input, message);
  };

  doc.addEventListener('click', onClick, true);
  doc.addEventListener('pointermove', onPointerMove, true);
  doc.addEventListener('pointerout', onPointerOut, true);

  return () => {
    if (disposed) return;
    disposed = true;
    setHoverAction(null);
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('pointermove', onPointerMove, true);
    doc.removeEventListener('pointerout', onPointerOut, true);
    style?.remove?.();
    const existingStyle = doc.getElementById(MENTION_STYLE_ID);
    if (existingStyle !== null && existingStyle !== style) existingStyle.remove?.();
  };
}
