/**
 * 右侧文件树悬停 @ 能力：解析行条目、生成宿主引用芯片并复用会话输入框写入。
 * 导出提及拼写、会话归属与插入辅助函数，供 DOM 控制器与单测使用。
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

/** 名称右侧 @ 按钮的 DOM 标记属性。 */
export const MENTION_BUTTON_ATTR = 'data-dsh-sft-mention';

/** 注入悬停按钮样式的 `<style>` 元素 id。 */
export const MENTION_STYLE_ID = 'dsh-sft-mention-style';

/** 名称右侧 @ 按钮类名。 */
export const MENTION_BUTTON_CLASS = 'dsh-sft-mention';

/** 名称右侧 @ 按钮样式：常驻布局宽度，仅在行悬停时显示。 */
export const MENTION_STYLE_CSS = [
  `.${MENTION_BUTTON_CLASS} {`,
  '  display: inline-flex;',
  '  flex: none;',
  '  align-items: center;',
  '  justify-content: center;',
  '  box-sizing: border-box;',
  '  min-width: 20px;',
  '  height: 20px;',
  '  margin: 0;',
  '  padding: 0 6px;',
  '  border: 0;',
  '  border-radius: 6px;',
  '  background: transparent;',
  '  box-shadow: none;',
  '  text-shadow: none;',
  '  color: var(--dsw-alias-label-tertiary);',
  '  font: var(--dsw-font-xxxs-strong-11);',
  '  line-height: 1;',
  '  white-space: nowrap;',
  '  cursor: pointer;',
  '  visibility: hidden;',
  '  opacity: 0;',
  '  pointer-events: none;',
  '  transition: opacity 120ms ease, color 120ms ease;',
  '}',
  `li[data-files-entry="file"] > div:hover .${MENTION_BUTTON_CLASS},`,
  `li[data-files-entry="directory"] > div:hover .${MENTION_BUTTON_CLASS} {`,
  '  visibility: visible;',
  '  opacity: 1;',
  '  pointer-events: auto;',
  '}',
  `.${MENTION_BUTTON_CLASS}:hover {`,
  '  background: transparent;',
  '  box-shadow: none;',
  '  text-shadow: none;',
  '  color: var(--dsw-alias-state-success-primary);',
  '}',
  `li[data-files-entry="file"] > div:hover .${MENTION_BUTTON_CLASS}:disabled,`,
  `li[data-files-entry="directory"] > div:hover .${MENTION_BUTTON_CLASS}:disabled {`,
  '  cursor: default;',
  '  opacity: 0.45;',
  '}',
  '@media (prefers-reduced-motion: reduce) {',
  `  .${MENTION_BUTTON_CLASS} { transition: none; }`,
  '}',
].join('\n');

/** 最小元素接口，便于单测注入轻量 DOM 桩。 */
export interface ElementLike {
  readonly tagName?: string;
  readonly children?: ArrayLike<ElementLike>;
  readonly firstElementChild?: ElementLike | null;
  readonly parentElement?: ElementLike | null;
  textContent?: string | null;
  disabled?: boolean;
  type?: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  hasAttribute(name: string): boolean;
  appendChild?(child: ElementLike): ElementLike;
  remove?(): void;
  closest?(selector: string): ElementLike | null;
  querySelectorAll?(selector: string): ArrayLike<ElementLike>;
}

/** 最小文档接口，便于单测注入轻量 DOM 桩。 */
export interface DocumentLike {
  readonly head?: { appendChild(node: unknown): unknown } | null;
  readonly body?: unknown;
  readonly documentElement?: unknown;
  getElementById(id: string): ElementLike | null;
  createElement(tag: string): ElementLike;
  querySelectorAll(selector: string): ArrayLike<ElementLike>;
  addEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
}

/** 最小 MutationRecord 视图，兼容真实 DOM 与单测轻量桩。 */
export interface MutationRecordLike {
  readonly type: string;
  readonly target: unknown;
  readonly addedNodes?: ArrayLike<unknown>;
  readonly removedNodes?: ArrayLike<unknown>;
  readonly attributeName?: string | null;
}

/** 最小 MutationObserver 接口。 */
export interface ObserverLike {
  observe(target: unknown, options: Record<string, unknown>): void;
  disconnect(): void;
}

