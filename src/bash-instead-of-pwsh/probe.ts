/**
 * 本机 Git Bash 探测与校验：按优先级发现用户电脑安装的 Git for Windows `bash.exe`，
 * 排除 WSL 与 rubash shim，并用 `--version` 验证其为真实 MSYS2 GNU Bash。
 */

import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { win32 } from 'node:path';

/** 允许通过环境变量覆盖本机 Git Bash 路径的变量名。 */
export const GIT_BASH_ENV_KEY = 'DSH_GIT_BASH_PATH';

/** Git Bash 发现来源。 */
export type GitBashSource = 'config' | 'env' | 'registry' | 'path-git' | 'common-path';

/** 一次本机 Git Bash 探测结果。 */
export interface GitBashProbe {
  /** 找到并通过校验的真实 Git Bash。 */
  readonly ready: boolean;
  /** 命中的可执行文件绝对路径；显式路径校验失败时也保留用于告警。 */
  readonly bashPath?: string;
  /** 命中的发现来源。 */
  readonly source?: GitBashSource;
  /** `--version` 首行版本文本。 */
  readonly version?: string;
  /** 失败原因。 */
  readonly reason?: string;
}

/** 探针运行选项。 */
export interface ProbeOptions {
  /** 插件配置显式指定的路径。 */
  readonly bashPath?: string | undefined;
  /** 环境变量字典（默认读取 `process.env`）。 */
  readonly env?: NodeJS.ProcessEnv | undefined;
}

/** 探针的 I/O 与进程接缝，单元测试可替换。 */
export interface ProbeIo {
  /** 判断路径是否为存在的普通文件。 */
  isFile(filePath: string): boolean;
  /** 从 Windows 注册表读取 GitForWindows 的 InstallPath 列表。 */
  readRegistryInstallPaths(): readonly string[];
  /** 在 PATH 中查找全部 `git.exe` 路径。 */
  findGitOnPath(env: NodeJS.ProcessEnv): readonly string[];
  /** 运行 `<bashPath> --version` 并返回退出码与输出。 */
  runVersion(bashPath: string): {
    status: number | null;
    stdout: string;
    stderr: string;
    error?: string;
  };
}

/** 单个候选可执行文件及其发现来源。 */
interface Candidate {
  readonly path: string;
  readonly source: GitBashSource;
}

/** 识别应排除的非 Git Bash 路径（WSL 与遗留 dsh-bash-native shim）。 */
const EXCLUDED_PATH_PATTERNS = [
  /[\\/]windows[\\/]system32[\\/]bash\.exe$/i,
  /[\\/]windows[\\/]syswow64[\\/]bash\.exe$/i,
  /[\\/]microsoft[\\/]windowsapps[\\/]bash\.exe$/i,
  /[\\/]dsh-bash-native[\\/]/i,
];

/** 匹配注册表 `reg.exe query` 输出的 InstallPath 行。 */
const REG_INSTALL_PATH_PATTERN = /^\s*InstallPath\s+REG_(?:SZ|EXPAND_SZ)\s+(.+?)\s*$/im;

/** 查询 Git for Windows 安装路径的注册表键列表。 */
const GIT_REGISTRY_KEYS = [
  'HKLM\\SOFTWARE\\GitForWindows',
  'HKCU\\SOFTWARE\\GitForWindows',
  'HKLM\\SOFTWARE\\WOW6432Node\\GitForWindows',
] as const;

/** 解析单个环境变量值（Windows 下大小写不敏感）。 */
function envValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  if (env[key] !== undefined) return env[key];
  const lower = key.toLowerCase();
  for (const [entryKey, value] of Object.entries(env)) {
    if (entryKey.toLowerCase() === lower) return value;
  }
  return undefined;
}

/** 归一化路径用于去重比较。 */
function pathKey(filePath: string): string {
  return filePath.replaceAll('/', '\\').toLowerCase();
}

/** 判断路径是否属于应排除的 WSL 或 rubash shim。 */
export function isExcludedBashPath(filePath: string): boolean {
  return EXCLUDED_PATH_PATTERNS.some((pattern) => pattern.test(filePath));
}

/** 由 Git 安装根目录推导候选 `bash.exe` 路径（优先 `bin\bash.exe`，保证带 `/mingw64/bin` 与 `/usr/bin`）。 */
export function bashCandidatesFromInstallRoot(installRoot: string): string[] {
  const trimmed = installRoot.trim().replace(/[\\/]+$/, '');
  if (trimmed === '') return [];
  return [win32.join(trimmed, 'bin', 'bash.exe'), win32.join(trimmed, 'usr', 'bin', 'bash.exe')];
}

