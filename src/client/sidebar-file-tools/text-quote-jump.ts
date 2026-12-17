/**
 * 文本引用点击跳转协调器：构造与宿主一致的 `dsh-resource://file/...` 地址、
 * 维护待消费的行列选中意图、调用 `sidebarRight.openResource` 打开目标文件并自动切至代码模式。
 */
import { parseFileResourceAddress } from './draft-store.ts';
import type { HostServicesLike } from './hover-mention.ts';
import type { SidebarRightLike } from './tab-title-and-close.tsx';
import { formatQuotePath, isAbsolutePath, type LineColRange } from './text-quote-format.ts';

/** 宿主文件资源地址前缀。 */
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/';

/** 待处理跳转请求超时时间（毫秒），防止文件打开失败时残留过期跳转。 */
const PENDING_JUMP_TTL_MS = 10_000;

/** 切换至代码模式时的最大轮询次数（应对新开 Tab 异步挂载）。 */
const CODE_MODE_SWITCH_MAX_ATTEMPTS = 30;

/** 切换至代码模式的轮询间隔（毫秒）。 */
const CODE_MODE_SWITCH_INTERVAL_MS = 50;

/** 强制退出未保存临时草稿预览态的自定义事件名。 */
export const EXIT_DRAFT_PREVIEW_EVENT = 'dsh-sft:exit-draft-preview';

/** 待消费的文件文本跳转请求。 */
export interface PendingTextQuoteJump extends LineColRange {
  readonly id: number;
  readonly address: string;
  readonly path: string;
  readonly createdAt: number;
}

/** 宿主会话列表读取最小接口，用于提取工作区根目录 `cwd`。 */
interface SessionsListLike {
  readonly list?: {
    getSnapshot?: () => {
      readonly byId?: Record<string, { readonly cwd?: string } | undefined>;
    };
  };
}

/** 对路径单段做 URI 编码并保留 Windows 盘符冒号，与宿主 `file-address.ts` 保持一致。 */
function encodeAddressSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/%3A/gi, ':');
}

/** 按 `/` 分段编码路径。 */
function encodeAddressPath(filePath: string): string {
  return filePath.split('/').map(encodeAddressSegment).join('/');
}

/** 构造与宿主 `fileAddressFor` 完全一致的 `dsh-resource://file/...` 资源地址。 */
export function buildFileResourceAddress(
  sessionId: string | undefined,
  cwd: string | undefined,
  filePath: string,
): string {
  const normalized = filePath.replace(/\\/g, '/');
  if (sessionId !== undefined && sessionId.trim() !== '') {
    if (!isAbsolutePath(normalized)) {
      const relative = normalized.replace(/^(?:\.\/)+/, '');
      return `${FILE_ADDRESS_PREFIX}session/${encodeAddressSegment(sessionId)}/${encodeAddressPath(relative)}`;
    }
    const root = cwd === undefined ? '' : cwd.replace(/\\/g, '/').replace(/\/+$/, '');
    if (root !== '') {
      const windowsRoot = /^[A-Za-z]:\//.test(root) || /^[A-Za-z]:$/.test(root);
      const cmpPath = windowsRoot ? normalized.toLowerCase() : normalized;
      const cmpRoot = windowsRoot ? root.toLowerCase() : root;
      if (cmpPath === cmpRoot) {
        return `${FILE_ADDRESS_PREFIX}session/${encodeAddressSegment(sessionId)}/`;
      }
      if (cmpPath.startsWith(`${cmpRoot}/`)) {
        return `${FILE_ADDRESS_PREFIX}session/${encodeAddressSegment(sessionId)}/${encodeAddressPath(normalized.slice(root.length + 1))}`;
      }
    }
    return `${FILE_ADDRESS_PREFIX}session/${encodeAddressSegment(sessionId)}/${encodeAddressPath(normalized)}`;
  }
  const unc = normalized.startsWith('//');
  const absolute = normalized.replace(/^\/+/, '');
  return `${FILE_ADDRESS_PREFIX}absolute/${unc ? '/' : ''}${encodeAddressPath(absolute)}`;
}

/** 从宿主 `sessions.list` 读取指定会话的工作区根目录 `cwd`。 */
export function resolveSessionCwd(
  host: HostServicesLike,
  sessionId: string | undefined,
): string | undefined {
  if (sessionId === undefined || sessionId.trim() === '') return undefined;
  try {
    const sessions = host.get('sessions') as SessionsListLike | undefined;
    const cwd = sessions?.list?.getSnapshot?.()?.byId?.[sessionId]?.cwd;
    return typeof cwd === 'string' && cwd.trim() !== '' ? cwd : undefined;
  } catch {
    return undefined;
  }
}

/** 管理待执行的文本引用跳转与行列选中意图的轻量模块级存储。 */
export class TextQuoteJumpStore {
  private nextId = 1;
  private pending: PendingTextQuoteJump | undefined;
  private revision = 0;
  private readonly listeners = new Set<() => void>();

  /** 订阅待处理跳转变更。 */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 读取当前版本号，供 `useSyncExternalStore` 使用。 */
  getRevision = (): number => this.revision;

  /** 记录新的跳转目标并广播通知。 */
  requestJump(target: {
    readonly address: string;
    readonly path: string;
    readonly startLine: number;
    readonly startCol: number;
    readonly endLine: number;
    readonly endCol: number;
  }): PendingTextQuoteJump {
    const entry: PendingTextQuoteJump = {
      id: this.nextId++,
      address: target.address,
      path: target.path,
      startLine: target.startLine,
      startCol: target.startCol,
      endLine: target.endLine,
      endCol: target.endCol,
      createdAt: Date.now(),
    };
    this.pending = entry;
    this.emit();
    return entry;
  }

