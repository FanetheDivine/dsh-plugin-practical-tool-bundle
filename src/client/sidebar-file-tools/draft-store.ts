/**
 * 模块级文档草稿与 Diff 状态存储：
 * 1. 脱离 React 组件生命周期持久化草稿，杜绝重挂丢稿与闪烁。
 * 2. 实时按当前内容与磁盘最新内容比对判定未保存状态（O(1) 短路）；内容无变化时保存静默 noop。
 * 3. 区分 `baseVersion` 与 `diskVersion`：编辑期间外部改写磁盘静默保稿、不弹顶栏提示也不切 Tab，
 *    仅在用户通过任意保存入口保存时由统一保存管线弹出「取消 / 覆盖 / 打开 Diff」冲突弹窗。
 */
import { SIDEBAR_FILE_TOOLS_FILE_PATH } from '../../rows.ts';

/** 相对页面基路径的文本文件读写接口地址。 */
const FILE_API = SIDEBAR_FILE_TOOLS_FILE_PATH.replace(/^\//, '');

/** 宿主文件资源地址前缀。 */
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/';

/** 宿主文本文件资源地址解析结果（工作区外绝对路径无 sessionId）。 */
export interface ParsedFileAddress {
  readonly sessionId?: string;
  readonly path: string;
}

/** 常规文档草稿记录（按资源地址索引）。 */
export interface DocumentDraft {
  readonly address: string;
  readonly sessionId: string | undefined;
  readonly path: string;
  readonly basename: string;
  readonly draftText: string;
  readonly diskText: string;
  /** 用户当前编辑基线版本，用于保存时精准发现外部变更冲突。 */
  readonly baseVersion: string | undefined;
  /** 最近一次从磁盘观测到的版本。 */
  readonly diskVersion: string | undefined;
  readonly readOnly: boolean;
  readonly loaded: boolean;
  readonly userEdited: boolean;
  readonly saving: boolean;
  readonly savedFlash: boolean;
  readonly errorCode: string | undefined;
}

/** 独立 Diff Tab 对应的状态记录（按 diffId 索引）。 */
export interface DiffRecord {
  readonly diffId: string;
  readonly address: string;
  readonly sessionId: string | undefined;
  readonly path: string;
  readonly basename: string;
  /** 左侧只读草稿快照。 */
  readonly draftText: string;
  /** 最新已知磁盘内容。 */
  readonly diskText: string;
  /** 右侧编辑基线版本。 */
  readonly baseVersion: string | undefined;
  /** 最新磁盘版本。 */
  readonly diskVersion: string | undefined;
  /** 右侧可编辑真实磁盘文件缓冲。 */
  readonly diffRightText: string;
  readonly readOnly: boolean;
  readonly saving: boolean;
  readonly savedFlash: boolean;
  readonly errorCode: string | undefined;
  readonly diffTabId: string | undefined;
  readonly diffTabContentId: string | undefined;
}

/** 单次磁盘读取结果。 */
export interface DiskReadResult {
  readonly ok: boolean;
  readonly text?: string | undefined;
  readonly version?: string | undefined;
  readonly readOnly?: boolean | undefined;
  readonly errorCode?: string | undefined;
}

/** 统一保存结果（供 Ctrl+S、保存图标、「保存并关闭」与 Diff 保存共用）。 */
export interface SaveDraftResult {
  readonly ok: boolean;
  readonly noop?: boolean | undefined;
  readonly conflict?: boolean | undefined;
  readonly errorCode?: string | undefined;
}

/** 将路径规范化为正斜杠并去除多余尾斜杠（保留 `/` 与 `C:/`）。 */
export function normalizePosixPath(targetPath: string): string {
  const posix = targetPath.replace(/\\/g, '/');
  if (posix === '/' || /^[A-Za-z]:\/$/.test(posix)) return posix;
  return posix.replace(/\/+$/, '');
}

/** 生成跨平台路径比对键（Windows 盘符路径大小写不敏感）。 */
export function pathCompareKey(targetPath: string): string {
  const norm = normalizePosixPath(targetPath);
  return /^[A-Za-z]:\//.test(norm) || norm.startsWith('//') ? norm.toLowerCase() : norm;
}

/** 判断绝对路径是否为 Windows 或 POSIX 绝对路径。 */
export function isAbsolutePosixPath(targetPath: string): boolean {
  return targetPath.startsWith('/') || /^[A-Za-z]:\//.test(targetPath);
}

/** 构造宿主 `dsh-resource://file/session/<sessionId>/<path>` 资源地址（与宿主 fileAddressFor 一致）。 */
export function buildSessionFileAddress(
  sessionId: string,
  cwd: string | undefined,
  targetPath: string,
): string {
  const normalized = normalizePosixPath(targetPath);
  let innerPath = normalized;
  if (cwd !== undefined && cwd.trim() !== '' && isAbsolutePosixPath(normalized)) {
    const rootNorm = normalizePosixPath(cwd);
    const rootKey = pathCompareKey(rootNorm);
    const targetKey = pathCompareKey(normalized);
    if (targetKey === rootKey) {
      innerPath = '';
    } else {
      const prefix = rootKey.endsWith('/') ? rootKey : `${rootKey}/`;
      if (targetKey.startsWith(prefix)) {
        innerPath = normalized.slice(
          rootNorm.endsWith('/') ? rootNorm.length : rootNorm.length + 1,
        );
      }
    }
  }
  const encodedPath = innerPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${FILE_ADDRESS_PREFIX}session/${encodeURIComponent(sessionId)}/${encodedPath}`;
}

/** 把资源地址解析为绝对正斜杠路径，用于重命名、移动与删除时的前缀匹配。 */
export function resolveAddressAbsolutePath(
  address: string,
  cwd: string | undefined,
): string | undefined {
  const parsed = parseFileResourceAddress(address);
  if (parsed === undefined) return undefined;
  const raw = normalizePosixPath(parsed.path);
  if (isAbsolutePosixPath(raw)) return raw;
  if (cwd === undefined || cwd.trim() === '') return raw;
  const root = normalizePosixPath(cwd);
  const cleanRel = raw.replace(/^(?:\.?\/)+/, '');
  return root.endsWith('/') ? `${root}${cleanRel}` : `${root}/${cleanRel}`;
}

/** 若 `candidatePath` 等于 `oldPrefix` 或位于其子树下，返回替换前缀后的新绝对路径。 */
export function remapPathPrefix(
  candidatePath: string,
  oldPrefix: string,
  newPrefix: string,
): string | undefined {
  const candNorm = normalizePosixPath(candidatePath);
  const oldNorm = normalizePosixPath(oldPrefix);
  const newNorm = normalizePosixPath(newPrefix);
  const candKey = pathCompareKey(candNorm);
  const oldKey = pathCompareKey(oldNorm);
  if (candKey === oldKey) return newNorm;
  const prefix = oldKey.endsWith('/') ? oldKey : `${oldKey}/`;
  if (candKey.startsWith(prefix)) {
    const suffix = candNorm.slice(oldNorm.endsWith('/') ? oldNorm.length : oldNorm.length + 1);
    return newNorm.endsWith('/') ? `${newNorm}${suffix}` : `${newNorm}/${suffix}`;
  }
  return undefined;
}

/** 解析宿主文件资源地址（支持 session 工作区路径与 absolute 绝对路径）。 */
export function parseFileResourceAddress(address: string): ParsedFileAddress | undefined {
  if (!address.startsWith(FILE_ADDRESS_PREFIX)) return undefined;
  try {
    const queryIdx = address.indexOf('?');
    const hashIdx = address.indexOf('#');
    const end = Math.min(
      queryIdx === -1 ? address.length : queryIdx,
      hashIdx === -1 ? address.length : hashIdx,
    );
    const [scope, ...rest] = address.slice(FILE_ADDRESS_PREFIX.length, end).split('/');
    if (scope === 'session') {
      const [id, ...segments] = rest;
      if (id === undefined || id === '' || segments.length === 0) return undefined;
      const sessionId = decodeURIComponent(id);
      const filePath = segments.map(decodeURIComponent).join('/');
      if (sessionId.trim() === '' || filePath.trim() === '') return undefined;
      return { sessionId, path: filePath };
    }
    if (scope === 'absolute') {
      const unc = rest[0] === '' && rest.length > 1;
      const segments = (unc ? rest.slice(1) : rest).map(decodeURIComponent);
      if (segments.length === 0 || segments[0] === '') return undefined;
      if (unc) return { path: `//${segments.join('/')}` };
      const first = segments[0] ?? '';
      return {
        path: /^[A-Za-z]:$/.test(first) ? segments.join('/') : `/${segments.join('/')}`,
      };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** 提取文件路径末段文件名。 */
export function basenameOfPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

/** O(1) 短路实时判断草稿内容是否与磁盘最新内容不同。 */
export function isTextDirty(draftText: string, diskText: string): boolean {
  if (draftText === diskText) return false;
  if (draftText.length !== diskText.length) return true;
  return draftText !== diskText;
}

/** 常规文档草稿是否处于未保存态。 */
export function isDraftDirty(entry: DocumentDraft | undefined): boolean {
  if (entry === undefined) return false;
  if (!entry.loaded && !entry.userEdited) return false;
  return isTextDirty(entry.draftText, entry.diskText);
}

/** Diff 视图右侧真实磁盘编辑区是否未保存。 */
export function isDiffDirty(record: DiffRecord | undefined): boolean {
  if (record === undefined) return false;
  return isTextDirty(record.diffRightText, record.diskText);
}

/** 拉取宿主文件 IO 路由读取全量磁盘内容与版本。 */
export async function readDiskFile(
  sessionId: string | undefined,
  filePath: string,
  signal?: AbortSignal,
): Promise<DiskReadResult> {
  const qs = new URLSearchParams({ path: filePath });
  if (sessionId !== undefined && sessionId !== '') qs.set('sessionId', sessionId);
  try {
    const res = await fetch(`${FILE_API}?${qs.toString()}`, {
      cache: 'no-store',
      signal: signal ?? null,
    });
    const data = (await res.json()) as {
      ok?: boolean;
      text?: string;
      version?: string;
      error?: string;
    };
    if (res.ok && data.ok === true && typeof data.text === 'string') {
      return {
        ok: true,
        text: data.text,
        version: data.version,
        readOnly: false,
      };
    }
    const readOnly =
      data.error === 'not-text' || data.error === 'too-large' || data.error === 'permission-denied';
    return { ok: false, readOnly, errorCode: data.error ?? 'unknown' };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, errorCode: 'aborted' };
    }
    return { ok: false, errorCode: 'unknown' };
  }
}

