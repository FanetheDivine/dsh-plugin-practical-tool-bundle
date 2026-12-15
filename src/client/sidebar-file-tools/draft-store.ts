/**
 * 模块级文档草稿与冲突状态存储：
 * 1. 脱离 React 组件生命周期持久化草稿，避免宿主自动刷新或短暂重载导致编辑内容丢失与闪烁。
 * 2. 实时按内容与磁盘最新已知版本比对判定是否未保存（引用与长度 O(1) 短路）。
 * 3. 磁盘外部变更核验采用 150ms 防抖 + 单飞 AbortController，冲突时原子提升为独立冲突记录并释放原文件槽位。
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
  readonly diskVersion: string | undefined;
  readonly readOnly: boolean;
  readonly loaded: boolean;
  readonly userEdited: boolean;
  readonly saving: boolean;
  readonly savedFlash: boolean;
  readonly errorCode: string | undefined;
}

/** 冲突草稿与 Diff 共享记录（按 conflictId 索引）。 */
export interface ConflictRecord {
  readonly conflictId: string;
  readonly address: string;
  readonly sessionId: string | undefined;
  readonly path: string;
  readonly basename: string;
  readonly draftText: string;
  readonly diskText: string;
  readonly diskVersion: string | undefined;
  readonly diffRightText: string;
  readonly readOnly: boolean;
  readonly saving: boolean;
  readonly savedFlash: boolean;
  readonly errorCode: string | undefined;
  readonly draftTabId: string | undefined;
  readonly diffTabId: string | undefined;
  readonly draftTabContentId: string | undefined;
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

/** 单次保存结果。 */
export interface SaveDraftResult {
  readonly ok: boolean;
  readonly conflict?: ConflictRecord;
  readonly errorCode?: string;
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

/** 冲突草稿是否与当前磁盘最新内容存在差异。 */
export function isConflictDraftDirty(record: ConflictRecord | undefined): boolean {
  if (record === undefined) return false;
  return isTextDirty(record.draftText, record.diskText);
}

/** Diff 视图右侧真实磁盘编辑区是否未保存。 */
export function isConflictDiffDirty(record: ConflictRecord | undefined): boolean {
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
type ConflictPromoter = (record: ConflictRecord) => void;

const DEFAULT_DEBOUNCE_MS = 150;
const SAVED_FLASH_MS = 1800;

/**
 * 集中式文档草稿与冲突存储，支撑：
 * - 组件跨卸载保稿（杜绝宿主自动刷新/重载丢稿与闪烁）
 * - 顶部 Tab 实心圆、关闭二次确认与冲突分离 Tab 同步感知脏态
 * - 单飞防抖磁盘核验，避免并发竞态与性能抖动
 */
export class SidebarDraftStore {
  private readonly drafts = new Map<string, DocumentDraft>();
  private readonly conflicts = new Map<string, ConflictRecord>();
  private readonly listeners = new Set<Listener>();
  private readonly checkTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly inFlightChecks = new Map<string, AbortController>();
  private readonly flashTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private promoter: ConflictPromoter | undefined;
  private conflictSeq = 0;
  private revision = 0;

  /** 注册冲突提升回调（由客户端入口绑定到 `ctx.sidebarRight.openTab(..., { replaceTab })`）。 */
  setConflictPromoter(promoter: ConflictPromoter | undefined): void {
    this.promoter = promoter;
  }

  /** `useSyncExternalStore` 订阅入口。 */
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 当前全局版本号，供 `useSyncExternalStore` 读取稳定快照。 */
  getRevision = (): number => this.revision;

  private emit(): void {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }

  /** 按地址获取常规文档草稿。 */
  getDraft(address: string): DocumentDraft | undefined {
    return this.drafts.get(address);
  }

  /** 按 conflictId 获取冲突记录。 */
  getConflict(conflictId: string): ConflictRecord | undefined {
    return this.conflicts.get(conflictId);
  }

  /** 通过 Tab 的 `tabId` 或 `contentId` 反查冲突记录。 */
  findConflictByTab(tabId: string, contentId?: string): ConflictRecord | undefined {
    for (const rec of this.conflicts.values()) {
      if (rec.draftTabId === tabId || rec.diffTabId === tabId) return rec;
      if (
        contentId !== undefined &&
        (rec.draftTabContentId === contentId || rec.diffTabContentId === contentId)
      ) {
        return rec;
      }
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
    for (const rec of this.conflicts.values()) {
      if (isConflictDraftDirty(rec) || isConflictDiffDirty(rec)) return true;
    }
    return false;
  }

  /**
   * 确保地址在存储中存在初始记录；若已存在未保存草稿，直接复用绝不覆盖！
   */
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

  /** 用户在常规编辑器键入内容，实时更新草稿并按内容重算脏态。 */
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
    this.emit();
  }

  /** 清除常规文档草稿（用于确认不保存关闭 Tab 时）。 */
  discardDraft(address: string): void {
    this.cancelCheck(address);
    if (this.drafts.delete(address)) this.emit();
  }

  /** 清除常规文档错误提示。 */
  clearDraftError(address: string): void {
    const existing = this.drafts.get(address);
    if (existing === undefined || existing.errorCode === undefined) return;
    this.drafts.set(address, { ...existing, errorCode: undefined });
    this.emit();
  }

  /**
   * 防抖单飞核验磁盘文件：
   * - 首次挂载或磁盘变更事件触发时，合并 150ms 内的多次原子写入事件，杜绝抖动与竞态。
   * - 若文件已脏且磁盘内容变为与草稿不同，自动原子提升为独立冲突草稿记录。
   */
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

  /** 立即执行一次单飞磁盘核验（供防抖回调与测试直接调用）。 */
  async verifyDiskNow(address: string): Promise<'unchanged' | 'synced' | 'conflict' | 'error'> {
    const entry = this.drafts.get(address);
    if (entry === undefined || parseFileResourceAddress(address) === undefined) return 'unchanged';

    // 单飞控制：中止同地址尚未返回的旧请求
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

    // 读取期间若草稿已被提升或关闭，则忽略过期响应
    const cur = this.drafts.get(address);
    if (cur === undefined) return 'unchanged';

    const diskText = res.text;
    const diskVersion = res.version;
    const readOnly = res.readOnly === true;

    // 首次拉取全量内容
    if (!cur.loaded) {
      const nextDraftText = cur.userEdited ? cur.draftText : diskText;
      this.drafts.set(address, {
        ...cur,
        draftText: nextDraftText,
        diskText,
        diskVersion,
        readOnly,
        loaded: true,
        errorCode: undefined,
      });
      this.emit();
      return 'synced';
    }

    // 磁盘文本未变化
    if (diskText === cur.diskText) {
      if (diskVersion !== cur.diskVersion || readOnly !== cur.readOnly) {
        this.drafts.set(address, { ...cur, diskVersion, readOnly });
        this.emit();
      }
      return 'unchanged';
    }

    // 磁盘文本发生变化！
    const dirty = isDraftDirty(cur);
    if (!dirty) {
      // 干净态：静默同步磁盘最新内容，无闪烁无提示
      this.drafts.set(address, {
        ...cur,
        draftText: diskText,
        diskText,
        diskVersion,
        readOnly,
        errorCode: undefined,
      });
      this.emit();
      return 'synced';
    }

    // 脏态下，若磁盘内容刚好变得与用户草稿完全一致，自动恢复干净态！
    if (diskText === cur.draftText) {
      this.drafts.set(address, {
        ...cur,
        diskText,
        diskVersion,
        readOnly,
        errorCode: undefined,
      });
      this.emit();
      return 'synced';
    }

    // 真正冲突：磁盘已改且与用户未保存草稿不同 -> 原子提升为独立冲突草稿记录！
    this.promoteToConflict(cur, diskText, diskVersion, readOnly);
    return 'conflict';
  }

  /**
   * 原子将冲突草稿提升为独立 ConflictRecord，并清理原文件地址草稿以释放原文件 Tab 位置。
   */
  promoteToConflict(
    entry: DocumentDraft,
    latestDiskText: string,
    latestDiskVersion: string | undefined,
    readOnly: boolean,
  ): ConflictRecord {
    this.cancelCheck(entry.address);
    this.conflictSeq += 1;
    const conflictId = `sft-conflict-${this.conflictSeq}`;
    const record: ConflictRecord = {
      conflictId,
      address: entry.address,
      sessionId: entry.sessionId,
      path: entry.path,
      basename: entry.basename,
      draftText: entry.draftText,
      diskText: latestDiskText,
      diskVersion: latestDiskVersion,
      diffRightText: latestDiskText,
      readOnly,
      saving: false,
      savedFlash: false,
      errorCode: undefined,
      draftTabId: undefined,
      diffTabId: undefined,
      draftTabContentId: undefined,
      diffTabContentId: undefined,
    };
    this.conflicts.set(conflictId, record);
    // 释放原地址脏草稿，保证用户后续另开原文件 Tab 时展示干净的最新磁盘版本
    this.drafts.delete(entry.address);
    this.emit();
    this.promoter?.(record);
    return record;
  }

  /** 保存常规文档草稿；若保存遇到 409 磁盘冲突，立刻读取最新磁盘文本并提升为冲突草稿。 */
  async saveDraft(address: string): Promise<SaveDraftResult> {
    const cur = this.drafts.get(address);
    if (cur === undefined || cur.readOnly || cur.saving || !isDraftDirty(cur)) {
      return { ok: true };
    }
    this.drafts.set(address, { ...cur, saving: true, errorCode: undefined });
    this.emit();

    const textToSave = cur.draftText;
    const res = await writeDiskFile(cur.sessionId, cur.path, textToSave, cur.diskVersion, false);

    const latest = this.drafts.get(address);
    if (latest === undefined) return { ok: res.ok };

    if (res.ok) {
      this.drafts.set(address, {
        ...latest,
        diskText: textToSave,
        diskVersion: res.version ?? latest.diskVersion,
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
      if (latestNow === undefined) return { ok: false, errorCode: 'conflict' };
      const conflictRecord = this.promoteToConflict(
        { ...latestNow, saving: false },
        disk.ok && disk.text !== undefined ? disk.text : latestNow.diskText,
        disk.version ?? latestNow.diskVersion,
        disk.readOnly === true,
      );
      return { ok: false, conflict: conflictRecord, errorCode: 'conflict' };
    }

    this.drafts.set(address, {
      ...latest,
      saving: false,
      errorCode: res.errorCode ?? 'unknown',
    });
    this.emit();
    return { ok: false, errorCode: res.errorCode ?? 'unknown' };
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
      const conflict = this.conflicts.get(key);
      if (conflict !== undefined && conflict.savedFlash) {
        this.conflicts.set(key, { ...conflict, savedFlash: false });
        this.emit();
      }
    }, SAVED_FLASH_MS);
    this.flashTimers.set(key, timer);
  }

  // ===== 冲突草稿 Tab & Diff Tab 操作 =====

  /** 绑定冲突草稿 Tab 的宿主标识（用于去重与关闭确认识别）。 */
  bindConflictDraftTab(conflictId: string, tabId: string, contentId: string): void {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined) return;
    if (rec.draftTabId === tabId && rec.draftTabContentId === contentId) return;
    this.conflicts.set(conflictId, { ...rec, draftTabId: tabId, draftTabContentId: contentId });
    this.emit();
  }

  /** 绑定冲突 Diff Tab 的宿主标识（用于防重复打开与关闭确认识别）。 */
  bindConflictDiffTab(conflictId: string, tabId: string, contentId: string): void {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined) return;
    if (rec.diffTabId === tabId && rec.diffTabContentId === contentId) return;
    this.conflicts.set(conflictId, { ...rec, diffTabId: tabId, diffTabContentId: contentId });
    this.emit();
  }