  /** 查看匹配指定文件资源地址的有效待处理跳转（过期项自动忽略）。 */
  peekForAddress(address: string): PendingTextQuoteJump | undefined {
    const cur = this.pending;
    if (cur === undefined) return undefined;
    if (Date.now() - cur.createdAt > PENDING_JUMP_TTL_MS) {
      this.pending = undefined;
      return undefined;
    }
    return cur.address === address ? cur : undefined;
  }

  /** 按请求 id 消费并清除已执行的跳转。 */
  consume(id: number): void {
    if (this.pending?.id !== id) return;
    this.pending = undefined;
    this.emit();
  }

  /** 清空当前待处理跳转（用于插件卸载或单测清理）。 */
  clear(): void {
    if (this.pending === undefined) return;
    this.pending = undefined;
    this.emit();
  }

  private emit(): void {
    this.revision += 1;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

/** 插件全局共享的文本引用跳转协调存储。 */
export const textQuoteJumpStore = new TextQuoteJumpStore();

/** 在 DOM 中按 `data-textpreview-url` 查找当前挂载的预览容器。 */
function findPreviewElementByAddress(address: string): Element | undefined {
  if (typeof document === 'undefined') return undefined;
  const previews = document.querySelectorAll('[data-textpreview-url]');
  for (const el of previews) {
    if (el.getAttribute('data-textpreview-url') === address) return el;
  }
  return undefined;
}

/** 驱动指定文件地址的预览视图切换至代码/源码编辑态。 */
export function ensureCodeModeForAddress(address: string, jumpId: number): void {
  if (typeof document === 'undefined') return;
  let attempts = 0;

  const trySwitch = (): void => {
    // 跳转已被消费或被更新的跳转取代时立即停止轮询
    const active = textQuoteJumpStore.peekForAddress(address);
    if (active === undefined || active.id !== jumpId) return;

    const preview = findPreviewElementByAddress(address);
    if (preview !== undefined) {
      const editorEl = preview.querySelector('[data-dsh-sft-editor="true"]');
      if (editorEl !== null) {
        // 已挂载可编辑源码视图；若正处于未保存草稿预览态则派发事件退回代码态
        if (editorEl.getAttribute('data-dsh-sft-draft-preview') === 'true') {
          editorEl.dispatchEvent(new CustomEvent(EXIT_DRAFT_PREVIEW_EVENT, { bubbles: true }));
        }
        return;
      }
      // 当前处于宿主富渲染预览态（如 MarkdownBody），点击顶栏渲染按钮触发本插件的无下拉一键直切源码模式
      const trigger = preview.querySelector<HTMLElement>('[data-document-viewer-menu]');
      if (trigger !== null) {
        trigger.click();
        return;
      }
    }

    attempts += 1;
    if (attempts < CODE_MODE_SWITCH_MAX_ATTEMPTS) {
      setTimeout(trySwitch, CODE_MODE_SWITCH_INTERVAL_MS);
    }
  };

  setTimeout(trySwitch, 0);
}

/** 规范化路径用于跨 Tab 同一文件判定（Windows 盘符路径忽略大小写）。 */
function canonicalPathKey(filePath: string, cwd: string | undefined): string {
  const rel = formatQuotePath(filePath, cwd);
  const windowsLike =
    /^[A-Za-z]:\//.test(rel) || (cwd !== undefined && /^[A-Za-z]:[/\\]/.test(cwd));
  return windowsLike ? rel.toLowerCase() : rel;
}

/** 若当前会话右侧栏已打开同一文件，复用该 Tab 的原始资源地址避免重复新开 Tab。 */
function findExistingTabAddress(
  sidebarRight: SidebarRightLike,
  sessionId: string | undefined,
  cwd: string | undefined,
  targetPath: string,
): string | undefined {
  if (sessionId === undefined || typeof sidebarRight.tabsIn !== 'function') return undefined;
  const wantKey = canonicalPathKey(targetPath, cwd);
  try {
    const tabs = sidebarRight.tabsIn(sessionId);
    for (const tab of tabs) {
      const parsed = parseFileResourceAddress(tab.contentId);
      if (parsed === undefined) continue;
      if (canonicalPathKey(parsed.path, cwd) === wantKey) {
        return tab.contentId;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** 通过宿主 `sidebarRight.openResource` 打开目标文件并安排切至代码模式与范围选中。 */
export function jumpToTextQuote(
  host: HostServicesLike,
  sessionId: string | undefined,
  target: LineColRange & { readonly path: string },
): { readonly ok: true; readonly address: string } | { readonly ok: false } {
  const sidebarRight = host.get('sidebarRight') as SidebarRightLike | undefined;
  if (sidebarRight?.openResource === undefined) return { ok: false };
  const cwd = resolveSessionCwd(host, sessionId);
  const address =
    findExistingTabAddress(sidebarRight, sessionId, cwd, target.path) ??
    buildFileResourceAddress(sessionId, cwd, target.path);
  const pending = textQuoteJumpStore.requestJump({
    address,
    path: target.path,
    startLine: target.startLine,
    startCol: target.startCol,
    endLine: target.endLine,
    endCol: target.endCol,
  });
  try {
    sidebarRight.openResource(address, { revealIfOpened: true });
  } catch {
    textQuoteJumpStore.consume(pending.id);
    return { ok: false };
  }
  ensureCodeModeForAddress(address, pending.id);
  return { ok: true, address };
}
