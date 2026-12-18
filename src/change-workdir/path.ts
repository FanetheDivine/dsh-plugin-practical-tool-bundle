/**
 * 工作区路径解析与边界校验：
 * 接受多种风格路径（正/反斜杠、混合分隔符、MSYS `/c/...`、Windows/POSIX 绝对路径与工作区前导 `/` 子路径）；
 * 绝对路径直接校验，相对路径基于当前 `workingDirectory` 解析，且目标必须为 `workspaceRoot` 或其子文件夹。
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

/** 判断输入是否为回到工作区根目录的复位写法（省略、空白或纯斜杠）。 */
export function isWorkspaceResetInput(trimmed: string): boolean {
  if (trimmed === '') return true;
  return /^[/\\]+$/.test(trimmed);
}

/** 构造参数格式错误（`INVALID_ARGS`）。 */
function invalidArgsError(message: string): HarnessError {
  return new HarnessError(message, CHANGE_WORKDIR_ERROR_CODES.INVALID_ARGS);
}

/** 构造目标越界错误（`INVALID_ARGS`），明确提示 `workspaceRoot` 与合法范围。 */
function outOfWorkspaceError(workspacePath: string): HarnessError {
  return new HarnessError(
    `The workspace root is ${workspacePath}. New working directory must be the workspace root or a subdirectory within it.`,
    CHANGE_WORKDIR_ERROR_CODES.INVALID_ARGS,
  );
}