/** 由 `git.exe` 路径推导其所属 Git for Windows 安装根目录。 */
export function installRootFromGitExe(gitExePath: string): string | undefined {
  const normalized = gitExePath.trim().replaceAll('/', '\\');
  if (normalized === '') return undefined;
  const parent = win32.dirname(normalized);
  const lowerParent = parent.toLowerCase();
  if (
    lowerParent.endsWith('\\mingw64\\bin') ||
    lowerParent.endsWith('\\mingw32\\bin') ||
    lowerParent.endsWith('\\usr\\bin')
  ) {
    return win32.dirname(win32.dirname(parent));
  }
  if (lowerParent.endsWith('\\cmd') || lowerParent.endsWith('\\bin')) {
    return win32.dirname(parent);
  }
  return undefined;
}

/** 校验 `--version` 输出是否为真实 Git for Windows（MSYS2）GNU Bash。 */
export function validateGitBashVersionOutput(
  stdout: string,
  stderr: string,
): { ok: true; version: string } | { ok: false; reason: string } {
  const combined = `${stdout}\n${stderr}`;
  const firstLine = combined
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (firstLine === undefined) {
    return { ok: false, reason: 'bash --version produced no output' };
  }
  if (
    /native Windows build without an MSYS runtime/i.test(combined) ||
    /\brubash\b/i.test(combined)
  ) {
    return { ok: false, reason: 'executable is rubash, not Git Bash' };
  }
  if (!/GNU bash/i.test(firstLine)) {
    return { ok: false, reason: `unexpected bash --version output: ${firstLine}` };
  }
  if (!/(?:msys|mingw|cygwin)/i.test(combined)) {
    return { ok: false, reason: `bash is not an MSYS/Git Bash build: ${firstLine}` };
  }
  return { ok: true, version: firstLine };
}

/** 生产环境的文件、注册表与进程探针实现。 */
const nodeIo: ProbeIo = {
  isFile: (filePath) => {
    try {
      return statSync(filePath).isFile();
    } catch {
      return false;
    }
  },
  readRegistryInstallPaths: () => {
    const roots: string[] = [];
    for (const key of GIT_REGISTRY_KEYS) {
      try {
        const result = spawnSync('reg.exe', ['query', key, '/v', 'InstallPath'], {
          encoding: 'utf8',
          timeout: 5_000,
          windowsHide: true,
        });
        if (result.status !== 0) continue;
        const match = REG_INSTALL_PATH_PATTERN.exec(result.stdout ?? '');
        if (match?.[1] !== undefined && match[1].trim() !== '') {
          roots.push(match[1].trim());
        }
      } catch {
        // 无法调用 reg.exe 时跳过注册表来源。
      }
    }
    return roots;
  },
  findGitOnPath: (env) => {
    const rawPath = envValue(env, 'PATH') ?? '';
    const hits: string[] = [];
    for (const segment of rawPath.split(';')) {
      const dir = segment.trim().replace(/^"|"$/g, '');
      if (dir === '') continue;
      const candidate = win32.resolve(dir, 'git.exe');
      try {
        if (statSync(candidate).isFile()) hits.push(candidate);
      } catch {
        // 目录不存在或不含 git.exe。
      }
    }
    return hits;
  },
  runVersion: (bashPath) => {
    try {
      const result = spawnSync(bashPath, ['--version'], {
        encoding: 'utf8',
        timeout: 10_000,
        windowsHide: true,
      });
      return {
        status: result.status,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        ...(result.error === undefined ? {} : { error: result.error.message }),
      };
    } catch (error) {
      return { status: null, stdout: '', stderr: '', error: String(error) };
    }
  },
};

/** 收集常见 Git for Windows 安装根目录。 */
function commonInstallRoots(env: NodeJS.ProcessEnv): string[] {
  const roots: string[] = [];
  const programFiles = envValue(env, 'ProgramFiles') ?? 'C:\\Program Files';
  const programFilesX86 = envValue(env, 'ProgramFiles(x86)') ?? 'C:\\Program Files (x86)';
  const localAppData = envValue(env, 'LOCALAPPDATA');
  const userProfile = envValue(env, 'USERPROFILE');

  roots.push(win32.join(programFiles, 'Git'));
  roots.push(win32.join(programFilesX86, 'Git'));
  if (localAppData !== undefined && localAppData !== '') {
    roots.push(win32.join(localAppData, 'Programs', 'Git'));
  }
  if (userProfile !== undefined && userProfile !== '') {
    roots.push(win32.join(userProfile, 'scoop', 'apps', 'git', 'current'));
  }
  return roots;
}

