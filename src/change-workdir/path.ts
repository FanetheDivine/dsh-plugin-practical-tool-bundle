/**
 * 工作区路径解析与边界校验：
 * 仅在省略或传空串/空白串时复位至 `workspaceRoot`；
 * 其余输入先尝试解析为绝对路径（Windows 盘符、UNC、MSYS `/c/...` 与 POSIX 绝对路径），
 * 再尝试基于当前 `workingDirectory` 解析为相对路径（正/反斜杠、`.`、`..`），
 * 均不符合要求或超出 `workspaceRoot` 时报错。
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
  /** 调用前会话当前工作目录的规范绝对路径，无效或越界时回退为工作区根目录。 */
  readonly currentPath: string;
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

/** 判断输入是否为回到工作区根目录的复位写法（仅省略、`undefined`、空串与空白串）。 */
export function isWorkspaceResetInput(trimmed: string): boolean {
  return trimmed === '';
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

/** 将各类绝对路径写法规范化；非绝对路径返回 `undefined`。 */
function toAbsoluteCandidate(trimmed: string, workspacePath: string): string | undefined {
  const isWindowsWorkspace = process.platform === 'win32' || /^[A-Za-z]:[/\\]/.test(workspacePath);
  if (isWindowsWorkspace) {
    const slashNormalized = trimmed.replace(/\\/g, '/');
    const msysMatch = /^\/([A-Za-z])(?:\/(.*))?$/.exec(slashNormalized);
    if (msysMatch !== null) {
      const drive = msysMatch[1]?.toUpperCase() ?? '';
      const rest = msysMatch[2] ?? '';
      return `${drive}:/${rest}`.replace(/\//g, sep);
    }
  }
  if (trimmed.startsWith('\\\\') || /^[A-Za-z]:/.test(trimmed)) {
    return trimmed.replace(/[/\\]/g, sep);
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || isAbsolute(trimmed)) {
    return process.platform === 'win32' ? trimmed.replace(/\//g, sep) : trimmed.replace(/\\/g, '/');
  }
  return undefined;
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
 * 尝试将输入按绝对路径解析并校验边界；非绝对路径语法时返回 `{ kind: 'not-absolute' }`。
 */
async function tryResolveAbsoluteTarget(
  trimmed: string,
  workspace: { target: unknown; path: string },
  fs: ChangeWorkdirFsLike | undefined,
  signal: AbortSignal | undefined,
): Promise<
  | { readonly kind: 'ok'; readonly path: string }
  | { readonly kind: 'not-absolute' }
  | { readonly kind: 'error'; readonly error: HarnessError }
> {
  const absCandidate = toAbsoluteCandidate(trimmed, workspace.path);
  if (absCandidate === undefined) return { kind: 'not-absolute' };

  const lexicalTarget = resolve(workspace.path, absCandidate);
  if (!isWithinDirectory(workspace.path, lexicalTarget)) {
    return { kind: 'error', error: outOfWorkspaceError(workspace.path) };
  }
  const candidate = await tryInspectDirectory(absCandidate, workspace.path, fs, signal);
  if (candidate === undefined) {
    return { kind: 'error', error: notFoundError(trimmed, workspace.path) };
  }
  if (!targetWithinWorkspace(fs, workspace, candidate)) {
    return { kind: 'error', error: outOfWorkspaceError(workspace.path) };
  }
  return { kind: 'ok', path: candidate.path };
}

/**
 * 尝试将输入基于当前 `workingDirectory` 按相对路径解析并校验工作区边界。
 */
async function tryResolveRelativeTarget(
  trimmed: string,
  relativeBase: string,
  workspace: { target: unknown; path: string },
  fs: ChangeWorkdirFsLike | undefined,
  signal: AbortSignal | undefined,
): Promise<
  | { readonly kind: 'ok'; readonly path: string }
  | { readonly kind: 'error'; readonly error: HarnessError }
> {
  const normalizedRelative = process.platform === 'win32' ? trimmed : trimmed.replace(/\\/g, '/');
  const lexicalTarget = resolve(relativeBase, normalizedRelative);
  if (!isWithinDirectory(workspace.path, lexicalTarget)) {
    return { kind: 'error', error: outOfWorkspaceError(workspace.path) };
  }
  const candidate = await tryInspectDirectory(normalizedRelative, relativeBase, fs, signal);
  if (candidate === undefined) {
    return { kind: 'error', error: notFoundError(trimmed, workspace.path) };
  }
  if (!targetWithinWorkspace(fs, workspace, candidate)) {
    return { kind: 'error', error: outOfWorkspaceError(workspace.path) };
  }
  return { kind: 'ok', path: candidate.path };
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
  const currentPath = await resolveRelativeBase(currentDirectory, workspace, fs, signal);
  const trimmed = rawPath?.trim() ?? '';

  if (isWorkspaceResetInput(trimmed)) {
    return { targetPath: workspace.path, workspacePath: workspace.path, currentPath };
  }

  // 1. 先尝试解析为绝对路径
  const absoluteResult = await tryResolveAbsoluteTarget(trimmed, workspace, fs, signal);
  if (absoluteResult.kind === 'ok') {
    return { targetPath: absoluteResult.path, workspacePath: workspace.path, currentPath };
  }

  // 2. 再尝试基于当前 workingDirectory 解析为相对路径
  const relativeResult = await tryResolveRelativeTarget(
    trimmed,
    currentPath,
    workspace,
    fs,
    signal,
  );
  if (relativeResult.kind === 'ok') {
    return { targetPath: relativeResult.path, workspacePath: workspace.path, currentPath };
  }

  // 3. 均不符合要求时抛出错误（优先保留明确的绝对路径越界/缺失原因）
  if (absoluteResult.kind === 'error') {
    throw absoluteResult.error;
  }
  throw relativeResult.error;
}
