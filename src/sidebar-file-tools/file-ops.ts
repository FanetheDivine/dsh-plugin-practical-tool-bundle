/**
 * 右侧文件栏增强宿主文件操作服务：提供重命名、多级新建、删除、路径解析、
 * 任意目录列表及复制/剪切/粘贴等原子文件系统操作。
 */
import { randomBytes } from 'node:crypto';
import {
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '../utils.ts';
import {
  DEFAULT_SEARCH_MAX_ENTRIES,
  DEFAULT_SEARCH_MAX_RESULTS,
  type DirectorySearchMatch,
  MAX_SEARCH_QUERY_LENGTH,
  searchDirectory,
} from './dir-search.ts';
import { resolveLocalWorkspaceRoot, type WorkspaceFilesScopeLike } from './file-io.ts';
import { type OsClipboardReadResult, readOsClipboardPaths } from './os-clipboard.ts';

/** 单层目录列表默认最多返回的条目数。 */
export const MAX_LIST_ENTRIES = 2000;

/** 远程浏览器上传降级模式的单批字节上限：32 MiB。 */
export const MAX_UPLOAD_PASTE_BYTES = 32 * 1024 * 1024;

/** Windows 保留设备名集合（不区分大小写，去除扩展名后比对）。 */
const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/** 文件名或路径段内禁止出现的 Windows 非法字符。 */
const ILLEGAL_FILENAME_CHARS = /[<>:"|?*]/;

/** NUL 与 ASCII 控制字符检查。 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: 明确校验非法控制字符
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Windows 下瞬间文件锁重试间隔（毫秒）。 */
const RENAME_RETRY_DELAYS_MS = [30, 80, 150] as const;

/** 错误码集合。 */
export type FileOpsErrorCode =
  | 'invalid-request'
  | 'invalid-name'
  | 'invalid-path'
  | 'already-exists'
  | 'not-found'
  | 'not-directory'
  | 'permission-denied'
  | 'workspace-root-protected'
  | 'empty-clipboard'
  | 'self-descendant-cycle'
  | 'unsupported-kind'
  | 'too-large'
  | 'operation-failed';

/** 统一失败响应结构。 */
export interface FileOpsFailure {
  readonly ok: false;
  readonly status: number;
  readonly error: FileOpsErrorCode;
  readonly message: string;
}

/** 目录列表中的单条条目。 */
export interface ListedFileEntry {
  readonly name: string;
  readonly path: string;
  readonly type: 'file' | 'directory' | 'other';
  readonly isSymlink: boolean;
  readonly hidden: boolean;
}

/** 重命名结果。 */
export type RenameEntryResult =
  | {
      readonly ok: true;
      readonly oldPath: string;
      readonly newPath: string;
      readonly kind: 'file' | 'directory' | 'symlink';
    }
  | FileOpsFailure;

/** 新建结果。 */
export type CreateEntryResult =
  | {
      readonly ok: true;
      readonly createdPath: string;
      readonly kind: 'file' | 'directory';
      readonly createdAncestors: readonly string[];
    }
  | FileOpsFailure;

/** 删除结果。 */
export type DeleteEntryResult =
  | {
      readonly ok: true;
      readonly deletedPath: string;
      readonly kind: 'file' | 'directory' | 'symlink';
    }
  | FileOpsFailure;

/** 路径解析结果。 */
export type ResolvePathResult =
  | {
      readonly ok: true;
      readonly absolutePath: string;
      readonly kind: 'file' | 'directory';
      readonly insideWorkspace: boolean;
      readonly workspaceRoot?: string | undefined;
    }
  | FileOpsFailure;

/** 目录列表结果。 */
export type ListDirectoryResult =
  | {
      readonly ok: true;
      readonly path: string;
      readonly entries: readonly ListedFileEntry[];
      readonly truncated: boolean;
    }
  | FileOpsFailure;

/** 目录搜索结果。 */
export type SearchDirectoryResult =
  | {
      readonly ok: true;
      readonly path: string;
      readonly matches: readonly DirectorySearchMatch[];
      readonly truncated: boolean;
      readonly incomplete: boolean;
    }
  | FileOpsFailure;

/** 粘贴落盘明细。 */
export interface PastedItem {
  readonly sourcePath: string;
  readonly destPath: string;
  readonly kind: 'file' | 'directory' | 'symlink';
}

/** 粘贴结果。 */
export type PasteEntriesResult =
  | {
      readonly ok: true;
      readonly mode: 'copy';
      readonly items: readonly PastedItem[];
    }
  | FileOpsFailure;

/** 文件操作服务接口。 */
export interface SidebarFileOpsService {
  rename(payload: unknown, signal?: AbortSignal): Promise<RenameEntryResult>;
  create(payload: unknown, signal?: AbortSignal): Promise<CreateEntryResult>;
  delete(payload: unknown, signal?: AbortSignal): Promise<DeleteEntryResult>;
  resolve(payload: unknown, signal?: AbortSignal): Promise<ResolvePathResult>;
  list(
    sessionId: string | undefined,
    rawPath: string,
    signal?: AbortSignal,
  ): Promise<ListDirectoryResult>;
  search(payload: unknown, signal?: AbortSignal): Promise<SearchDirectoryResult>;
  clipboard(): Promise<{ ok: true; paths: readonly string[]; supported: boolean }>;
  paste(payload: unknown, signal?: AbortSignal): Promise<PasteEntriesResult>;
}

/** 服务依赖注入项。 */
export interface SidebarFileOpsDeps {
  readonly workspaceFiles: () => WorkspaceFilesScopeLike | undefined;
  readonly readOsClipboard?: () => Promise<OsClipboardReadResult>;
  readonly platform?: NodeJS.Platform;
  readonly maxListEntries?: number;
  readonly maxSearchResults?: number;
  readonly maxSearchEntries?: number;
  readonly maxUploadBytes?: number;
}

/** 构造统一失败响应。 */
function fail(status: number, error: FileOpsErrorCode, message: string): FileOpsFailure {
  return { ok: false, status, error, message };
}

/** 从异常中读取 Node 错误码。 */
function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/** 将未知异常转为可读错误文案。 */
function errorMessageOf(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message;
  return String(error);
}

/** 将文件系统异常映射为结构化失败响应。 */
function mapFsError(error: unknown): FileOpsFailure {
  const code = errorCodeOf(error);
  if (code === 'ENOENT') return fail(404, 'not-found', errorMessageOf(error));
  if (code === 'EEXIST') return fail(409, 'already-exists', errorMessageOf(error));
  if (code === 'ENOTDIR') return fail(400, 'not-directory', errorMessageOf(error));
  if (code === 'EACCES' || code === 'EPERM') {
    return fail(403, 'permission-denied', errorMessageOf(error));
  }
  return fail(500, 'operation-failed', errorMessageOf(error));
}

/** 统一输出正斜杠路径供前端树与地址构造使用。 */
export function toPosixSlash(targetPath: string): string {
  return targetPath.replace(/\\/g, '/');
}

/** 规范化比较键：去尾斜杠、统一 `/`、Windows 下忽略大小写。 */
function comparablePathKey(targetPath: string, platform: NodeJS.Platform): string {
  const posix = toPosixSlash(path.resolve(targetPath));
  const trimmed = posix === '/' || /^[A-Za-z]:\/$/.test(posix) ? posix : posix.replace(/\/+$/, '');
  return platform === 'win32' ? trimmed.toLowerCase() : trimmed;
}

/** 判断两个路径是否指向同一路径或其子路径。 */
function isSameOrDescendantKey(parentKey: string, childKey: string): boolean {
  if (parentKey === childKey) return true;
  const prefix = parentKey.endsWith('/') ? parentKey : `${parentKey}/`;
  return childKey.startsWith(prefix);
}

/**
 * 校验单个文件或文件夹名称是否合法。
 * @param name - 单个路径段名称。
 * @returns 合法返回 `true`，否则返回 `false`。
 */
export function validateEntryName(name: string): boolean {
  if (name.length === 0) return false;
  if (name === '.' || name === '..') return false;
  if (name.includes('/') || name.includes('\\')) return false;
  if (CONTROL_CHARS.test(name)) return false;
  if (ILLEGAL_FILENAME_CHARS.test(name)) return false;
  if (name.endsWith(' ') || name.endsWith('.')) return false;
  const stem = (name.split('.')[0] ?? '').toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(stem)) return false;
  return true;
}

/**
 * 规范化并校验新建文件或文件夹的相对路径（支持单级与 `/xx/xx` 多级路径）。
 * @param raw - 用户输入的路径字符串。
 * @param kind - 新建目标类型。
 * @returns 合法段数组，非法时返回 `undefined`。
 */
export function normalizeCreateRelativePath(
  raw: string,
  kind: 'file' | 'directory',
): string[] | undefined {
  const trimmed = raw.trim();
  if (trimmed === '' || CONTROL_CHARS.test(trimmed)) return undefined;
  if (kind === 'file' && /[/\\]$/.test(trimmed)) return undefined;
  const withoutLeading = trimmed.replace(/^[/\\]+/, '');
  const withoutTrailing =
    kind === 'directory' ? withoutLeading.replace(/[/\\]+$/, '') : withoutLeading;
  if (withoutTrailing === '') return undefined;
  const segments = withoutTrailing.split(/[/\\]+/).filter((seg) => seg.length > 0);
  if (segments.length === 0) return undefined;
  for (const seg of segments) {
    if (!validateEntryName(seg)) return undefined;
  }
  return segments;
}

/** 判断路径是否属于标准绝对路径（Windows 盘符、UNC 或 POSIX）。 */
function isStandardAbsolutePath(value: string, platform: NodeJS.Platform): boolean {
  if (/^[A-Za-z]:[/\\]?/.test(value)) return true;
  if (value.startsWith('\\\\') || value.startsWith('//')) return true;
  if (platform !== 'win32' && value.startsWith('/')) return true;
  return false;
}

/**
 * 解析上方路径栏输入：仅支持相对路径、标准绝对路径与 Windows 下 `/c/xx` 格式。
 * @param rawInput - 路径栏原始输入文本。
 * @param baseDir - 相对路径基准目录（可为空）。
 * @param platform - 目标宿主操作系统平台。
 * @returns 解析后的目标路径，输入非法时返回 `undefined`。
 */
export function resolvePathInput(
  rawInput: string,
  baseDir: string | undefined,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const trimmed = rawInput.trim();
  if (trimmed === '' || CONTROL_CHARS.test(trimmed)) return undefined;

  if (platform === 'win32') {
    // 仅在 Windows 上把 `/c`、`/c/`、`/c/xx` 映射为 `C:/xx`
    const msysMatch = /^\/([A-Za-z])(?:\/(.*))?$/.exec(trimmed);
    if (msysMatch !== null) {
      const drive = (msysMatch[1] ?? '').toUpperCase();
      const rest = msysMatch[2] ?? '';
      return path.win32.normalize(`${drive}:/${rest}`);
    }
    if (/^[A-Za-z]:$/.test(trimmed)) {
      return `${trimmed.toUpperCase()}\\`;
    }
    if (/^[A-Za-z]:[/\\]/.test(trimmed)) {
      return path.win32.normalize(trimmed);
    }
    if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
      return path.win32.normalize(trimmed.replace(/\//g, '\\'));
    }
    if (trimmed.startsWith('/')) {
      // Windows 下非盘符的孤立 `/` 路径无效
      return undefined;
    }
    if (baseDir === undefined || baseDir.trim() === '') return undefined;
    return path.win32.resolve(baseDir, trimmed);
  }

  if (isStandardAbsolutePath(trimmed, platform)) {
    return path.posix.normalize(trimmed);
  }
  if (baseDir === undefined || baseDir.trim() === '') return undefined;
  return path.posix.resolve(baseDir, trimmed);
}

/** 延迟指定毫秒。 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 带 Windows 瞬态锁重试的重命名。 */
async function renameWithRetry(from: string, to: string, platform: NodeJS.Platform): Promise<void> {
  let attempt = 0;
  for (;;) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = errorCodeOf(error);
      const retryable = platform === 'win32' && (code === 'EPERM' || code === 'EBUSY');
      const waitMs = RENAME_RETRY_DELAYS_MS[attempt];
      if (!retryable || waitMs === undefined) throw error;
      attempt += 1;
      await delay(waitMs);
    }
  }
}