/** 挂载悬停 @ 控制器的可选参数。 */
export interface InstallHoverMentionOptions {
  readonly host: HostServicesLike;
  readonly translate: (key: HoverMentionTextKey) => string;
  readonly document?: DocumentLike;
  readonly MutationObserver?: new (
    callback: (records?: readonly MutationRecordLike[]) => void,
  ) => ObserverLike;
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

/** 取得行容器，即条目的首个直接 div 子节点。 */
function findRowContainer(entry: ElementLike): ElementLike | null {
  const first = entry.firstElementChild ?? null;
  if (first !== null && (first.tagName ?? '').toUpperCase() === 'DIV') return first;
  const children = entry.children;
  if (children === undefined) return null;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child !== undefined && (child.tagName ?? '').toUpperCase() === 'DIV') return child;
  }
  return null;
}

/** 取得宿主行主操作元素，即行容器首个按钮或 span 子节点。 */
function findActionContainer(row: ElementLike): ElementLike | null {
  const first = row.firstElementChild ?? null;
  const tag = (first?.tagName ?? '').toUpperCase();
  return first !== null && (tag === 'BUTTON' || tag === 'SPAN') ? first : null;
}

/** 查找行容器内由本插件注入的 @ 按钮。 */
function findOwnButton(row: ElementLike): ElementLike | null {
  if (row.querySelectorAll !== undefined) {
    return row.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)[0] ?? null;
  }
  const children = row.children;
  if (children === undefined) return null;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child?.hasAttribute(MENTION_BUTTON_ATTR) === true) return child;
  }
  return null;
}

