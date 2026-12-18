/**
 * 右侧文件树悬停 @ 能力：解析行条目、生成宿主引用芯片并复用会话输入框写入。
 * 界面通过纯 CSS 伪元素挂在宿主行尾 `.accessory` 容器展示 `@`，0 额外 DOM 节点与 0 MutationObserver。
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

/** 宿主文件树局部 accessory 槽位标记属性值。 */
const HOST_ACCESSORY_SLOT = 'sidebar.files.tree:accessory';

/** 行内新建/重命名宿主容器属性名，避免在重命名行展示 `@`。 */
const INLINE_HOST_ATTR = 'data-dsh-sft-inline-host';

/** 文件与目录行悬停时指向尾部空 `.accessory` 容器的选择器列表。 */
const HOVER_EMPTY_ACCESSORY_SELECTORS = [
  `li[data-files-entry="file"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > div:last-child:empty`,
  `li[data-files-entry="directory"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > div:last-child:empty`,
  `li[data-files-entry="file"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > div:last-child:has(> [data-slot-factory-children="${HOST_ACCESSORY_SLOT}"]:only-child:empty)`,
  `li[data-files-entry="directory"][data-files-path] > div:not([${INLINE_HOST_ATTR}]):hover > div:last-child:has(> [data-slot-factory-children="${HOST_ACCESSORY_SLOT}"]:only-child:empty)`,
];

/** 纯 CSS 伪元素 `@` 样式：仅在文件或目录行悬停时覆写空 `.accessory` 并绘制 `::after`。 */
export const MENTION_STYLE_CSS = [
  `${HOVER_EMPTY_ACCESSORY_SELECTORS.join(',\n')} {`,
  '  display: flex;',
  '  align-items: center;',
  '  padding-right: 6px;',
  '  cursor: pointer;',
  '}',
  `${HOVER_EMPTY_ACCESSORY_SELECTORS.map((selector) => `${selector}::after`).join(',\n')} {`,
  '  content: "@";',
  '  display: inline-flex;',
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
  `${HOVER_EMPTY_ACCESSORY_SELECTORS.map((selector) => `${selector}:hover::after`).join(',\n')} {`,
  '  color: var(--dsw-alias-state-success-primary);',
  '}',
  '@media (prefers-reduced-motion: reduce) {',
  `  ${HOVER_EMPTY_ACCESSORY_SELECTORS.map((selector) => `${selector}::after`).join(',\n  ')} {`,
  '    transition: none;',
  '  }',
  '}',
].join('\n');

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
  hasAttribute(name: string): boolean;
  remove?(): void;
  closest?(selector: string): ElementLike | null;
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
    typeof (value as ElementLike).getAttribute === 'function' &&
    typeof (value as ElementLike).closest === 'function'
  );
}

/** 取得容器的最后一个元素子节点。 */
function lastChildOf(element: ElementLike): ElementLike | null {
  if (element.lastElementChild !== undefined) return element.lastElementChild;
  const children = element.children;
  if (children === undefined || children.length === 0) return null;
  return children[children.length - 1] ?? null;
}

/** 判断 `.accessory` 容器是否为空（或仅含空局部 slot 包装器）。 */
function isEmptyAccessory(accessory: ElementLike): boolean {
  const children = accessory.children;
  if (children === undefined || children.length === 0) {
    return (accessory.textContent ?? '').trim() === '';
  }
  if (children.length !== 1) return false;
  const only = children[0];
  if (only === undefined) return false;
  if (only.getAttribute('data-slot-factory-children') !== HOST_ACCESSORY_SLOT) return false;
  const nestedCount = only.children?.length ?? 0;
  return nestedCount === 0 && (only.textContent ?? '').trim() === '';
}

/**
 * 判断点击目标是否落在受支持文件树条目的行尾空 `.accessory` 容器上。
 * 命中时返回对应的条目元素、类型与路径；否则返回 undefined。
 */
export function resolveMentionAccessoryHit(target: unknown):
  | {
      readonly entry: ElementLike;
      readonly kind: MentionEntryKind;
      readonly path: string;
    }
  | undefined {
  if (!isElementLike(target)) return undefined;
  const entry = target.closest?.('li[data-files-entry][data-files-path]') ?? null;
  if (entry === null) return undefined;
  const kind = parseEntryKind(entry.getAttribute('data-files-entry'));
  const path = entry.getAttribute('data-files-path') ?? '';
  if (kind === undefined || path === '') return undefined;

  let candidate: ElementLike | null = target;
  while (candidate !== null && candidate !== entry) {
    const parent: ElementLike | null = candidate.parentElement ?? null;
    if (parent !== null && parent.parentElement === entry) {
      if (
        (parent.tagName ?? '').toUpperCase() === 'DIV' &&
        !parent.hasAttribute(INLINE_HOST_ATTR) &&
        (candidate.tagName ?? '').toUpperCase() === 'DIV' &&
        lastChildOf(parent) === candidate &&
        isEmptyAccessory(candidate)
      ) {
        return { entry, kind, path };
      }
      return undefined;
    }
    candidate = parent;
  }
  return undefined;
}

/**
 * 安装右侧文件树悬停 `@` 伪元素与点击委托。
 * 不向文件树注入任何 DOM 节点，不注册 MutationObserver。
 * @returns 移除样式与点击监听的清理函数。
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

  /** 点击行尾 `.accessory` 伪元素区域时阻止冒泡并复用宿主引用写入。 */
  const onClick = (event: unknown): void => {
    if (disposed || typeof event !== 'object' || event === null) return;
    const hit = resolveMentionAccessoryHit((event as { target?: unknown }).target);
    if (hit === undefined) return;

    const preventDefault = (event as { preventDefault?: () => void }).preventDefault;
    const stopPropagation = (event as { stopPropagation?: () => void }).stopPropagation;
    preventDefault?.call(event);
    stopPropagation?.call(event);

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

  return () => {
    if (disposed) return;
    disposed = true;
    doc.removeEventListener('click', onClick, true);
    style?.remove?.();
    const existingStyle = doc.getElementById(MENTION_STYLE_ID);
    if (existingStyle !== null && existingStyle !== style) existingStyle.remove?.();
  };
}