/** 通过 `lstat(bigint)` 比对两个路径是否指向同一文件系统条目。 */
async function isSameFsEntry(a: string, b: string, platform: NodeJS.Platform): Promise<boolean> {
  if (comparablePathKey(a, platform) === comparablePathKey(b, platform)) return true;
  try {
    const [sa, sb] = await Promise.all([lstat(a, { bigint: true }), lstat(b, { bigint: true })]);
    return sa.dev === sb.dev && sa.ino === sb.ino && sa.ino !== 0n;
  } catch {
    return false;
  }
}

/** 读取指定路径的 `lstat` 信息，不存在时返回 `undefined`。 */
async function safeLstat(targetPath: string) {
  try {
    return await lstat(targetPath);
  } catch (error) {
    if (errorCodeOf(error) === 'ENOENT') return undefined;
    throw error;
  }
}

/** 根据 `lstat` 结果归类条目类型。 */
function kindFromLstat(info: Awaited<ReturnType<typeof lstat>>): 'file' | 'directory' | 'symlink' {
  if (info.isSymbolicLink()) return 'symlink';
  if (info.isDirectory()) return 'directory';
  return 'file';
}

/** 拆分文件名主干与扩展名（保留点文件如 `.env` 整体为主干）。 */
function splitNameForCopy(name: string, isDirectory: boolean): { stem: string; ext: string } {
  if (isDirectory) return { stem: name, ext: '' };
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx <= 0) return { stem: name, ext: '' };
  return { stem: name.slice(0, dotIdx), ext: name.slice(dotIdx) };
}