/** 调用宿主文件 IO 路由保存文本。 */
export async function writeDiskFile(
  sessionId: string | undefined,
  filePath: string,
  content: string,
  expectedVersion: string | undefined,
  force: boolean,
): Promise<{
  readonly ok: boolean;
  readonly version?: string | undefined;
  readonly conflict?: boolean | undefined;
  readonly errorCode?: string | undefined;
}> {
  try {
    const res = await fetch(FILE_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        path: filePath,
        content,
        expectedVersion: force ? undefined : expectedVersion,
        force,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      version?: string;
      error?: string;
    };
    if (res.status === 409 || data.error === 'conflict') {
      return { ok: false, conflict: true, errorCode: 'conflict' };
    }
    if (res.ok && data.ok === true) {
      return { ok: true, version: data.version };
    }
    return { ok: false, errorCode: data.error ?? 'unknown' };
  } catch {
    return { ok: false, errorCode: 'unknown' };
  }
}

type Listener = () => void;

const DEFAULT_DEBOUNCE_MS = 150;
const SAVED_FLASH_MS = 1800;

/**
 * 集中式文档草稿与 Diff 存储。
 */
export class SidebarDraftStore {
  private readonly drafts = new Map<string, DocumentDraft>();
  private readonly diffs = new Map<string, DiffRecord>();
  private readonly listeners = new Set<Listener>();
  private readonly checkTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly inFlightChecks = new Map<string, AbortController>();
  private readonly flashTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private diffSeq = 0;
  private revision = 0;