/** 验证单个候选可执行文件是否为可用的 Git Bash。 */
function verifyCandidate(candidate: Candidate, io: ProbeIo): GitBashProbe {
  if (isExcludedBashPath(candidate.path)) {
    return {
      ready: false,
      bashPath: candidate.path,
      source: candidate.source,
      reason: 'excluded non-Git Bash executable (WSL or shim)',
    };
  }
  if (!io.isFile(candidate.path)) {
    return {
      ready: false,
      bashPath: candidate.path,
      source: candidate.source,
      reason: 'Git Bash executable does not exist',
    };
  }
  const run = io.runVersion(candidate.path);
  if (run.error !== undefined) {
    return {
      ready: false,
      bashPath: candidate.path,
      source: candidate.source,
      reason: `Git Bash could not be run: ${run.error}`,
    };
  }
  if (run.status !== 0) {
    return {
      ready: false,
      bashPath: candidate.path,
      source: candidate.source,
      reason: `Git Bash exited with status ${String(run.status)}`,
    };
  }
  const verdict = validateGitBashVersionOutput(run.stdout, run.stderr);
  if (!verdict.ok) {
    return {
      ready: false,
      bashPath: candidate.path,
      source: candidate.source,
      reason: verdict.reason,
    };
  }
  return {
    ready: true,
    bashPath: candidate.path,
    source: candidate.source,
    version: verdict.version,
  };
}

/**
 * 探测用户电脑上已安装的真实 Git Bash。
 * 优先级：插件配置 `bashPath` -> 环境变量 `DSH_GIT_BASH_PATH` -> 注册表 -> PATH `git.exe` -> 常见目录。
 * 显式指定路径无效时直接返回失败，不静默回退到其他路径。
 * @param io - 文件、注册表与进程接缝。
 * @param platform - 运行平台；非 Windows 直接不可用。
 * @param options - 可选显式路径与环境变量。
 * @returns 探测结果。
 */
export function probeGitBash(
  io: ProbeIo = nodeIo,
  platform: NodeJS.Platform = process.platform,
  options: ProbeOptions = {},
): GitBashProbe {
  if (platform !== 'win32') {
    return { ready: false, reason: `platform '${platform}' is not supported` };
  }

  const env = options.env ?? process.env;
  const configured = options.bashPath?.trim() ?? '';
  if (configured !== '') {
    return verifyCandidate({ path: configured, source: 'config' }, io);
  }

  const fromEnv = envValue(env, GIT_BASH_ENV_KEY)?.trim() ?? '';
  if (fromEnv !== '') {
    return verifyCandidate({ path: fromEnv, source: 'env' }, io);
  }

  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  const push = (filePath: string, source: GitBashSource): void => {
    const key = pathKey(filePath);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ path: filePath, source });
  };

  for (const root of io.readRegistryInstallPaths()) {
    for (const candidate of bashCandidatesFromInstallRoot(root)) push(candidate, 'registry');
  }
  for (const gitExe of io.findGitOnPath(env)) {
    const root = installRootFromGitExe(gitExe);
    if (root === undefined) continue;
    for (const candidate of bashCandidatesFromInstallRoot(root)) push(candidate, 'path-git');
  }
  for (const root of commonInstallRoots(env)) {
    for (const candidate of bashCandidatesFromInstallRoot(root)) push(candidate, 'common-path');
  }

  const rejections: string[] = [];
  for (const candidate of candidates) {
    const probe = verifyCandidate(candidate, io);
    if (probe.ready) return probe;
    if (io.isFile(candidate.path) && probe.reason !== undefined) {
      rejections.push(`${candidate.path} (${probe.reason})`);
    }
  }

  const detail =
    rejections.length > 0
      ? `no valid Git Bash found; rejected: ${rejections.join('; ')}`
      : 'Git for Windows (Git Bash) was not found on this machine; install Git for Windows or set bashPath / DSH_GIT_BASH_PATH';
  return { ready: false, reason: detail };
}