  /** 在冲突草稿 Tab 中继续编辑草稿文本。 */
  updateConflictDraftText(conflictId: string, nextText: string): void {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined || rec.draftText === nextText) return;
    this.conflicts.set(conflictId, {
      ...rec,
      draftText: nextText,
      savedFlash: false,
      errorCode: undefined,
    });
    this.emit();
  }

  /** 在 Diff Tab 右侧可编辑真实文件区键入修改。 */
  updateConflictDiffRightText(conflictId: string, nextText: string): void {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined || rec.diffRightText === nextText) return;
    this.conflicts.set(conflictId, {
      ...rec,
      diffRightText: nextText,
      savedFlash: false,
      errorCode: undefined,
    });
    this.emit();
  }

  /** 刷新冲突记录对应的磁盘最新内容（若右侧未编辑则同步更新右侧视图）。 */
  async refreshConflictDisk(conflictId: string): Promise<void> {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined) return;
    const res = await readDiskFile(rec.sessionId, rec.path);
    const cur = this.conflicts.get(conflictId);
    if (!res.ok || res.text === undefined || cur === undefined) return;
    const rightWasClean = cur.diffRightText === cur.diskText;
    if (res.text === cur.diskText && res.version === cur.diskVersion) return;
    this.conflicts.set(conflictId, {
      ...cur,
      diskText: res.text,
      diskVersion: res.version,
      diffRightText: rightWasClean ? res.text : cur.diffRightText,
      readOnly: res.readOnly === true,
    });
    this.emit();
  }

  /**
   * 保存冲突中的修改到真实磁盘文件：
   * - `source === 'draft'`：以当前草稿覆盖保存到真实磁盘文件（用户明确选择覆盖）。
   * - `source === 'diff'`：保存 Diff 右侧编辑后的真实磁盘文件。
   */
  async saveConflict(
    conflictId: string,
    source: 'draft' | 'diff',
    force = false,
  ): Promise<boolean> {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined || rec.readOnly || rec.saving) return false;
    const textToSave = source === 'draft' ? rec.draftText : rec.diffRightText;
    this.conflicts.set(conflictId, { ...rec, saving: true, errorCode: undefined });
    this.emit();

    const res = await writeDiskFile(
      rec.sessionId,
      rec.path,
      textToSave,
      rec.diskVersion,
      source === 'draft' ? true : force,
    );
    const cur = this.conflicts.get(conflictId);
    if (cur === undefined) return res.ok;

    if (res.ok) {
      this.conflicts.set(conflictId, {
        ...cur,
        diskText: textToSave,
        diskVersion: res.version ?? cur.diskVersion,
        diffRightText: source === 'draft' ? textToSave : cur.diffRightText,
        saving: false,
        savedFlash: true,
        errorCode: undefined,
      });
      this.emit();
      this.scheduleSavedFlashClear(conflictId);
      return true;
    }

    if (res.conflict === true) {
      // 右侧编辑保存期间磁盘又被再次改写：刷新磁盘基线并提示用户再次确认
      await this.refreshConflictDisk(conflictId);
      const after = this.conflicts.get(conflictId);
      if (after !== undefined) {
        this.conflicts.set(conflictId, { ...after, saving: false, errorCode: 'conflict' });
        this.emit();
      }
      return false;
    }

    this.conflicts.set(conflictId, {
      ...cur,
      saving: false,
      errorCode: res.errorCode ?? 'unknown',
    });
    this.emit();
    return false;
  }

  /** 当冲突草稿 Tab 或 Diff Tab 确认关闭后按需清理记录。 */
  detachConflictTab(conflictId: string, role: 'draft' | 'diff'): void {
    const rec = this.conflicts.get(conflictId);
    if (rec === undefined) return;
    const next: ConflictRecord =
      role === 'draft'
        ? { ...rec, draftTabId: undefined, draftTabContentId: undefined }
        : { ...rec, diffTabId: undefined, diffTabContentId: undefined };
    // 若两个 Tab 都已关闭，释放冲突记录；仅关 Diff 时把右侧缓冲重置为磁盘版
    if (next.draftTabId === undefined && next.diffTabId === undefined) {
      this.conflicts.delete(conflictId);
    } else {
      this.conflicts.set(conflictId, {
        ...next,
        diffRightText: role === 'diff' ? next.diskText : next.diffRightText,
      });
    }
    this.emit();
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
    this.conflicts.clear();
    this.promoter = undefined;
    this.emit();
  }
}

/** 当前客户端生命周期共享的文档草稿与冲突存储实例。 */
export const sidebarDraftStore = new SidebarDraftStore();