  /** `useSyncExternalStore` 订阅入口。 */
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 当前全局版本号。 */
  getRevision = (): number => this.revision;

  private emit(): void {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }

  /** 按地址获取常规文档草稿。 */
  getDraft(address: string): DocumentDraft | undefined {
    return this.drafts.get(address);
  }

  /** 按 diffId 获取 Diff 记录。 */
  getDiff(diffId: string): DiffRecord | undefined {
    return this.diffs.get(diffId);
  }

  /** 按原文件地址查找已存在的 Diff 记录。 */
  findDiffByAddress(address: string): DiffRecord | undefined {
    for (const rec of this.diffs.values()) {
      if (rec.address === address) return rec;
    }
    return undefined;
  }

  /** 通过 Tab 的 `tabId` 或 `contentId` 反查 Diff 记录。 */
  findDiffByTab(tabId: string, contentId?: string): DiffRecord | undefined {
    for (const rec of this.diffs.values()) {
      if (rec.diffTabId === tabId) return rec;
      if (contentId !== undefined && rec.diffTabContentId === contentId) return rec;
    }
    return undefined;
  }

  /** 判断某个常规文档地址当前是否处于未保存态。 */
  isAddressDirty(address: string): boolean {
    return isDraftDirty(this.drafts.get(address));
  }

