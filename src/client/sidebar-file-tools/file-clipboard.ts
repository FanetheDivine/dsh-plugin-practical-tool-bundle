/**
 * 模块级文件剪贴板状态管理与粘贴来源仲裁（US5 / P-002）：
 * 1. 记录应用内「复制」与「剪切」条目，并异步抓取当时系统剪贴板快照 `osSnapshot`。
 * 2. 执行粘贴时自动比对系统剪贴板是否变化，精确命中用户最近一次操作（应用内或系统剪贴板），
 *    纯远程浏览器场景降级读取 `DataTransfer` 文件载荷。
 * 3. 剪切粘贴完成后自动清空状态并迁移关联已打开 Tab 与未保存草稿。
 */
import type { FileOpsHostBridge } from './context-menu.tsx';
import { basenameOfPath, normalizePosixPath, pathCompareKey } from './draft-store.ts';
import {
  apiPasteEntries,
  apiReadOsClipboard,
  formatOpsError,
  notifyFileTreeChanged,
  type OpsUploadFileItem,
} from './file-ops-api.ts';
import { syncRenamedPath } from './tab-sync.ts';

/** 应用内文件剪贴板条目记录。 */
export interface FileClipboardEntry {
  readonly mode: 'copy' | 'cut';
  readonly sessionId: string | undefined;
  readonly paths: readonly string[];
  readonly osSnapshot: readonly string[];
  readonly updatedAt: number;
}

/** 粘贴来源仲裁结果。 */
export type PasteSourceDecision =
  | { readonly kind: 'in-app'; readonly mode: 'copy' | 'cut'; readonly paths: readonly string[] }
  | { readonly kind: 'os-clipboard' }
  | { readonly kind: 'upload'; readonly files: readonly OpsUploadFileItem[] }
  | { readonly kind: 'empty' };

let currentClipboard: FileClipboardEntry | undefined;
let clipboardSeq = 0;
let pendingSnapshotPromise: Promise<void> | undefined;
let windowBlurredSinceCopy = false;
let blurListenerBound = false;

/** 窗口失焦时标记可能切换到了系统文件管理器，下次粘贴需比对系统剪贴板。 */
function handleWindowBlur(): void {
  if (currentClipboard !== undefined) {
    windowBlurredSinceCopy = true;
  }
}

/** 绑定窗口失焦监听器（浏览器环境下仅注册一次）。 */
function ensureWindowBlurListener(): void {
  if (blurListenerBound || typeof window === 'undefined') return;
  window.addEventListener('blur', handleWindowBlur);
  blurListenerBound = true;
}

/** 比较两组路径列表是否完全一致（忽略分隔符与 Windows 盘符大小写差异）。 */
function samePathList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (pathCompareKey(a[i] ?? '') !== pathCompareKey(b[i] ?? '')) return false;
  }
  return true;
}

/** 读取当前应用内剪贴板状态（供单测与菜单检查）。 */
export function getFileClipboard(): FileClipboardEntry | undefined {
  return currentClipboard;
}

/** 清空应用内剪贴板状态（剪切完成或功能行停用时调用）。 */
export function clearFileClipboard(): void {
  clipboardSeq += 1;
  currentClipboard = undefined;
  pendingSnapshotPromise = undefined;
  windowBlurredSinceCopy = false;
  if (blurListenerBound && typeof window !== 'undefined') {
    window.removeEventListener('blur', handleWindowBlur);
    blurListenerBound = false;
  }
}

/**
 * 写入应用内复制或剪切状态，并异步记录当前宿主系统剪贴板快照。
 * @param mode - 复制或剪切。
 * @param sessionId - 当前会话标识。
 * @param paths - 源条目绝对路径列表。
 * @param readOsClipboard - 可选系统剪贴板读取器注入（默认调用宿主 `/ops/clipboard`）。
 */