/** 在目标目录内生成不与已有条目冲突的副本路径。 */
async function allocateUniqueDestination(
  targetDir: string,
  baseName: string,
  isDirectory: boolean,
): Promise<string> {
  const first = path.join(targetDir, baseName);
  if ((await safeLstat(first)) === undefined) return first;
  const { stem, ext } = splitNameForCopy(baseName, isDirectory);
  for (let index = 1; index < 10_000; index += 1) {
    const suffix = index === 1 ? ' copy' : ` copy ${index}`;
    const candidate = path.join(targetDir, `${stem}${suffix}${ext}`);
    if ((await safeLstat(candidate)) === undefined) return candidate;
  }
  const token = randomBytes(4).toString('hex');
  return path.join(targetDir, `${stem} copy ${token}${ext}`);
}

/** 使用同目录隐藏临时文件原子复制单个常规文件，失败时清理临时文件。 */
async function copyFileAtomic(sourcePath: string, destPath: string): Promise<void> {
  const dir = path.dirname(destPath);
  const tmpName = `.dsh-sft-copy-${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    await copyFile(sourcePath, tmpPath);
    await rename(tmpPath, destPath);
  } catch (error) {
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

/** 使用同目录隐藏临时文件原子写入 Buffer，失败时清理临时文件。 */
async function writeBufferAtomic(destPath: string, content: Buffer): Promise<void> {
  const dir = path.dirname(destPath);
  const tmpName = `.dsh-sft-upload-${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    await writeFile(tmpPath, content);
    await rename(tmpPath, destPath);
  } catch (error) {
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

/** 递归复制文件、文件夹或软链接（软链接保持链接属性，不跟随目标）。 */
async function copyEntryRecursive(sourcePath: string, destPath: string): Promise<void> {
  const info = await lstat(sourcePath);
  if (info.isSymbolicLink()) {
    const linkTarget = await readlink(sourcePath);
    await symlink(linkTarget, destPath);
    return;
  }
  if (info.isDirectory()) {
    await mkdir(destPath, { recursive: true });
    const children = await readdir(sourcePath);
    for (const child of children) {
      await copyEntryRecursive(path.join(sourcePath, child), path.join(destPath, child));
    }
    return;
  }
  await copyFileAtomic(sourcePath, destPath);
}

/** 判断某源目录复制到目标目录是否构成向自身或子目录的循环操作。 */
async function isCycleIntoSelf(
  sourceDir: string,
  targetDir: string,
  platform: NodeJS.Platform,
): Promise<boolean> {
  const srcKey = comparablePathKey(sourceDir, platform);
  const dstKey = comparablePathKey(targetDir, platform);
  if (isSameOrDescendantKey(srcKey, dstKey)) return true;
  try {
    const [realSrc, realDst] = await Promise.all([realpath(sourceDir), realpath(targetDir)]);
    return isSameOrDescendantKey(
      comparablePathKey(realSrc, platform),
      comparablePathKey(realDst, platform),
    );
  } catch {
    return false;
  }
}

/** 读取可选字符串字段。 */
function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * 创建右侧文件栏增强文件操作服务。
 * @param deps - 会话作用域解析器、剪贴板读取器与平台注入项。
 * @returns 完整文件操作服务实例。
 */
export function createSidebarFileOpsService(deps: SidebarFileOpsDeps): SidebarFileOpsService {
  const platform = deps.platform ?? process.platform;
  const maxListEntries = deps.maxListEntries ?? MAX_LIST_ENTRIES;
  const maxSearchResults = deps.maxSearchResults ?? DEFAULT_SEARCH_MAX_RESULTS;
  const maxSearchEntries = deps.maxSearchEntries ?? DEFAULT_SEARCH_MAX_ENTRIES;
  const maxUploadBytes = deps.maxUploadBytes ?? MAX_UPLOAD_PASTE_BYTES;
  const readClipboard = deps.readOsClipboard ?? (() => readOsClipboardPaths({ platform }));

  /** 读取会话对应的工作区根目录。 */
  async function resolveWorkspaceRoot(
    sessionId: string | undefined,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    if (sessionId === undefined || sessionId.trim() === '') return undefined;
    const wf = deps.workspaceFiles();
    if (wf === undefined) return undefined;
    try {
      const scope = await wf.scopeOf(sessionId, signal);
      return resolveLocalWorkspaceRoot(scope);
    } catch {
      return undefined;
    }
  }

  /** 将可能是相对路径或绝对路径的输入结合工作区根解析为绝对路径。 */
  function resolveExistingPath(raw: string, workspaceRoot: string | undefined): string | undefined {
    const trimmed = raw.trim();
    if (trimmed === '' || CONTROL_CHARS.test(trimmed)) return undefined;
    if (path.isAbsolute(trimmed)) return path.resolve(trimmed);
    if (workspaceRoot !== undefined && workspaceRoot.trim() !== '') {
      return path.resolve(workspaceRoot, trimmed);
    }
    return undefined;
  }

  return {
    async rename(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid rename payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const rawPath = readOptionalString(payload.path);
      const newName = typeof payload.newName === 'string' ? payload.newName.trim() : '';
      if (rawPath === undefined) return fail(400, 'invalid-request', 'Missing source path.');
      if (!validateEntryName(newName)) {
        return fail(400, 'invalid-name', `Invalid file or folder name: "${newName}".`);
      }

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const sourcePath = resolveExistingPath(rawPath, workspaceRoot);
      if (sourcePath === undefined) return fail(400, 'invalid-path', 'Cannot resolve source path.');

      if (
        workspaceRoot !== undefined &&
        (await isSameFsEntry(sourcePath, workspaceRoot, platform))
      ) {
        return fail(400, 'workspace-root-protected', 'Cannot rename workspace root.');
      }

      try {
        const srcInfo = await safeLstat(sourcePath);
        if (srcInfo === undefined)
          return fail(404, 'not-found', `Path not found: "${sourcePath}".`);
        const kind = kindFromLstat(srcInfo);
        const destPath = path.join(path.dirname(sourcePath), newName);

        if (sourcePath === destPath) {
          return {
            ok: true,
            oldPath: toPosixSlash(sourcePath),
            newPath: toPosixSlash(destPath),
            kind,
          };
        }

        const destInfo = await safeLstat(destPath);
        const caseOnlySame =
          destInfo !== undefined &&
          (await isSameFsEntry(sourcePath, destPath, platform)) &&
          path.basename(sourcePath).toLowerCase() === newName.toLowerCase();

        if (destInfo !== undefined && !caseOnlySame) {
          return fail(409, 'already-exists', `Target already exists: "${newName}".`);
        }

        if (caseOnlySame) {
          const tempPath = path.join(
            path.dirname(sourcePath),
            `.dsh-sft-rename-${process.pid}-${randomBytes(6).toString('hex')}`,
          );
          await renameWithRetry(sourcePath, tempPath, platform);
          try {
            await renameWithRetry(tempPath, destPath, platform);
          } catch (error) {
            await renameWithRetry(tempPath, sourcePath, platform).catch(() => {});
            throw error;
          }
        } else {
          await renameWithRetry(sourcePath, destPath, platform);
        }

        return {
          ok: true,
          oldPath: toPosixSlash(sourcePath),
          newPath: toPosixSlash(destPath),
          kind,
        };
      } catch (error) {
        return mapFsError(error);
      }
    },

    async create(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid create payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const rawParent = readOptionalString(payload.parentPath);
      const rawRel = typeof payload.relativePath === 'string' ? payload.relativePath : '';
      const kind = payload.kind;
      if (rawParent === undefined || (kind !== 'file' && kind !== 'directory')) {
        return fail(400, 'invalid-request', 'Missing parentPath or valid kind.');
      }

      const segments = normalizeCreateRelativePath(rawRel, kind);
      if (segments === undefined) {
        return fail(400, 'invalid-path', `Invalid target path: "${rawRel}".`);
      }

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const parentDir = resolveExistingPath(rawParent, workspaceRoot);
      if (parentDir === undefined) return fail(400, 'invalid-path', 'Cannot resolve parentPath.');

      try {
        const parentStat = await stat(parentDir);
        if (!parentStat.isDirectory()) {
          return fail(400, 'not-directory', `Parent is not a directory: "${parentDir}".`);
        }

        const targetPath = path.join(parentDir, ...segments);
        const targetParent = path.dirname(targetPath);

        // 先检查最终目标是否已存在，避免提前创建多余的中间目录或冲突
        const existingTarget = await safeLstat(targetPath);
        if (existingTarget !== undefined) {
          return fail(409, 'already-exists', `Target already exists: "${targetPath}".`);
        }

        // 检查中间路径是否与已有常规文件冲突，并记录缺失的中间目录列表
        const createdAncestors: string[] = [];
        let cursor = parentDir;
        for (let i = 0; i < segments.length - 1; i += 1) {
          cursor = path.join(cursor, segments[i] as string);
          const cursorInfo = await safeLstat(cursor);
          if (cursorInfo === undefined) {
            createdAncestors.push(toPosixSlash(cursor));
          } else if (!cursorInfo.isDirectory()) {
            return fail(400, 'not-directory', `Intermediate path is not a directory: "${cursor}".`);
          }
        }

        if (createdAncestors.length > 0) {
          await mkdir(targetParent, { recursive: true });
        }

        if (kind === 'file') {
          const handle = await open(targetPath, 'wx');
          await handle.close();
        } else {
          await mkdir(targetPath);
        }

        return {
          ok: true,
          createdPath: toPosixSlash(targetPath),
          kind,
          createdAncestors,
        };
      } catch (error) {
        return mapFsError(error);
      }
    },

    async delete(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid delete payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const rawPath = readOptionalString(payload.path);
      if (rawPath === undefined) return fail(400, 'invalid-request', 'Missing target path.');

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const targetPath = resolveExistingPath(rawPath, workspaceRoot);
      if (targetPath === undefined) return fail(400, 'invalid-path', 'Cannot resolve target path.');

      if (
        workspaceRoot !== undefined &&
        (await isSameFsEntry(targetPath, workspaceRoot, platform))
      ) {
        return fail(400, 'workspace-root-protected', 'Cannot delete workspace root.');
      }

      try {
        const info = await safeLstat(targetPath);
        if (info === undefined) return fail(404, 'not-found', `Path not found: "${targetPath}".`);
        const kind = kindFromLstat(info);

        if (kind === 'symlink' || kind === 'file') {
          await unlink(targetPath);
        } else {
          await rm(targetPath, { recursive: true, force: false });
        }

        return {
          ok: true,
          deletedPath: toPosixSlash(targetPath),
          kind,
        };
      } catch (error) {
        return mapFsError(error);
      }
    },

    async resolve(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid resolve payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const input = typeof payload.input === 'string' ? payload.input : '';
      const rawBaseDir = readOptionalString(payload.baseDir);

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const baseDir = rawBaseDir ?? workspaceRoot;
      const resolved = resolvePathInput(input, baseDir, platform);
      if (resolved === undefined) {
        return fail(400, 'invalid-path', `Invalid path input: "${input}".`);
      }

      try {
        const info = await stat(resolved);
        const kind = info.isDirectory() ? 'directory' : info.isFile() ? 'file' : undefined;
        if (kind === undefined) {
          return fail(400, 'unsupported-kind', 'Target is neither a file nor a directory.');
        }

        const insideWorkspace =
          workspaceRoot !== undefined &&
          isSameOrDescendantKey(
            comparablePathKey(workspaceRoot, platform),
            comparablePathKey(resolved, platform),
          );

        return {
          ok: true,
          absolutePath: toPosixSlash(resolved),
          kind,
          insideWorkspace,
          ...(workspaceRoot === undefined ? {} : { workspaceRoot: toPosixSlash(workspaceRoot) }),
        };
      } catch (error) {
        return mapFsError(error);
      }
    },

    async list(sessionId, rawPath, signal) {
      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const targetDir = resolveExistingPath(rawPath, workspaceRoot);
      if (targetDir === undefined) return fail(400, 'invalid-request', 'Missing directory path.');

      try {
        const info = await stat(targetDir);
        if (!info.isDirectory()) {
          return fail(400, 'not-directory', `Not a directory: "${targetDir}".`);
        }

        const dirents = await readdir(targetDir, { withFileTypes: true });
        const entries: ListedFileEntry[] = [];
        const basePosix = toPosixSlash(targetDir).replace(/\/+$/, '');

        for (const dirent of dirents) {
          const entryFull = path.join(targetDir, dirent.name);
          const isSymlink = dirent.isSymbolicLink();
          let type: 'file' | 'directory' | 'other' = 'other';
          if (dirent.isDirectory()) {
            type = 'directory';
          } else if (dirent.isFile()) {
            type = 'file';
          } else if (isSymlink) {
            try {
              const targetStat = await stat(entryFull);
              if (targetStat.isDirectory()) type = 'directory';
              else if (targetStat.isFile()) type = 'file';
            } catch {
              type = 'other';
            }
          }
          entries.push({
            name: dirent.name,
            path: `${basePosix}/${dirent.name}`,
            type,
            isSymlink,
            hidden: dirent.name.startsWith('.'),
          });
        }

        entries.sort((a, b) => {
          const dirDiff = (a.type === 'directory' ? 0 : 1) - (b.type === 'directory' ? 0 : 1);
          if (dirDiff !== 0) return dirDiff;
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
        });

        const truncated = entries.length > maxListEntries;
        return {
          ok: true,
          path: toPosixSlash(targetDir),
          entries: truncated ? entries.slice(0, maxListEntries) : entries,
          truncated,
        };
      } catch (error) {
        return mapFsError(error);
      }
    },

    async search(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid search payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const rawPath = readOptionalString(payload.path);
      const rawQuery = typeof payload.query === 'string' ? payload.query.trim() : '';
      if (rawPath === undefined) return fail(400, 'invalid-path', 'Missing search directory path.');
      if (rawQuery === '' || rawQuery.length > MAX_SEARCH_QUERY_LENGTH) {
        return fail(400, 'invalid-request', 'Missing or invalid search query.');
      }

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const targetDir = resolvePathInput(rawPath, workspaceRoot, platform);
      if (targetDir === undefined) {
        return fail(400, 'invalid-path', `Invalid search directory path: "${rawPath}".`);
      }

      const excludedPaths = Array.isArray(payload.excludedPaths)
        ? payload.excludedPaths.filter((item): item is string => typeof item === 'string')
        : [];
      const includeHidden = payload.includeHidden === true;
      const respectGitignore = payload.respectGitignore !== false;

      try {
        const info = await stat(targetDir);
        if (!info.isDirectory()) {
          return fail(400, 'not-directory', `Not a directory: "${targetDir}".`);
        }

        const outcome = await searchDirectory({
          rootDir: targetDir,
          query: rawQuery,
          excludedPaths,
          includeHidden,
          respectGitignore,
          maxResults: maxSearchResults,
          maxEntries: maxSearchEntries,
          signal,
        });

        return {
          ok: true,
          path: toPosixSlash(targetDir),
          matches: outcome.matches,
          truncated: outcome.truncated,
          incomplete: outcome.incomplete,
        };
      } catch (error) {
        if (signal?.aborted) {
          return fail(500, 'operation-failed', 'Search aborted.');
        }
        return mapFsError(error);
      }
    },

    async clipboard() {
      const res = await readClipboard();
      return { ok: true, paths: res.paths.map(toPosixSlash), supported: res.supported };
    },

    async paste(payload, signal) {
      if (!isRecord(payload)) return fail(400, 'invalid-request', 'Invalid paste payload.');
      const sessionId = readOptionalString(payload.sessionId);
      const rawTargetDir = readOptionalString(payload.targetDir);
      const source = payload.source;
      if (
        rawTargetDir === undefined ||
        (source !== 'paths' && source !== 'os-clipboard' && source !== 'upload')
      ) {
        return fail(400, 'invalid-request', 'Missing targetDir or valid source.');
      }

      const workspaceRoot = await resolveWorkspaceRoot(sessionId, signal);
      const targetDir = resolveExistingPath(rawTargetDir, workspaceRoot);
      if (targetDir === undefined) return fail(400, 'invalid-path', 'Cannot resolve targetDir.');

      try {
        const targetInfo = await stat(targetDir);
        if (!targetInfo.isDirectory()) {
          return fail(400, 'not-directory', `Target is not a directory: "${targetDir}".`);
        }
      } catch (error) {
        return mapFsError(error);
      }

      // 分支一：远程浏览器上传降级模式
      if (source === 'upload') {
        const files = Array.isArray(payload.files) ? payload.files : [];
        if (files.length === 0) return fail(400, 'empty-clipboard', 'No files to upload.');

        let totalBytes = 0;
        const decoded: Array<{ segments: string[]; content: Buffer }> = [];
        for (const item of files) {
          if (!isRecord(item)) return fail(400, 'invalid-request', 'Invalid upload file item.');
          const rel = typeof item.relativePath === 'string' ? item.relativePath : '';
          const b64 = typeof item.contentBase64 === 'string' ? item.contentBase64 : undefined;
          const segments = normalizeCreateRelativePath(rel, 'file');
          if (segments === undefined || b64 === undefined) {
            return fail(400, 'invalid-path', `Invalid uploaded relativePath: "${rel}".`);
          }
          const buf = Buffer.from(b64, 'base64');
          totalBytes += buf.byteLength;
          if (totalBytes > maxUploadBytes) {
            return fail(413, 'too-large', 'Upload paste payload exceeds size limit.');
          }
          decoded.push({ segments, content: buf });
        }

        try {
          const items: PastedItem[] = [];
          const topDirRenameMap = new Map<string, string>();
          for (const entry of decoded) {
            let destPath: string;
            if (entry.segments.length === 1) {
              destPath = await allocateUniqueDestination(
                targetDir,
                entry.segments[0] as string,
                false,
              );
            } else {
              const origTop = entry.segments[0] as string;
              let mappedTop = topDirRenameMap.get(origTop);
              if (mappedTop === undefined) {
                const topDest = await allocateUniqueDestination(targetDir, origTop, true);
                mappedTop = path.basename(topDest);
                topDirRenameMap.set(origTop, mappedTop);
              }
              destPath = path.join(targetDir, mappedTop, ...entry.segments.slice(1));
              await mkdir(path.dirname(destPath), { recursive: true });
            }
            await writeBufferAtomic(destPath, entry.content);
            items.push({
              sourcePath: entry.segments.join('/'),
              destPath: toPosixSlash(destPath),
              kind: 'file',
            });
          }
          return { ok: true, mode: 'copy', items };
        } catch (error) {
          return mapFsError(error);
        }
      }

      // 分支二：本机路径模式（应用内复制 或 宿主系统剪贴板）
      let sourcePaths: string[] = [];
      if (source === 'os-clipboard') {
        const clip = await readClipboard();
        sourcePaths = [...clip.paths];
      } else {
        const rawPaths = Array.isArray(payload.paths) ? payload.paths : [];
        sourcePaths = rawPaths.filter(
          (item): item is string => typeof item === 'string' && item.trim() !== '',
        );
      }

      if (sourcePaths.length === 0) {
        return fail(400, 'empty-clipboard', 'Clipboard has no files or folders.');
      }

      const resolvedSources: Array<{
        sourcePath: string;
        kind: 'file' | 'directory' | 'symlink';
      }> = [];

      try {
        for (const rawSrc of sourcePaths) {
          const srcPath = resolveExistingPath(rawSrc, workspaceRoot);
          if (srcPath === undefined) {
            return fail(400, 'invalid-path', `Cannot resolve source path: "${rawSrc}".`);
          }
          const srcInfo = await safeLstat(srcPath);
          if (srcInfo === undefined) {
            return fail(404, 'not-found', `Source path not found: "${srcPath}".`);
          }
          const kind = kindFromLstat(srcInfo);
          if (kind === 'directory' && (await isCycleIntoSelf(srcPath, targetDir, platform))) {
            return fail(
              400,
              'self-descendant-cycle',
              `Cannot paste "${path.basename(srcPath)}" into itself or a subfolder.`,
            );
          }
          resolvedSources.push({ sourcePath: srcPath, kind });
        }

        const items: PastedItem[] = [];

        for (const { sourcePath, kind } of resolvedSources) {
          const baseName = path.basename(sourcePath);
          const destPath = await allocateUniqueDestination(
            targetDir,
            baseName,
            kind === 'directory',
          );

          await copyEntryRecursive(sourcePath, destPath);

          items.push({
            sourcePath: toPosixSlash(sourcePath),
            destPath: toPosixSlash(destPath),
            kind,
          });
        }

        return { ok: true, mode: 'copy', items };
      } catch (error) {
        return mapFsError(error);
      }
    },
  };
}
