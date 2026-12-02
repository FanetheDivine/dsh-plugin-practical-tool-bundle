/**
 * 打包引擎校验：定位 dsh-bash-native、核对 engine.lock.json、试启动引擎。
 * 失败返回原因而不抛异常，供替换行决定是否隐藏 pwsh。
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** 一次引擎判定。 */
export interface EngineProbe {
  /** 锁文件、大小、哈希与启动探针全部通过。 */
  readonly ready: boolean;
  /** 打包引擎的绝对路径，失败时也可能提供。 */
  readonly enginePath?: string;
  /** 失败原因。 */
  readonly reason?: string;
}

/** 探针的 I/O 与进程接缝，单元测试可替换。 */
export interface ProbeIo {
  /** 解析 dsh-bash-native/package.json 的绝对路径。 */
  resolvePackageJson(): string;
  /** 读取文本文件；失败时抛异常。 */
  readText(path: string): string;
  /** 读取文件大小；文件不存在时返回 undefined。 */
  statSize(path: string): number | undefined;
  /** 计算文件 sha256。 */
  sha256(path: string): string;
  /** 运行引擎；返回退出码与输出。 */
  run(path: string): { status: number | null; stdout: string; stderr: string; error?: string };
}

/** 引擎锁文件中本探针读取的字段。 */
interface ArtifactLock {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
}

/** 生产环境的文件与进程实现。 */
const nodeIo: ProbeIo = {
  resolvePackageJson: () => createRequire(import.meta.url).resolve('dsh-bash-native/package.json'),
  readText: (path) => readFileSync(path, 'utf8'),
  statSize: (path) => {
    try {
      const stats = statSync(path);
      return stats.isFile() ? stats.size : undefined;
    } catch {
      return undefined;
    }
  },
  sha256: (path) => createHash('sha256').update(readFileSync(path)).digest('hex'),
  run: (path) => {
    try {
      const result = spawnSync(path, ['--version'], {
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

/** 读取并校验锁文件里的 artifact 记录。 */
function readArtifact(lock: unknown): ArtifactLock | undefined {
  if (typeof lock !== 'object' || lock === null) return undefined;
  const artifact = (lock as { artifact?: unknown }).artifact;
  if (typeof artifact !== 'object' || artifact === null) return undefined;
  const { path, sha256, bytes } = artifact as Record<string, unknown>;
  if (typeof path !== 'string' || path.length === 0) return undefined;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return undefined;
  if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes <= 0) return undefined;
  return { path, sha256, bytes };
}

/** 把异常收敛为一行文本。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 判定打包引擎是否可用。
 * @param io - 文件与进程接缝。
 * @param platform - 运行平台；非 Windows 直接不可用。
 * @returns 判定结果；失败时 reason 非空。
 */
export function probeBashEngine(
  io: ProbeIo = nodeIo,
  platform: NodeJS.Platform = process.platform,
): EngineProbe {
  if (platform !== 'win32')
    return { ready: false, reason: `platform '${platform}' is not supported` };

  let packageRoot: string;
  try {
    packageRoot = dirname(io.resolvePackageJson());
  } catch (error) {
    return { ready: false, reason: `cannot resolve dsh-bash-native: ${messageOf(error)}` };
  }

  const lockPath = join(packageRoot, 'engine.lock.json');
  let lock: unknown;
  try {
    lock = JSON.parse(io.readText(lockPath));
  } catch (error) {
    return {
      ready: false,
      enginePath: lockPath,
      reason: `cannot read engine.lock.json: ${messageOf(error)}`,
    };
  }

  const artifact = readArtifact(lock);
  if (artifact === undefined) {
    return {
      ready: false,
      enginePath: lockPath,
      reason: 'engine.lock.json carries no usable artifact record',
    };
  }

  const enginePath = join(packageRoot, artifact.path);
  const size = io.statSize(enginePath);
  if (size === undefined) {
    return { ready: false, enginePath, reason: 'the packaged engine is missing' };
  }
  if (size !== artifact.bytes) {
    return {
      ready: false,
      enginePath,
      reason: `the packaged engine is ${size} bytes; engine.lock.json records ${artifact.bytes}`,
    };
  }

  let digest: string;
  try {
    digest = io.sha256(enginePath);
  } catch (error) {
    return {
      ready: false,
      enginePath,
      reason: `cannot hash the packaged engine: ${messageOf(error)}`,
    };
  }
  if (digest !== artifact.sha256) {
    return {
      ready: false,
      enginePath,
      reason: `the packaged engine hashes to ${digest}; engine.lock.json records ${artifact.sha256}`,
    };
  }

  const run = io.run(enginePath);
  if (run.error !== undefined) {
    return { ready: false, enginePath, reason: `the engine could not be run: ${run.error}` };
  }
  if (run.status !== 0) {
    return {
      ready: false,
      enginePath,
      reason: `the engine exited with status ${String(run.status)}`,
    };
  }
  if (`${run.stdout}${run.stderr}`.trim() === '') {
    return { ready: false, enginePath, reason: 'the engine printed no version output' };
  }
  return { ready: true, enginePath };
}
