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
  const menus = host.get('contextMenus') as
    | { notify?: (text: string, success?: boolean) => void }
    | undefined;
  try {
    menus?.notify?.(message, false);
  } catch {
    // 提示服务不可用时静默忽略
  }
}
