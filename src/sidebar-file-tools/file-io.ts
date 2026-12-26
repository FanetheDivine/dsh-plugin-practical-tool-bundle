/**
 * 右侧文件栏增强文本读写服务：读取任意宿主可读文本文件全量内容，
 * 并以带版本冲突校验的原子写入落盘。
 */
import { readFile, rename, stat as statFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '../utils.ts';

/** 单次文本读取与保存允许的最大字节数：4 MiB。 */
export const MAX_EDITABLE_BYTES = 4 * 1024 * 1024;

/** 文本不得包含 NUL 字节。 */
const NUL = String.fromCharCode(0);

/** 宿主 `WorkspaceFileScope.roots` 单条绑定最小结构。 */
export interface WorkspaceRootBindingLike {
  readonly host?: { readonly kind?: string };
  readonly rootDir?: string;
}

/** 宿主 `ctx.workspaceFiles.scopeOf` 返回的最小作用域结构。 */
export interface WorkspaceFileScopeDataLike {
  readonly sessionId?: string;
  readonly roots?: readonly WorkspaceRootBindingLike[];
}

/** 从 `WorkspaceFileScope.roots` 提取本地工作区根目录；无本地绑定时返回 `undefined`。 */
export function resolveLocalWorkspaceRoot(
  scope: WorkspaceFileScopeDataLike | undefined,
): string | undefined {
  if (!Array.isArray(scope?.roots)) return undefined;
  for (const binding of scope.roots) {
    if (binding?.host?.kind !== 'local') continue;
    if (typeof binding.rootDir === 'string' && binding.rootDir.trim() !== '') {
      return binding.rootDir;
    }
  }
  return undefined;
}

/** 宿主 `ctx.workspaceFiles` 的最小作用域解析接口。 */
export interface WorkspaceFilesScopeLike {
  scopeOf(
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<WorkspaceFileScopeDataLike | undefined>;
}

/** 宿主 `ctx.fs` 返回的目标句柄最小结构。 */
export interface HostFsTargetLike {
  readonly targetKey: string;
  readonly displayPath: string;
}

/** 宿主 `ctx.fs.stat` 返回的元数据最小结构。 */
export interface HostFsInfoLike {
  readonly version: string;
  readonly type: 'file' | 'directory' | 'other';
  readonly size?: number;
}

/** 宿主 `ctx.fs.writeText` 写入意图。 */
export type HostFsWriteIntent =
  | { readonly kind: 'createIfAbsent' }
  | { readonly kind: 'replaceIfVersion'; readonly version: string };

/** 宿主 `ctx.fs` 的最小接口。 */
export interface HostFsLike {
  resolve(
    targetPath: string,
    opts?: { cwd?: string | undefined; signal?: AbortSignal | undefined },
  ): Promise<HostFsTargetLike>;
  processPath(target: HostFsTargetLike): string;
  stat(target: HostFsTargetLike, signal?: AbortSignal): Promise<HostFsInfoLike | undefined>;
  readText(target: HostFsTargetLike, signal?: AbortSignal): Promise<string>;
  writeText(
    target: HostFsTargetLike,
    content: string,
    expected?: HostFsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: { readonly mode: 'danger-full-access'; readonly workspaceRoot: string },
  ): Promise<{ readonly version: string }>;
}

/** 读取结果联合类型。 */
export type FileReadResult =
  | {
      readonly ok: true;
      readonly absolutePath: string;
      readonly version: string;
      readonly bytes: number;
      readonly text: string;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly error:
        | 'invalid-request'
        | 'not-found'
        | 'permission-denied'
        | 'too-large'
        | 'not-text'
        | 'not-regular-file'
        | 'read-failed';
      readonly message: string;
    };

/** 保存结果联合类型。 */
export type FileWriteResult =
  | {
      readonly ok: true;
      readonly absolutePath: string;
      readonly version: string;
      readonly bytes: number;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly error:
        | 'invalid-request'
        | 'not-found'
        | 'permission-denied'
        | 'conflict'
        | 'too-large'
        | 'not-regular-file'
        | 'write-failed';
      readonly message: string;
      readonly currentVersion?: string | undefined;
    };

/** 文件保存请求体。 */
export interface FileWriteRequest {
  readonly sessionId?: string | undefined;
  readonly path: string;
  readonly content: string;
  readonly expectedVersion?: string | undefined;
  readonly force?: boolean | undefined;
}

/** 文件读写服务接口。 */
export interface SidebarFileIoService {
  read(
    sessionId: string | undefined,
    filePath: string,
    signal?: AbortSignal,
  ): Promise<FileReadResult>;
  write(payload: unknown, signal?: AbortSignal): Promise<FileWriteResult>;
}

/** 服务依赖注入项。 */
export interface SidebarFileIoDeps {
  readonly fs: () => HostFsLike | undefined;
  readonly workspaceFiles: () => WorkspaceFilesScopeLike | undefined;
  readonly maxBytes?: number;
}

/** 从异常中读取结构化错误码。 */
function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/** 把未知异常转为可读字符串。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 校验并规范化保存请求体。 */
export function parseFileWriteRequest(payload: unknown): FileWriteRequest | undefined {
  if (!isRecord(payload)) return undefined;
  if (typeof payload.path !== 'string' || payload.path.trim() === '') return undefined;
  if (typeof payload.content !== 'string') return undefined;
  if (payload.sessionId !== undefined && typeof payload.sessionId !== 'string') return undefined;
  if (payload.expectedVersion !== undefined && typeof payload.expectedVersion !== 'string') {
    return undefined;
  }
  if (payload.force !== undefined && typeof payload.force !== 'boolean') return undefined;
  return {
    sessionId: payload.sessionId,
    path: payload.path,
    content: payload.content,
    expectedVersion: payload.expectedVersion,
    force: payload.force,
  };
}

/** 为本地 Node fs 兜底实现生成稳定的文件版本标识。 */
function nodeVersionOf(stats: { mtimeMs: number; size: number; ino: number }): string {
  return `${stats.ino}:${stats.size}:${Math.trunc(stats.mtimeMs * 1000)}`;
}

/** 当宿主未提供 `ctx.fs` 时，基于 `node:fs/promises` 的最小兜底文件系统。 */
export function createNodeFsFallback(): HostFsLike {
  return {
    async resolve(targetPath, opts) {
      const resolved = opts?.cwd ? path.resolve(opts.cwd, targetPath) : path.resolve(targetPath);
      return { targetKey: resolved, displayPath: resolved };
    },
    processPath(target) {
      return target.displayPath;
    },
    async stat(target) {
      try {
        const stats = await statFile(target.displayPath);
        const type = stats.isFile() ? 'file' : stats.isDirectory() ? 'directory' : 'other';
        return { version: nodeVersionOf(stats), type, size: stats.size };
      } catch (error) {
        const code = errorCodeOf(error);
        if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
        throw error;
      }
    },
    async readText(target) {
      const buf = await readFile(target.displayPath);
      const decoder = new TextDecoder('utf-8', { fatal: true });
      try {
        return decoder.decode(buf);
      } catch {
        const err = new Error('File is not valid UTF-8 text') as Error & { code: string };
        err.code = 'FS_NOT_TEXT';
        throw err;
      }
    },
    async writeText(target, content, expected) {
      if (expected?.kind === 'replaceIfVersion') {
        const current = await this.stat(target);
        if (current === undefined || current.version !== expected.version) {
          const err = new Error('File changed on disk') as Error & { code: string };
          err.code = 'FS_STALE_VERSION';
          throw err;
        }
      }
      const tmp = `${target.displayPath}.dsh-sft-${process.pid}-${Date.now()}.tmp`;
      await writeFile(tmp, content, 'utf8');
      await rename(tmp, target.displayPath);
      const next = await statFile(target.displayPath);
      return { version: nodeVersionOf(next) };
    },
  };
}

/**
 * 构造右侧文件栏增强文本读写服务。
 * @param deps - 宿主 `fs` 与 `workspaceFiles` 读取器。
 */
export function createSidebarFileIoService(deps: SidebarFileIoDeps): SidebarFileIoService {
  const maxBytes = deps.maxBytes ?? MAX_EDITABLE_BYTES;
  const fallbackFs = createNodeFsFallback();

  const resolveScopeRoot = async (
    sessionId: string | undefined,
    signal?: AbortSignal,
  ): Promise<string | undefined> => {
    if (sessionId === undefined || sessionId.trim() === '') return undefined;
    const wf = deps.workspaceFiles();
    if (wf === undefined) return undefined;
    try {
      const scope = await wf.scopeOf(sessionId, signal);
      return resolveLocalWorkspaceRoot(scope);
    } catch {
      return undefined;
    }
  };

  const read = async (
    sessionId: string | undefined,
    filePath: string,
    signal?: AbortSignal,
  ): Promise<FileReadResult> => {
    if (filePath.trim() === '' || filePath.includes(NUL)) {
      return { ok: false, status: 400, error: 'invalid-request', message: 'Invalid file path' };
    }
    const fs = deps.fs() ?? fallbackFs;
    const workspaceRoot = await resolveScopeRoot(sessionId, signal);
    try {
      const target = await fs.resolve(filePath, { cwd: workspaceRoot, signal });
      const info = await fs.stat(target, signal);
      if (info === undefined) {
        return { ok: false, status: 404, error: 'not-found', message: 'File not found' };
      }
      if (info.type !== 'file') {
        return {
          ok: false,
          status: 422,
          error: 'not-regular-file',
          message: `Path is a ${info.type}`,
        };
      }
      if (info.size !== undefined && info.size > maxBytes) {
        return {
          ok: false,
          status: 413,
          error: 'too-large',
          message: `File exceeds editable limit of ${maxBytes} bytes`,
        };
      }
      const text = await fs.readText(target, signal);
      if (text.includes(NUL)) {
        return { ok: false, status: 415, error: 'not-text', message: 'File contains binary bytes' };
      }
      const bytes = Buffer.byteLength(text, 'utf8');
      if (bytes > maxBytes) {
        return {
          ok: false,
          status: 413,
          error: 'too-large',
          message: `File exceeds editable limit of ${maxBytes} bytes`,
        };
      }
      return {
        ok: true,
        absolutePath: fs.processPath(target),
        version: String(info.version),
        bytes,
        text,
      };
    } catch (error) {
      const code = errorCodeOf(error);
      if (code === 'FS_NOT_TEXT') {
        return { ok: false, status: 415, error: 'not-text', message: messageOf(error) };
      }
      if (code === 'ENOENT' || code === 'FS_NOT_FOUND') {
        return { ok: false, status: 404, error: 'not-found', message: messageOf(error) };
      }
      if (code === 'EACCES' || code === 'EPERM' || code === 'FS_PERMISSION_DENIED') {
        return { ok: false, status: 403, error: 'permission-denied', message: messageOf(error) };
      }
      if (code === 'FS_TOO_LARGE') {
        return { ok: false, status: 413, error: 'too-large', message: messageOf(error) };
      }
      return { ok: false, status: 500, error: 'read-failed', message: messageOf(error) };
    }
  };

  const write = async (payload: unknown, signal?: AbortSignal): Promise<FileWriteResult> => {
    const parsed = parseFileWriteRequest(payload);
    if (parsed === undefined || parsed.path.includes(NUL)) {
      return { ok: false, status: 400, error: 'invalid-request', message: 'Invalid save payload' };
    }
    const bytes = Buffer.byteLength(parsed.content, 'utf8');
    if (bytes > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: 'too-large',
        message: `Content exceeds editable limit of ${maxBytes} bytes`,
      };
    }
    const fs = deps.fs() ?? fallbackFs;
    const workspaceRoot = await resolveScopeRoot(parsed.sessionId, signal);
    let target: HostFsTargetLike | undefined;
    try {
      target = await fs.resolve(parsed.path, { cwd: workspaceRoot, signal });
      const info = await fs.stat(target, signal);
      if (info === undefined) {
        return { ok: false, status: 404, error: 'not-found', message: 'File not found' };
      }
      if (info.type !== 'file') {
        return {
          ok: false,
          status: 422,
          error: 'not-regular-file',
          message: `Path is a ${info.type}`,
        };
      }
      const absolutePath = fs.processPath(target);
      const expected: HostFsWriteIntent | undefined =
        parsed.force === true || parsed.expectedVersion === undefined
          ? undefined
          : { kind: 'replaceIfVersion', version: parsed.expectedVersion };
      const policyRoot = workspaceRoot ?? path.dirname(absolutePath);
      const outcome = await fs.writeText(target, parsed.content, expected, signal, {
        mode: 'danger-full-access',
        workspaceRoot: policyRoot,
      });
      return {
        ok: true,
        absolutePath,
        version: String(outcome.version),
        bytes,
      };
    } catch (error) {
      const code = errorCodeOf(error);
      if (code === 'FS_STALE_VERSION') {
        let currentVersion: string | undefined;
        if (target !== undefined) {
          try {
            const latest = await fs.stat(target, signal);
            currentVersion = latest === undefined ? undefined : String(latest.version);
          } catch {
            currentVersion = undefined;
          }
        }
        return {
          ok: false,
          status: 409,
          error: 'conflict',
          message: 'File was modified externally',
          currentVersion,
        };
      }
      if (code === 'ENOENT' || code === 'FS_NOT_FOUND') {
        return { ok: false, status: 404, error: 'not-found', message: messageOf(error) };
      }
      if (
        code === 'EACCES' ||
        code === 'EPERM' ||
        code === 'EROFS' ||
        code === 'FS_PERMISSION_DENIED'
      ) {
        return { ok: false, status: 403, error: 'permission-denied', message: messageOf(error) };
      }
      return { ok: false, status: 500, error: 'write-failed', message: messageOf(error) };
    }
  };

  return { read, write };
}