export function setFileClipboard(
  mode: 'copy' | 'cut',
  sessionId: string | undefined,
  paths: readonly string[],
  readOsClipboard: () => Promise<{ readonly paths: readonly string[] }> = apiReadOsClipboard,
): void {
  const normalized = paths.map(normalizePosixPath).filter((p) => p !== '');
  if (normalized.length === 0) return;
  ensureWindowBlurListener();
  const seq = ++clipboardSeq;
  windowBlurredSinceCopy = false;
  currentClipboard = {
    mode,
    sessionId,
    paths: normalized,
    osSnapshot: [],
    updatedAt: Date.now(),
  };

  pendingSnapshotPromise = readOsClipboard()
    .then((res) => {
      if (clipboardSeq !== seq || currentClipboard === undefined) return;
      currentClipboard = {
        ...currentClipboard,
        osSnapshot: res.paths.map(normalizePosixPath),
      };
    })
    .catch(() => {})
    .finally(() => {
      if (clipboardSeq === seq) pendingSnapshotPromise = undefined;
    });
}

/**
 * 根据应用内剪贴板快照、当前宿主系统剪贴板内容与浏览器上传文件，仲裁本次粘贴来源。
 * @param inApp - 应用内剪贴板记录。
 * @param currentOsPaths - 当前宿主系统剪贴板中的路径列表。
 * @param uploadedFiles - 远程浏览器 `paste` 事件携带的上传文件列表。
 * @returns 明确的粘贴来源决策。
 */
export function decidePasteSource(
  inApp: FileClipboardEntry | undefined,
  currentOsPaths: readonly string[],
  uploadedFiles?: readonly OpsUploadFileItem[],
): PasteSourceDecision {
  const normOs = currentOsPaths.map(normalizePosixPath).filter((p) => p !== '');

  if (inApp !== undefined && inApp.paths.length > 0) {
    if (normOs.length > 0 && !samePathList(normOs, inApp.osSnapshot)) {
      return { kind: 'os-clipboard' };
    }
    return { kind: 'in-app', mode: inApp.mode, paths: inApp.paths };
  }

  if (normOs.length > 0) {
    return { kind: 'os-clipboard' };
  }

  if (uploadedFiles !== undefined && uploadedFiles.length > 0) {
    return { kind: 'upload', files: uploadedFiles };
  }

  return { kind: 'empty' };
}

/** 把单个 `File` 对象转为 Base64 字符串。 */
async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/** 浏览器非标准 `FileSystemEntry` 最小结构（用于读取粘贴目录树）。 */
interface WebkitEntryLike {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly name: string;
  file?(cb: (file: File) => void, err?: () => void): void;
  createReader?(): {
    readEntries(cb: (entries: readonly WebkitEntryLike[]) => void, err?: () => void): void;
  };
}

/** 递归展开 `FileSystemEntry` 为上传载荷列表。 */
async function collectWebkitEntry(
  entry: WebkitEntryLike,
  prefix: string,
  out: OpsUploadFileItem[],
): Promise<void> {
  const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
  if (entry.isFile && entry.file !== undefined) {
    const file = await new Promise<File | undefined>((resolve) => {
      entry.file?.(
        (f) => resolve(f),
        () => resolve(undefined),
      );
    });
    if (file !== undefined) {
      out.push({ relativePath: rel, contentBase64: await fileToBase64(file) });
    }
    return;
  }
  if (entry.isDirectory && entry.createReader !== undefined) {
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise<readonly WebkitEntryLike[]>((resolve) => {
        reader.readEntries(
          (items) => resolve(items),
          () => resolve([]),
        );
      });
      if (batch.length === 0) break;
      for (const child of batch) {
        await collectWebkitEntry(child, rel, out);
      }
    }
  }
}

/** 从浏览器 `ClipboardEvent.clipboardData` 提取待上传文件列表（远程浏览器降级用）。 */
export async function extractUploadFilesFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): Promise<OpsUploadFileItem[]> {
  if (dataTransfer === null || dataTransfer === undefined) return [];
  const out: OpsUploadFileItem[] = [];

  const items = dataTransfer.items;
  if (items !== undefined && items.length > 0) {
    let usedWebkitEntries = false;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i] as
        | (DataTransferItem & { webkitGetAsEntry?: () => WebkitEntryLike | null })
        | undefined;
      if (item === undefined || item.kind !== 'file') continue;
      const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
      if (entry !== null) {
        usedWebkitEntries = true;
        await collectWebkitEntry(entry, '', out);
      }
    }
    if (usedWebkitEntries) return out;
  }

  for (let i = 0; i < dataTransfer.files.length; i += 1) {
    const file = dataTransfer.files[i];
    if (file === undefined || file.name === '') continue;
    out.push({
      relativePath: file.name,
      contentBase64: await fileToBase64(file),
    });
  }
  return out;
}