  /** 是否存在任意未保存文档（用于 `beforeunload` 保护）。 */
  hasAnyDirty(): boolean {
    for (const entry of this.drafts.values()) {
      if (isDraftDirty(entry)) return true;
    }
    for (const rec of this.diffs.values()) {
      if (isDiffDirty(rec)) return true;
    }
    return false;
  }

  /** 确保地址在存储中存在初始记录；若已存在则原样复用，绝不覆盖未保存草稿。 */
  ensureDraft(address: string, initialHostText: string, readOnlyFallback = false): DocumentDraft {
    const existing = this.drafts.get(address);
    if (existing !== undefined) return existing;
    const parsed = parseFileResourceAddress(address);
    const entry: DocumentDraft = {
      address,
      sessionId: parsed?.sessionId,
      path: parsed?.path ?? address,
      basename: basenameOfPath(parsed?.path ?? address),
      draftText: initialHostText,
      diskText: initialHostText,
      baseVersion: undefined,
      diskVersion: undefined,
      readOnly: parsed === undefined ? true : readOnlyFallback,
      loaded: false,
      userEdited: false,
      saving: false,
      savedFlash: false,
      errorCode: undefined,
    };
    this.drafts.set(address, entry);
    this.emit();
    return entry;
  }

  /** 当原编辑 Tab 草稿内容变动时，实时同步同地址已打开 Diff Tab 的左侧草稿。 */
  private syncDiffDraftText(address: string, nextDraftText: string): void {
    for (const [id, rec] of this.diffs.entries()) {
      if (rec.address === address && rec.draftText !== nextDraftText) {
        this.diffs.set(id, { ...rec, draftText: nextDraftText });
      }
    }
  }

  /** 用户在常规编辑器键入内容，实时更新草稿、同步 Diff 左侧并按内容重算脏态。 */
  updateDraftText(address: string, nextText: string): void {
    const existing = this.drafts.get(address);
    if (existing === undefined || existing.draftText === nextText) return;
    this.drafts.set(address, {
      ...existing,
      draftText: nextText,
      userEdited: true,
      savedFlash: false,
      errorCode: undefined,
    });
    this.syncDiffDraftText(address, nextText);
    this.emit();
  }

  /** 清除常规文档草稿（用于确认不保存关闭 Tab 时）。 */
  discardDraft(address: string): void {
    this.cancelCheck(address);
    if (this.drafts.delete(address)) this.emit();
  }

  /** 防抖单飞核验磁盘文件，合并短时间内的多次写入事件，杜绝抖动与竞态。 */
  scheduleDiskCheck(address: string, delayMs = DEFAULT_DEBOUNCE_MS): void {
    const existing = this.drafts.get(address);
    if (existing === undefined || parseFileResourceAddress(address) === undefined) return;

    const prevTimer = this.checkTimers.get(address);
    if (prevTimer !== undefined) clearTimeout(prevTimer);

    if (delayMs <= 0) {
      this.checkTimers.delete(address);
      void this.verifyDiskNow(address);
      return;
    }

    const timer = setTimeout(() => {
      this.checkTimers.delete(address);
      void this.verifyDiskNow(address);
    }, delayMs);
    this.checkTimers.set(address, timer);
  }