/** 仅在属性值变化时写入，减少 DOM 变更。 */
function setAttributeIfChanged(element: ElementLike, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/**
 * 安装右侧文件树悬停 @ 按钮。
 * 注入样式并监听文件树变化；仅在鼠标悬停行时通过 CSS 显示按钮。
 * @returns 移除样式、按钮、监听与观察器的清理函数。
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

  /** 单批次扫描共享的翻译文案与会话插入能力缓存，避免逐行重复查询宿主服务。 */
  interface BatchScanCache {
    readonly buttonText: string;
    readonly addToChatText: string;
    readonly unavailableText: string;
    readonly sessionCanInsert: Map<string, boolean>;
  }

  const createBatchCache = (): BatchScanCache => ({
    buttonText: translate('sidebarFileTools.mention.button'),
    addToChatText: translate('sidebarFileTools.mention.addToChat'),
    unavailableText: translate('sidebarFileTools.mention.unavailable'),
    sessionCanInsert: new Map(),
  });

  const isSessionMentionAvailable = (
    cache: BatchScanCache,
    sessionId: string,
    path: string,
    kind: MentionEntryKind,
  ): boolean => {
    if (buildMentionReference(path, kind) === undefined) return false;
    const cached = cache.sessionCanInsert.get(sessionId);
    if (cached !== undefined) return cached;
    const input = resolveSessionInput(host, sessionId);
    let allowed = false;
    if (input !== undefined) {
      try {
        allowed = input.canInsertReferences();
      } catch {
        allowed = false;
      }
    }
    cache.sessionCanInsert.set(sessionId, allowed);
    return allowed;
  };

  /** 按当前条目与宿主输入框状态刷新按钮文案、提示与禁用态。 */
  const refreshButton = (
    button: ElementLike,
    entry: ElementLike,
    kind: MentionEntryKind,
    path: string,
    batchCache?: BatchScanCache,
  ): void => {
    const sessionId = resolveSidebarSessionId(entry as unknown as Element, host);
    const available =
      sessionId !== undefined &&
      (batchCache !== undefined
        ? isSessionMentionAvailable(batchCache, sessionId, path, kind)
        : canInsertMention(host, sessionId, path, kind));
    const text = batchCache?.buttonText ?? translate('sidebarFileTools.mention.button');
    if ((button.textContent ?? '') !== text) button.textContent = text;
    const label = available
      ? (batchCache?.addToChatText ?? translate('sidebarFileTools.mention.addToChat'))
      : (batchCache?.unavailableText ?? translate('sidebarFileTools.mention.unavailable'));
    setAttributeIfChanged(button, 'title', label);
    setAttributeIfChanged(button, 'aria-label', label);
    if (button.disabled !== !available) button.disabled = !available;
  };

  /** 为单个文件树条目补齐并刷新按钮。 */
  const ensureButton = (entry: ElementLike, batchCache?: BatchScanCache): void => {
    const kind = parseEntryKind(entry.getAttribute('data-files-entry'));
    const path = entry.getAttribute('data-files-path') ?? '';
    if (kind === undefined || path === '') return;
    const row = findRowContainer(entry);
    if (row === null) return;
    let button = findOwnButton(row);
    if (button === null) {
      const created = doc.createElement('button');
      created.setAttribute('type', 'button');
      created.setAttribute('class', MENTION_BUTTON_CLASS);
      created.setAttribute(MENTION_BUTTON_ATTR, 'true');
      (findActionContainer(row) ?? row).appendChild?.(created);
      button = created;
    }
    refreshButton(button, entry, kind, path, batchCache);
  };

  /** 扫描指定子树内的全部文件树行并补齐按钮，同时清理失效按钮。 */
  const scan = (root: Pick<DocumentLike, 'querySelectorAll'> = doc): void => {
    if (disposed) return;
    const batchCache = createBatchCache();
    const entries = root.querySelectorAll('li[data-files-entry][data-files-path]');
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (entry !== undefined) ensureButton(entry, batchCache);
    }
    const buttons = root.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    for (let index = 0; index < buttons.length; index += 1) {
      const button = buttons[index];
      if (button === undefined) continue;
      const entry = button.closest?.('li[data-files-entry]') ?? null;
      if (
        entry === null ||
        parseEntryKind(entry.getAttribute('data-files-entry')) === undefined ||
        (entry.getAttribute('data-files-path') ?? '') === ''
      ) {
        button.remove?.();
      }
    }
  };

  /** 鼠标进入行时同步按钮可用态与文案。 */
  const onMouseOver = (event: unknown): void => {
    if (disposed || typeof event !== 'object' || event === null) return;
    const target = (event as { target?: unknown }).target;
    if (!isElementLike(target)) return;
    const entry = target.closest?.('li[data-files-entry][data-files-path]') ?? null;
    if (entry !== null) ensureButton(entry);
  };

  /** 点击 @ 按钮时复用宿主原生引用写入。 */
  const onClick = (event: unknown): void => {
    if (disposed || typeof event !== 'object' || event === null) return;
    const target = (event as { target?: unknown }).target;
    if (!isElementLike(target)) return;
    const button = target.closest?.(`[${MENTION_BUTTON_ATTR}]`) ?? null;
    if (button === null) return;
    const preventDefault = (event as { preventDefault?: () => void }).preventDefault;
    const stopPropagation = (event as { stopPropagation?: () => void }).stopPropagation;
    preventDefault?.call(event);
    stopPropagation?.call(event);
    if (button.disabled === true) return;

    const entry = button.closest?.('li[data-files-entry][data-files-path]') ?? null;
    if (entry === null) return;
    const kind = parseEntryKind(entry.getAttribute('data-files-entry'));
    const path = entry.getAttribute('data-files-path') ?? '';
    if (kind === undefined || path === '') return;
    const sessionId = resolveSidebarSessionId(entry as unknown as Element, host);
    if (sessionId === undefined) {
      notifyMentionFailure(host, undefined, translate('sidebarFileTools.mention.failed'));
      refreshButton(button, entry, kind, path);
      return;
    }
    const result = insertMention(host, sessionId, path, kind);
    if (result.ok) return;
    notifyMentionFailure(host, result.input, translate('sidebarFileTools.mention.failed'));
    refreshButton(button, entry, kind, path);
  };

  scan();
  doc.addEventListener('mouseover', onMouseOver);
  doc.addEventListener('click', onClick, true);

  const pendingEntries = new Set<ElementLike>();
  let batchScheduled = false;

  const flushPendingEntries = (): void => {
    batchScheduled = false;
    if (disposed || pendingEntries.size === 0) {
      pendingEntries.clear();
      return;
    }
    const batch = [...pendingEntries];
    pendingEntries.clear();
    const batchCache = createBatchCache();
    for (const entry of batch) {
      if (
        parseEntryKind(entry.getAttribute('data-files-entry')) !== undefined &&
        (entry.getAttribute('data-files-path') ?? '') !== ''
      ) {
        ensureButton(entry, batchCache);
      } else {
        const row = findRowContainer(entry);
        const stray = row !== null ? findOwnButton(row) : null;
        stray?.remove?.();
      }
    }
  };

  const enqueueEntry = (entry: ElementLike | null | undefined): void => {
    if (entry !== null && entry !== undefined) pendingEntries.add(entry);
  };

  const collectFromNode = (node: unknown): void => {
    if (!isElementLike(node)) return;
    if (node.hasAttribute(MENTION_BUTTON_ATTR)) return;
    if (
      (node.tagName ?? '').toUpperCase() === 'LI' &&
      node.hasAttribute('data-files-entry') &&
      node.hasAttribute('data-files-path')
    ) {
      enqueueEntry(node);
    } else {
      const parentEntry = node.closest?.('li[data-files-entry][data-files-path]') ?? null;
      if (parentEntry !== null) enqueueEntry(parentEntry);
    }
    const nested = node.querySelectorAll?.('li[data-files-entry][data-files-path]');
    if (nested !== undefined) {
      for (let i = 0; i < nested.length; i += 1) enqueueEntry(nested[i]);
    }
  };

  const handleMutations = (records?: readonly MutationRecordLike[]): void => {
    if (disposed) return;
    // 测试桩无参数调用时保留同步全量扫描行为
    if (records === undefined) {
      scan(doc);
      return;
    }
    let relevant = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        if (isElementLike(record.target) && !record.target.hasAttribute(MENTION_BUTTON_ATTR)) {
          const entry =
            (record.target.tagName ?? '').toUpperCase() === 'LI'
              ? record.target
              : (record.target.closest?.('li[data-files-entry]') ?? null);
          if (entry !== null) {
            enqueueEntry(entry);
            relevant = true;
          }
        }
        continue;
      }
      if (record.type !== 'childList') continue;
      const added = record.addedNodes;
      if (added !== undefined) {
        for (let i = 0; i < added.length; i += 1) {
          const node = added[i];
          if (isElementLike(node) && !node.hasAttribute(MENTION_BUTTON_ATTR)) {
            collectFromNode(node);
            relevant = true;
          }
        }
      }
      const removed = record.removedNodes;
      if (removed !== undefined) {
        for (let i = 0; i < removed.length; i += 1) {
          const node = removed[i];
          if (isElementLike(node) && !node.hasAttribute(MENTION_BUTTON_ATTR)) {
            if (isElementLike(record.target)) {
              const parentEntry =
                record.target.closest?.('li[data-files-entry][data-files-path]') ?? null;
              if (parentEntry !== null) {
                enqueueEntry(parentEntry);
                relevant = true;
              }
            }
          }
        }
      }
    }
    if (!relevant || pendingEntries.size === 0 || batchScheduled) return;
    batchScheduled = true;
    queueMicrotask(flushPendingEntries);
  };

  const ObserverCtor =
    options.MutationObserver ??
    (typeof MutationObserver !== 'undefined'
      ? (MutationObserver as unknown as new (
          callback: (records?: readonly MutationRecordLike[]) => void,
        ) => ObserverLike)
      : undefined);
  const observer =
    ObserverCtor === undefined
      ? undefined
      : new ObserverCtor((records) => {
          handleMutations(records);
        });
  if (observer !== undefined) {
    observer.observe(doc.body ?? doc.documentElement ?? doc, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-files-entry', 'data-files-path'],
    });
  }

  return () => {
    if (disposed) return;
    disposed = true;
    pendingEntries.clear();
    observer?.disconnect();
    doc.removeEventListener('mouseover', onMouseOver);
    doc.removeEventListener('click', onClick, true);
    const buttons = doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    for (let index = 0; index < buttons.length; index += 1) {
      buttons[index]?.remove?.();
    }
    style?.remove?.();
    const existingStyle = doc.getElementById(MENTION_STYLE_ID);
    if (existingStyle !== null && existingStyle !== style) existingStyle.remove?.();
  };
}