/** 计算父目录绝对路径。 */
function parentOf(targetPath: string): string {
  const norm = normalizePosixPath(targetPath);
  const slash = norm.lastIndexOf('/');
  if (slash <= 0) return norm.startsWith('/') ? '/' : norm;
  const parent = norm.slice(0, slash);
  return /^[A-Za-z]:$/.test(parent) ? `${parent}/` : parent;
}

/**
 * 执行一次粘贴操作到指定目标目录。
 * @param bridge - 宿主服务与翻译桥接。
 * @param sessionId - 当前会话标识。
 * @param targetDir - 粘贴落点目录绝对路径。
 * @param uploadedFiles - 可选浏览器剪贴板提取的文件列表（远程降级）。
 */
export async function executePasteIntoDirectory(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  targetDir: string,
  uploadedFiles?: readonly OpsUploadFileItem[],
): Promise<boolean> {
  // 若用户在应用内复制/剪切后从未切出过窗口，直接命中应用内剪贴板，免除系统剪贴板子进程开销
  let decision: PasteSourceDecision;
  if (
    currentClipboard !== undefined &&
    currentClipboard.paths.length > 0 &&
    !windowBlurredSinceCopy
  ) {
    decision = {
      kind: 'in-app',
      mode: currentClipboard.mode,
      paths: currentClipboard.paths,
    };
  } else {
    if (pendingSnapshotPromise !== undefined) {
      await pendingSnapshotPromise;
    }
    const osClip = await apiReadOsClipboard();
    decision = decidePasteSource(currentClipboard, osClip.paths, uploadedFiles);
  }

  if (decision.kind === 'empty') {
    bridge
      .getContextMenus()
      ?.notify?.(bridge.t('sidebarFileTools.ops.error.emptyClipboard'), false);
    return false;
  }

  const res =
    decision.kind === 'in-app'
      ? await apiPasteEntries({
          ...(sessionId === undefined ? {} : { sessionId }),
          targetDir,
          mode: decision.mode === 'cut' ? 'move' : 'copy',
          source: 'paths',
          paths: decision.paths,
        })
      : decision.kind === 'os-clipboard'
        ? await apiPasteEntries({
            ...(sessionId === undefined ? {} : { sessionId }),
            targetDir,
            mode: 'copy',
            source: 'os-clipboard',
          })
        : await apiPasteEntries({
            ...(sessionId === undefined ? {} : { sessionId }),
            targetDir,
            mode: 'copy',
            source: 'upload',
            files: decision.files,
          });

  if (!res.ok) {
    bridge.getContextMenus()?.notify?.(formatOpsError(res.error, bridge.t), false);
    return false;
  }

  const affectedDirs = new Set<string>([targetDir]);
  if (res.mode === 'move') {
    const cwd = bridge.getSessionCwd(sessionId);
    const sidebarRight = bridge.getSidebarRight();
    for (const item of res.items) {
      affectedDirs.add(parentOf(item.sourcePath));
      if (pathCompareKey(item.sourcePath) !== pathCompareKey(item.destPath)) {
        syncRenamedPath(sidebarRight, sessionId, cwd, item.sourcePath, item.destPath);
      }
    }
    clearFileClipboard();
  }

  notifyFileTreeChanged([...affectedDirs]);
  bridge
    .getContextMenus()
    ?.notify?.(
      bridge.t('sidebarFileTools.ops.notice.pasted').replace('{count}', String(res.items.length)),
      true,
    );
  return true;
}

/** 触发应用内复制并给出原生 Toast 提示。 */
export function triggerEntryCopy(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  entryPath: string,
): void {
  setFileClipboard('copy', sessionId, [entryPath]);
  bridge
    .getContextMenus()
    ?.notify?.(
      bridge.t('sidebarFileTools.ops.notice.copied').replace('{name}', basenameOfPath(entryPath)),
      true,
    );
}

/** 触发应用内剪切并给出原生 Toast 提示。 */
export function triggerEntryCut(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  entryPath: string,
): void {
  setFileClipboard('cut', sessionId, [entryPath]);
  bridge
    .getContextMenus()
    ?.notify?.(
      bridge.t('sidebarFileTools.ops.notice.cut').replace('{name}', basenameOfPath(entryPath)),
      true,
    );
}