/** 构造目录不存在或非目录错误（`WORKING_DIRECTORY_NOT_FOUND`）。 */
function notFoundError(rawPath: string, workspacePath: string): HarnessError {
  return new HarnessError(
    `The workspace root is ${workspacePath}. New working directory must be an existing directory within the workspace root (got ${JSON.stringify(rawPath)}).`,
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

/** 把 MSYS `/c/...` 形式转换为 Windows `C:/...`；非 MSYS 形式返回 `undefined`。 */
function toWindowsDrivePath(value: string, workspacePath: string): string | undefined {
  const isWindowsWorkspace = process.platform === 'win32' || /^[A-Za-z]:[/\\]/.test(workspacePath);
  if (!isWindowsWorkspace) return undefined;
  const slashNormalized = value.replace(/\\/g, '/');
  const match = /^\/([A-Za-z])(?:\/(.*))?$/.exec(slashNormalized);
  if (match === null) return undefined;
  const drive = match[1]?.toUpperCase() ?? '';
  const rest = match[2] ?? '';
  return `${drive}:/${rest}`;
}

/** 解析当前会话工作目录基准（必须位于工作区之内，否则回退工作区根目录）。 */
async function resolveRelativeBase(
  currentDirectory: string | undefined,
  workspace: { target: unknown; path: string },
  fs: ChangeWorkdirFsLike | undefined,
  signal: AbortSignal | undefined,
): Promise<string> {
  if (currentDirectory === undefined || currentDirectory.trim() === '') {
    return workspace.path;
  }
  const inspected = await tryInspectDirectory(currentDirectory, workspace.path, fs, signal);
  if (inspected === undefined || !targetWithinWorkspace(fs, workspace, inspected)) {
    return workspace.path;
  }
  return inspected.path;
}

/**
 * 解析并校验 `change_workdir` 的 `path` 参数，返回目标目录与工作区根的规范绝对路径。
 * @param rawPath - 模型传入的 `path` 参数。
 * @param workspaceRoot - 会话初始工作区根目录（`session.header.cwd ?? defaultDirectory`）。
 * @param options - 当前会话工作目录基准、可选宿主 `fs` 服务与中止信号。
 */
export async function resolveWorkspaceTarget(
  rawPath: unknown,
  workspaceRoot: string,
  options: {
    readonly currentDirectory?: string;
    readonly fs?: ChangeWorkdirFsLike;
    readonly signal?: AbortSignal;
  } = {},
): Promise<ResolvedWorkspaceTarget> {
  const { currentDirectory, fs, signal } = options;
  signal?.throwIfAborted();

  if (rawPath !== undefined && typeof rawPath !== 'string') {
    throw invalidArgsError('change_workdir: path must be a string when provided');
  }
  if (rawPath?.includes('\0')) {
    throw invalidArgsError('change_workdir: path must not contain NUL bytes');
  }

  const workspace = await resolveWorkspaceRoot(workspaceRoot, fs, signal);
  const trimmed = rawPath?.trim() ?? '';

  if (isWorkspaceResetInput(trimmed)) {
    return { targetPath: workspace.path, workspacePath: workspace.path };
  }

  // 1. MSYS / Git Bash 风格盘符路径（例如 `/e/Git/repo/src`）
  const msysDrivePath = toWindowsDrivePath(trimmed, workspace.path);
  if (msysDrivePath !== undefined) {
    const lexicalDrive = resolve(workspace.path, msysDrivePath);
    if (isWithinDirectory(workspace.path, lexicalDrive)) {
      const candidate = await tryInspectDirectory(msysDrivePath, workspace.path, fs, signal);
      if (candidate === undefined) throw notFoundError(trimmed, workspace.path);
      if (!targetWithinWorkspace(fs, workspace, candidate)) {
        throw outOfWorkspaceError(workspace.path);
      }
      return { targetPath: candidate.path, workspacePath: workspace.path };
    }
    const stripped = trimmed.replace(/^[/\\]+/, '');
    const nested = await tryInspectDirectory(stripped, workspace.path, fs, signal);
    if (nested !== undefined && targetWithinWorkspace(fs, workspace, nested)) {
      return { targetPath: nested.path, workspacePath: workspace.path };
    }
    throw outOfWorkspaceError(workspace.path);
  }

  // 2. UNC 或 Windows 盘符绝对路径（例如 `E:\repo\src`、`E:/repo/src`）
  if (trimmed.startsWith('\\\\') || /^[A-Za-z]:/.test(trimmed)) {
    const normalizedDrive = trimmed.replace(/\\/g, sep);
    const lexicalTarget = resolve(workspace.path, normalizedDrive);
    if (!isWithinDirectory(workspace.path, lexicalTarget)) {
      throw outOfWorkspaceError(workspace.path);
    }
    const candidate = await tryInspectDirectory(normalizedDrive, workspace.path, fs, signal);
    if (candidate === undefined) throw notFoundError(trimmed, workspace.path);
    if (!targetWithinWorkspace(fs, workspace, candidate)) {
      throw outOfWorkspaceError(workspace.path);
    }
    return { targetPath: candidate.path, workspacePath: workspace.path };
  }

  // 3. 以 `/` 或单个 `\` 开头：优先按 OS 绝对路径判断是否在工作区内，否则尝试剥离前导斜杠作为工作区子路径
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    const slashInput = trimmed.replace(/\\/g, '/');
    const directLexical = resolve(workspace.path, slashInput);
    if (isWithinDirectory(workspace.path, directLexical)) {
      const direct = await tryInspectDirectory(slashInput, workspace.path, fs, signal);
      if (direct === undefined) throw notFoundError(trimmed, workspace.path);
      if (!targetWithinWorkspace(fs, workspace, direct)) {
        throw outOfWorkspaceError(workspace.path);
      }
      return { targetPath: direct.path, workspacePath: workspace.path };
    }

    const stripped = slashInput.replace(/^\/+/, '');
    if (isWorkspaceResetInput(stripped)) {
      return { targetPath: workspace.path, workspacePath: workspace.path };
    }
    const relativeLexical = resolve(workspace.path, stripped);
    if (!isWithinDirectory(workspace.path, relativeLexical)) {
      throw outOfWorkspaceError(workspace.path);
    }
    const nested = await tryInspectDirectory(stripped, workspace.path, fs, signal);
    if (nested !== undefined) {
      if (!targetWithinWorkspace(fs, workspace, nested)) {
        throw outOfWorkspaceError(workspace.path);
      }
      return { targetPath: nested.path, workspacePath: workspace.path };
    }
    const directOutside = await tryInspectDirectory(slashInput, workspace.path, fs, signal);
    if (directOutside !== undefined && !targetWithinWorkspace(fs, workspace, directOutside)) {
      throw outOfWorkspaceError(workspace.path);
    }
    throw notFoundError(trimmed, workspace.path);
  }

  // 4. 相对路径：基于当前 workingDirectory 解析（支持正/反斜杠、`.`、`..` 与混合段）
  const relativeBase = await resolveRelativeBase(currentDirectory, workspace, fs, signal);
  const normalizedRelative = process.platform === 'win32' ? trimmed : trimmed.replace(/\\/g, '/');
  const lexicalTarget = resolve(relativeBase, normalizedRelative);
  if (!isWithinDirectory(workspace.path, lexicalTarget)) {
    throw outOfWorkspaceError(workspace.path);
  }

  const candidate = await tryInspectDirectory(normalizedRelative, relativeBase, fs, signal);
  if (candidate === undefined) {
    throw notFoundError(trimmed, workspace.path);
  }
  if (!targetWithinWorkspace(fs, workspace, candidate)) {
    throw outOfWorkspaceError(workspace.path);
  }

  return { targetPath: candidate.path, workspacePath: workspace.path };
}