  /** 取消挂起的磁盘核验与在途请求。 */
  cancelCheck(address: string): void {
    const timer = this.checkTimers.get(address);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.checkTimers.delete(address);
    }
    const inflight = this.inFlightChecks.get(address);
    if (inflight !== undefined) {
      inflight.abort();
      this.inFlightChecks.delete(address);
    }
  }

  /**
   * 立即执行一次单飞磁盘核验：
   * - 干净态：静默同步磁盘最新内容与基线版本。
   * - 脏态且磁盘与草稿不同：保留用户草稿与原 `baseVersion`，仅更新 `diskText`/`diskVersion` 静默待保存时弹窗处理。
   * - 脏态且磁盘恰好与草稿一致：自动消脏并对齐 `baseVersion`。
   */
  async verifyDiskNow(address: string): Promise<'unchanged' | 'synced' | 'conflict' | 'error'> {
    const entry = this.drafts.get(address);
    if (entry === undefined || parseFileResourceAddress(address) === undefined) return 'unchanged';

    const prev = this.inFlightChecks.get(address);
    if (prev !== undefined) prev.abort();
    const controller = new AbortController();
    this.inFlightChecks.set(address, controller);

    const res = await readDiskFile(entry.sessionId, entry.path, controller.signal);
    if (this.inFlightChecks.get(address) === controller) {
      this.inFlightChecks.delete(address);
    }
    if (!res.ok || res.text === undefined) {
      if (res.errorCode === 'aborted') return 'unchanged';
      const cur = this.drafts.get(address);
      if (cur !== undefined && !cur.loaded) {
        this.drafts.set(address, {
          ...cur,
          readOnly: res.readOnly === true ? true : cur.readOnly,
          errorCode: res.errorCode ?? 'unknown',
        });
        this.emit();
      }
      return 'error';
    }

    const cur = this.drafts.get(address);
    if (cur === undefined) return 'unchanged';

    const diskText = res.text;
    const diskVersion = res.version;
    const readOnly = res.readOnly === true;

    if (!cur.loaded) {
      const nextDraftText = cur.userEdited ? cur.draftText : diskText;
      this.drafts.set(address, {
        ...cur,
        draftText: nextDraftText,
        diskText,
        baseVersion: diskVersion,
        diskVersion,
        readOnly,
        loaded: true,
        errorCode: undefined,
      });
      this.syncDiffDraftText(address, nextDraftText);
      this.emit();
      return 'synced';
    }

    if (diskText === cur.diskText) {
      if (diskVersion !== cur.diskVersion || readOnly !== cur.readOnly) {
        const dirty = isDraftDirty(cur);
        this.drafts.set(address, {
          ...cur,
          diskVersion,
          baseVersion: dirty ? cur.baseVersion : diskVersion,
          readOnly,
        });
        this.emit();
      }
      return 'unchanged';
    }

    const dirty = isDraftDirty(cur);
    if (!dirty) {
      this.drafts.set(address, {
        ...cur,
        draftText: diskText,
        diskText,
        baseVersion: diskVersion,
        diskVersion,
        readOnly,
        errorCode: undefined,
      });
      this.syncDiffDraftText(address, diskText);
      this.emit();
      return 'synced';
    }

    if (diskText === cur.draftText) {
      this.drafts.set(address, {
        ...cur,
        diskText,
        baseVersion: diskVersion,
        diskVersion,
        readOnly,
        errorCode: undefined,
      });
      this.emit();
      return 'synced';
    }

    // 脏态下外部修改了磁盘：保稿不动、不自动切 Tab、仅刷新观测到的最新磁盘版本，待用户保存时统一弹窗
    this.drafts.set(address, {
      ...cur,
      diskText,
      diskVersion,
      readOnly,
    });
    this.emit();
    return 'conflict';
  }

  /**
   * 统一常规文档保存入口：
   * - 内容无变化（`!isDraftDirty`）直接静默 noop，不发写盘请求、不闪 loading。
   * - 非强制保存时若检测到外部版本已偏离或服务端返回 409，刷新最新磁盘文本并返回 `{ ok: false, conflict: true }`。
   */
  async saveDraft(address: string, force = false): Promise<SaveDraftResult> {
    const cur = this.drafts.get(address);
    if (cur === undefined || cur.readOnly || cur.saving) return { ok: true, noop: true };

    if (!force && !isDraftDirty(cur)) {
      return { ok: true, noop: true };
    }

    if (
      !force &&
      cur.baseVersion !== undefined &&
      cur.diskVersion !== undefined &&
      cur.baseVersion !== cur.diskVersion &&
      cur.draftText !== cur.diskText
    ) {
      await this.verifyDiskNow(address);
      const after = this.drafts.get(address);
      if (after !== undefined && after.draftText === after.diskText) {
        return { ok: true, noop: true };
      }
      return { ok: false, conflict: true, errorCode: 'conflict' };
    }

    this.drafts.set(address, { ...cur, saving: true, errorCode: undefined });
    this.emit();

    const textToSave = cur.draftText;
    const res = await writeDiskFile(cur.sessionId, cur.path, textToSave, cur.baseVersion, force);

    const latest = this.drafts.get(address);
    if (latest === undefined) return { ok: res.ok };

    if (res.ok) {
      const nextVer = res.version ?? latest.diskVersion;
      this.drafts.set(address, {
        ...latest,
        diskText: textToSave,
        baseVersion: nextVer,
        diskVersion: nextVer,
        saving: false,
        savedFlash: true,
        errorCode: undefined,
      });
      this.emit();
      this.scheduleSavedFlashClear(address);
      return { ok: true };
    }

    if (res.conflict === true) {
      const disk = await readDiskFile(latest.sessionId, latest.path);
      const latestNow = this.drafts.get(address);
      if (latestNow !== undefined) {
        const nextDiskText = disk.ok && disk.text !== undefined ? disk.text : latestNow.diskText;
        const nextDiskVer = disk.version ?? latestNow.diskVersion;
        if (nextDiskText === latestNow.draftText) {
          this.drafts.set(address, {
            ...latestNow,
            diskText: nextDiskText,
            baseVersion: nextDiskVer,
            diskVersion: nextDiskVer,
            saving: false,
            errorCode: undefined,
          });
          this.emit();
          return { ok: true, noop: true };
        }
        this.drafts.set(address, {
          ...latestNow,
          diskText: nextDiskText,
          diskVersion: nextDiskVer,
          readOnly: disk.readOnly === true ? true : latestNow.readOnly,
          saving: false,
          errorCode: undefined,
        });
        this.emit();
      }
      return { ok: false, conflict: true, errorCode: 'conflict' };
    }

    this.drafts.set(address, {
      ...latest,
      saving: false,
      errorCode: res.errorCode ?? 'unknown',
    });
    this.emit();
    return { ok: false, errorCode: res.errorCode ?? 'unknown' };
  }

  /**
   * 为指定文件地址准备或刷新 Diff 快照记录（供冲突弹窗「打开 Diff」调用）。
   */
  prepareDiffForAddress(address: string): DiffRecord | undefined {
    const entry = this.drafts.get(address);
    if (entry === undefined) return undefined;

    const existing = this.findDiffByAddress(address);
    if (existing !== undefined) {
      const updated: DiffRecord = {
        ...existing,
        draftText: entry.draftText,
        diskText: entry.diskText,
        baseVersion: entry.diskVersion,
        diskVersion: entry.diskVersion,
        diffRightText: isDiffDirty(existing) ? existing.diffRightText : entry.diskText,
        readOnly: entry.readOnly,
        errorCode: undefined,
      };
      this.diffs.set(existing.diffId, updated);
      this.emit();
      return updated;
    }

    this.diffSeq += 1;
    const diffId = `sft-diff-${this.diffSeq}`;
    const record: DiffRecord = {
      diffId,
      address: entry.address,
      sessionId: entry.sessionId,
      path: entry.path,
      basename: entry.basename,
      draftText: entry.draftText,
      diskText: entry.diskText,
      baseVersion: entry.diskVersion,
      diskVersion: entry.diskVersion,
      diffRightText: entry.diskText,
      readOnly: entry.readOnly,
      saving: false,
      savedFlash: false,
      errorCode: undefined,
      diffTabId: undefined,
      diffTabContentId: undefined,
    };
    this.diffs.set(diffId, record);
    this.emit();
    return record;
  }

  /** 绑定 Diff Tab 的宿主标识（用于去重聚焦与关闭确认）。 */
  bindDiffTab(diffId: string, tabId: string, contentId: string): void {
    const rec = this.diffs.get(diffId);
    if (rec === undefined) return;
    if (rec.diffTabId === tabId && rec.diffTabContentId === contentId) return;
    this.diffs.set(diffId, { ...rec, diffTabId: tabId, diffTabContentId: contentId });
    this.emit();
  }

  /** 更新 Diff Tab 右侧可编辑真实磁盘文件缓冲。 */
  updateDiffRightText(diffId: string, nextText: string): void {
    const rec = this.diffs.get(diffId);
    if (rec === undefined || rec.diffRightText === nextText) return;
    this.diffs.set(diffId, {
      ...rec,
      diffRightText: nextText,
      savedFlash: false,
      errorCode: undefined,
    });
    this.emit();
  }

  /** 刷新 Diff 记录对应的最新磁盘内容。 */
  async refreshDiffDisk(diffId: string): Promise<void> {
    const rec = this.diffs.get(diffId);
    if (rec === undefined) return;
    const res = await readDiskFile(rec.sessionId, rec.path);
    const cur = this.diffs.get(diffId);
    if (!res.ok || res.text === undefined || cur === undefined) return;
    const rightWasClean = cur.diffRightText === cur.diskText;
    if (res.text === cur.diskText && res.version === cur.diskVersion) return;
    this.diffs.set(diffId, {
      ...cur,
      diskText: res.text,
      baseVersion: rightWasClean ? res.version : cur.baseVersion,
      diskVersion: res.version,
      diffRightText: rightWasClean ? res.text : cur.diffRightText,
      readOnly: res.readOnly === true,
    });
    this.emit();
  }

  /**
   * 统一 Diff 右侧真实磁盘文件保存入口。
   */
  async saveDiff(diffId: string, force = false): Promise<SaveDraftResult> {
    const rec = this.diffs.get(diffId);
    if (rec === undefined || rec.readOnly || rec.saving) return { ok: true, noop: true };
    if (!force && !isDiffDirty(rec)) return { ok: true, noop: true };

    this.diffs.set(diffId, { ...rec, saving: true, errorCode: undefined });
    this.emit();

    const textToSave = rec.diffRightText;
    const res = await writeDiskFile(rec.sessionId, rec.path, textToSave, rec.baseVersion, force);
    const cur = this.diffs.get(diffId);
    if (cur === undefined) return { ok: res.ok };

    if (res.ok) {
      const nextVer = res.version ?? cur.diskVersion;
      this.diffs.set(diffId, {
        ...cur,
        diskText: textToSave,
        baseVersion: nextVer,
        diskVersion: nextVer,
        saving: false,
        savedFlash: true,
        errorCode: undefined,
      });
      const orig = this.drafts.get(cur.address);
      if (orig !== undefined) {
        const origMatches = orig.draftText === textToSave;
        this.drafts.set(cur.address, {
          ...orig,
          diskText: textToSave,
          diskVersion: nextVer,
          baseVersion: origMatches ? nextVer : orig.baseVersion,
        });
      }
      this.emit();
      this.scheduleSavedFlashClear(diffId);
      return { ok: true };
    }

    if (res.conflict === true) {
      await this.refreshDiffDisk(diffId);
      const after = this.diffs.get(diffId);
      if (after !== undefined) {
        this.diffs.set(diffId, { ...after, saving: false, errorCode: undefined });
        this.emit();
      }
      return { ok: false, conflict: true, errorCode: 'conflict' };
    }

    this.diffs.set(diffId, {
      ...cur,
      saving: false,
      errorCode: res.errorCode ?? 'unknown',
    });
    this.emit();
    return { ok: false, errorCode: res.errorCode ?? 'unknown' };
  }

  /** Diff Tab 关闭后清理记录。 */
  detachDiffTab(diffId: string): void {
    if (this.diffs.delete(diffId)) this.emit();
  }

  /**
   * 重命名或剪切移动成功后，原子迁移所有匹配路径或子树下的草稿与 Diff 记录，
   * 确保新 Tab 首帧即保留未保存草稿并将后续保存写入新路径。
   */
  migratePathPrefix(
    sessionId: string | undefined,
    cwd: string | undefined,
    oldAbsPath: string,
    newAbsPath: string,
  ): ReadonlyMap<string, string> {
    const addressMap = new Map<string, string>();
    let changed = false;

    const draftEntries = [...this.drafts.entries()];
    for (const [oldAddress, draft] of draftEntries) {
      if (
        sessionId !== undefined &&
        draft.sessionId !== undefined &&
        draft.sessionId !== sessionId
      ) {
        continue;
      }
      const abs = resolveAddressAbsolutePath(oldAddress, cwd);
      if (abs === undefined) continue;
      const nextAbs = remapPathPrefix(abs, oldAbsPath, newAbsPath);
      if (nextAbs === undefined) continue;

      const nextAddress =
        draft.sessionId !== undefined
          ? buildSessionFileAddress(draft.sessionId, cwd, nextAbs)
          : `${FILE_ADDRESS_PREFIX}absolute/${nextAbs
              .replace(/^\/+/, '')
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`;
      const nextParsed = parseFileResourceAddress(nextAddress);
      const nextPath = nextParsed?.path ?? nextAbs;

      // 迁移定时检查与闪光提示映射
      const pendingCheck = this.checkTimers.get(oldAddress);
      if (pendingCheck !== undefined) {
        clearTimeout(pendingCheck);
        this.checkTimers.delete(oldAddress);
      }
      const inFlight = this.inFlightChecks.get(oldAddress);
      if (inFlight !== undefined) {
        inFlight.abort();
        this.inFlightChecks.delete(oldAddress);
      }
      const flashTimer = this.flashTimers.get(oldAddress);
      if (flashTimer !== undefined) {
        clearTimeout(flashTimer);
        this.flashTimers.delete(oldAddress);
      }

      this.drafts.delete(oldAddress);
      this.drafts.set(nextAddress, {
        ...draft,
        address: nextAddress,
        path: nextPath,
        basename: basenameOfPath(nextPath),
      });
      addressMap.set(oldAddress, nextAddress);
      changed = true;
    }

    for (const [diffId, diff] of [...this.diffs.entries()]) {
      if (sessionId !== undefined && diff.sessionId !== undefined && diff.sessionId !== sessionId) {
        continue;
      }
      const abs = resolveAddressAbsolutePath(diff.address, cwd);
      if (abs === undefined) continue;
      const nextAbs = remapPathPrefix(abs, oldAbsPath, newAbsPath);
      if (nextAbs === undefined) continue;

      const nextAddress =
        addressMap.get(diff.address) ??
        (diff.sessionId !== undefined
          ? buildSessionFileAddress(diff.sessionId, cwd, nextAbs)
          : diff.address);
      const nextParsed = parseFileResourceAddress(nextAddress);
      const nextPath = nextParsed?.path ?? nextAbs;

      this.diffs.set(diffId, {
        ...diff,
        address: nextAddress,
        path: nextPath,
        basename: basenameOfPath(nextPath),
      });
      changed = true;
    }

    if (changed) this.emit();
    return addressMap;
  }

  private scheduleSavedFlashClear(key: string): void {
    const prev = this.flashTimers.get(key);
    if (prev !== undefined) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.flashTimers.delete(key);
      const draft = this.drafts.get(key);
      if (draft !== undefined && draft.savedFlash) {
        this.drafts.set(key, { ...draft, savedFlash: false });
        this.emit();
        return;
      }
      const diff = this.diffs.get(key);
      if (diff !== undefined && diff.savedFlash) {
        this.diffs.set(key, { ...diff, savedFlash: false });
        this.emit();
      }
    }, SAVED_FLASH_MS);
    this.flashTimers.set(key, timer);
  }

  /** 插件停用或测试复位时清空所有定时器与记录。 */
  dispose(): void {
    for (const timer of this.checkTimers.values()) clearTimeout(timer);
    this.checkTimers.clear();
    for (const ctrl of this.inFlightChecks.values()) ctrl.abort();
    this.inFlightChecks.clear();
    for (const timer of this.flashTimers.values()) clearTimeout(timer);
    this.flashTimers.clear();
    this.drafts.clear();
    this.diffs.clear();
    this.emit();
  }
}

/** 当前客户端生命周期共享的文档草稿与 Diff 存储实例。 */
export const sidebarDraftStore = new SidebarDraftStore();
