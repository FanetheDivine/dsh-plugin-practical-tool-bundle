/**
 * 工作区路径解析与边界校验：
 * 始终以会话初始工作区根目录为基准，宽松解析复位值与子目录路径，
 * 并通过规范真实路径校验拦截相对穿越、工作区外绝对路径与外指符号链接。
 */
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { HarnessError } from '@deepseek-ai/dsh-llm';

/** 工具错误码常量，与宿主 `ToolRuntime` / `WorkingDirectoryError` 一致。 */
export const CHANGE_WORKDIR_ERROR_CODES = {
  INVALID_ARGS: 'INVALID_ARGS',
  TOOL_CONTEXT_UNAVAILABLE: 'TOOL_CONTEXT_UNAVAILABLE',
  WORKING_DIRECTORY_NOT_FOUND: 'WORKING_DIRECTORY_NOT_FOUND',
  WORKING_DIRECTORY_UNAVAILABLE: 'WORKING_DIRECTORY_UNAVAILABLE',
} as const;

/** 宿主 `ctx.fs` 用到的最小文件系统接口。 */
export interface ChangeWorkdirFsLike {
  resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<unknown>;
  processPath(target: unknown): string;
  contains?(parent: unknown, child: unknown): boolean;
  stat(target: unknown, signal?: AbortSignal): Promise<{ readonly type?: string } | undefined>;
}

/** 工作区路径解析的结果。 */
export interface ResolvedWorkspaceTarget {
  /** 解析后的目标目录规范绝对路径。 */
  readonly targetPath: string;
  /** 会话初始工作区根目录的规范绝对路径。 */
  readonly workspacePath: string;
}

/** 判断规范路径 `candidate` 是否等于 `root` 或位于其子路径下（Windows 忽略盘符与大小写差异）。 */
export function isWithinDirectory(root: string, candidate: string): boolean {
  const normalizedRoot = stripTrailingSeparators(root);
  const normalizedCandidate = stripTrailingSeparators(candidate);
  if (process.platform === 'win32') {
    const lowerRoot = normalizedRoot.toLowerCase();
    const lowerCandidate = normalizedCandidate.toLowerCase();
    return lowerCandidate === lowerRoot || lowerCandidate.startsWith(`${lowerRoot}${sep}`);
  }
  const rel = relative(normalizedRoot, normalizedCandidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** 去除非根目录路径末尾多余的路径分隔符。 */
function stripTrailingSeparators(value: string): string {
  if (value === '/' || /^[A-Za-z]:[/\\]?$/.test(value)) {
    return value.endsWith('\\') || value.endsWith('/')
      ? value.length <= 3
        ? value
        : value.slice(0, -1)
      : value;
  }
  return value.replace(/[/\\]+$/, '');
}

/** 判断输入是否为回到工作区根目录的复位写法。 */
export function isWorkspaceResetInput(trimmed: string): boolean {
  if (trimmed === '') return true;
  if (/^\/+$/.test(trimmed)) return true;
  if (trimmed === '.' || trimmed === './' || trimmed === '.\\') return true;
  return /^\.(?:\/+\.?)*\/?$/.test(trimmed);
}

/** 构造参数校验失败错误（`INVALID_ARGS`）。 */
function invalidArgsError(message: string): HarnessError {
  return new HarnessError(message, CHANGE_WORKDIR_ERROR_CODES.INVALID_ARGS);
}

/** 构造目录不存在或非目录错误（`WORKING_DIRECTORY_NOT_FOUND`）。 */
function notFoundError(rawPath: string): HarnessError {
  return new HarnessError(
    `change_workdir: directory does not exist or is not a directory: ${JSON.stringify(rawPath)}`,
    CHANGE_WORKDIR_ERROR_CODES.WORKING_DIRECTORY_NOT_FOUND,
  );
}

/** 构造工作区根目录不可用错误（`WORKING_DIRECTORY_UNAVAILABLE`）。 */
function unavailableError(workspaceRoot: string): HarnessError {
  return new HarnessError(
    `change_workdir: workspace root is unavailable: ${JSON.stringify(workspaceRoot)}`,
    CHANGE_WORKDIR_ERROR_CODES.WORKING_DIRECTORY_UNAVAILABLE,
  );
}

/** 解析工作区根目录为规范绝对路径，并确认其为可用目录。 */
async function resolveWorkspaceRoot(
  workspaceRoot: string,
  fs: ChangeWorkdirFsLike | undefined,
  signal: AbortSignal | undefined,
): Promise<{ target: unknown; path: string }> {
  if (fs !== undefined) {
    try {
      const target = await fs.resolve(workspaceRoot, signal !== undefined ? { signal } : undefined);
      const info = await fs.stat(target, signal);
      signal?.throwIfAborted();
      if (info?.type !== 'directory') throw unavailableError(workspaceRoot);
      return { target, path: fs.processPath(target) };
    } catch (error) {
      if (error instanceof HarnessError) throw error;
      if (signal?.aborted) throw error;
      throw unavailableError(workspaceRoot);
    }
  }
  try {
    const info = await stat(workspaceRoot);
    if (!info.isDirectory()) throw unavailableError(workspaceRoot);
    return { target: undefined, path: await realpath(workspaceRoot) };
  } catch (error) {
    if (error instanceof HarnessError) throw error;
    throw unavailableError(workspaceRoot);
  }
}

/** 尝试把指定输入解析为规范目录路径；不存在或非目录时返回 `undefined`。 */
async function tryInspectDirectory(
  candidateInput: string,
  baseCwd: string,
  fs: ChangeWorkdirFsLike | undefined,
  signal: AbortSignal | undefined,
): Promise<{ target: unknown; path: string } | undefined> {
  if (fs !== undefined) {
    try {
      const target = await fs.resolve(candidateInput, {
        cwd: baseCwd,
        ...(signal !== undefined ? { signal } : {}),
      });
      const info = await fs.stat(target, signal);
      signal?.throwIfAborted();
      if (info?.type !== 'directory') return undefined;
      return { target, path: fs.processPath(target) };
    } catch (error) {
      if (signal?.aborted) throw error;
      return undefined;
    }
  }
  const resolved = resolve(baseCwd, candidateInput);
  try {
    const info = await stat(resolved);
    if (!info.isDirectory()) return undefined;
    return { target: undefined, path: await realpath(resolved) };
  } catch {
    return undefined;
  }
}

/** 判断规范目标是否位于规范工作区根目录之内。 */
function targetWithinWorkspace(
  fs: ChangeWorkdirFsLike | undefined,
  workspace: { target: unknown; path: string },
  candidate: { target: unknown; path: string },
): boolean {
  if (fs !== undefined && typeof fs.contains === 'function') {
    return fs.contains(workspace.target, candidate.target);
  }
  return isWithinDirectory(workspace.path, candidate.path);
}

/**
 * 解析并校验 `change_workdir` 的 `path` 参数，返回目标目录与工作区根的规范绝对路径。
 * @param rawPath - 模型传入的 `path` 参数。
 * @param workspaceRoot - 会话初始工作区根目录（`session.header.cwd ?? defaultDirectory`）。
 * @param options - 可选宿主 `fs` 服务与中止信号。
 */
export async function resolveWorkspaceTarget(
  rawPath: unknown,
  workspaceRoot: string,
  options: { readonly fs?: ChangeWorkdirFsLike; readonly signal?: AbortSignal } = {},
): Promise<ResolvedWorkspaceTarget> {
  const { fs, signal } = options;
  signal?.throwIfAborted();

  if (rawPath !== undefined && typeof rawPath !== 'string') {
    throw invalidArgsError('change_workdir: path must be a string when provided');
  }
  if (rawPath !== undefined && rawPath.includes('\0')) {
    throw invalidArgsError('change_workdir: path must not contain NUL bytes');
  }

  const workspace = await resolveWorkspaceRoot(workspaceRoot, fs, signal);
  const trimmed = rawPath?.trim() ?? '';

  if (isWorkspaceResetInput(trimmed)) {
    return { targetPath: workspace.path, workspacePath: workspace.path };
  }

  // 带前导 `/` 的路径优先判断是否原本就在工作区内；否则剥离前导 `/` 按工作区相对子路径解析。
  if (trimmed.startsWith('/')) {
    const directLexical = resolve(workspace.path, trimmed);
    if (isWithinDirectory(workspace.path, directLexical)) {
      const direct = await tryInspectDirectory(trimmed, workspace.path, fs, signal);
      if (direct === undefined) throw notFoundError(trimmed);
      if (!targetWithinWorkspace(fs, workspace, direct)) {
        throw invalidArgsError(
          `change_workdir: path ${JSON.stringify(trimmed)} resolves outside the workspace root`,
        );
      }
      return { targetPath: direct.path, workspacePath: workspace.path };
    }

    const stripped = trimmed.replace(/^\/+/, '');
    if (isWorkspaceResetInput(stripped)) {
      return { targetPath: workspace.path, workspacePath: workspace.path };
    }
    const relativeLexical = resolve(workspace.path, stripped);
    if (!isWithinDirectory(workspace.path, relativeLexical)) {
      throw invalidArgsError(
        `change_workdir: path ${JSON.stringify(trimmed)} must be a subdirectory of the workspace root`,
      );
    }
    const nested = await tryInspectDirectory(stripped, workspace.path, fs, signal);
    if (nested !== undefined) {
      if (!targetWithinWorkspace(fs, workspace, nested)) {
        throw invalidArgsError(
          `change_workdir: path ${JSON.stringify(trimmed)} resolves outside the workspace root`,
        );
      }
      return { targetPath: nested.path, workspacePath: workspace.path };
    }
    // 若对应真实 OS 绝对路径位于工作区外，显式按越界拒绝。
    const directOutside = await tryInspectDirectory(trimmed, workspace.path, fs, signal);
    if (directOutside !== undefined && !targetWithinWorkspace(fs, workspace, directOutside)) {
      throw invalidArgsError(
        `change_workdir: path ${JSON.stringify(trimmed)} must be a subdirectory of the workspace root`,
      );
    }
    throw notFoundError(trimmed);
  }

  // 非 `/` 开头（普通相对路径或 Windows 盘符绝对路径）：先做词法边界拦截，再查真实目录与符号链接边界。
  const lexicalTarget = resolve(workspace.path, trimmed);
  if (!isWithinDirectory(workspace.path, lexicalTarget)) {
    throw invalidArgsError(
      `change_workdir: path ${JSON.stringify(trimmed)} must be a subdirectory of the workspace root`,
    );
  }

  const candidate = await tryInspectDirectory(trimmed, workspace.path, fs, signal);
  if (candidate === undefined) {
    throw notFoundError(trimmed);
  }
  if (!targetWithinWorkspace(fs, workspace, candidate)) {
    throw invalidArgsError(
      `change_workdir: path ${JSON.stringify(trimmed)} resolves outside the workspace root`,
    );
  }

  return { targetPath: candidate.path, workspacePath: workspace.path };
}
