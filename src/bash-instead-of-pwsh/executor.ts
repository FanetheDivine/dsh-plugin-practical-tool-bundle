/**
 * 本机 Git Bash 执行器构造器：继承宿主 `@deepseek-ai/dsh-bash-local` 的 `LocalBashExecutor`，
 * 将每条命令通过 `[gitBashPath, '-c', spec.command]` 交给用户本机 Git Bash 执行。
 * 复用宿主超时、后台任务、输出截断落盘、中止清理与受管 `$DSH_*` 环境变量契约，
 * 并在缺少有效 UTF-8 区域设置时补充 `LANG=C.UTF-8`。
 */

import { type GitBashEnvMap, resolveGitBashUtf8Env } from '../git-bash-utf8.ts';

/** 传给宿主 `executeArgv` 的命令执行规格最小契约。 */
export interface GitBashCommandSpecLike {
  readonly command: string;
  readonly env?: Record<string, string | undefined>;
  readonly dshEnv?: GitBashEnvMap;
}

/** 宿主 `LocalBashExecutor` 构造函数的最小契约。 */
export interface LocalBashExecutorBase {
  executeArgv(spec: GitBashCommandSpecLike, argv: readonly string[]): Promise<unknown>;
}

/** 宿主 `LocalBashExecutor` 类构造器类型。 */
export interface LocalBashExecutorCtor {
  new (ctx: unknown, config: unknown): LocalBashExecutorBase;
  readonly inject?: readonly string[];
  readonly Config?: unknown;
}

/** `createGitBashExecutor` 的可选环境注入选项。 */
export interface GitBashExecutorOptions {
  readonly platform?: NodeJS.Platform;
  readonly baseEnv?: GitBashEnvMap;
}

/**
 * 基于宿主 `LocalBashExecutor` 构造绑定到指定本机 Git Bash 路径的 Cordis 类插件。
 * @param LocalBashExecutor - 宿主 `@deepseek-ai/dsh-bash-local` 导出的类。
 * @param bashPath - 已验证的本机 Git Bash 可执行文件路径。
 * @param options - 可选平台与基础环境覆盖（用于单元测试）。
 * @returns 注册 `ctx.shell` 服务的类插件。
 */
export function createGitBashExecutor(
  LocalBashExecutor: LocalBashExecutorCtor,
  bashPath: string,
  options: GitBashExecutorOptions = {},
): LocalBashExecutorCtor {
  const platform = options.platform ?? process.platform;

  return class GitBashExecutor extends LocalBashExecutor {
    /** 仅依赖 `subprocess`，不启用 `windows-acl` 沙箱（由外层门禁限定仅在 `danger-full-access` 挂载）。 */
    static override readonly inject = LocalBashExecutor.inject ?? ['subprocess'];
    /** 复用宿主执行器的超时与输出预算配置 Schema。 */
    static override readonly Config = LocalBashExecutor.Config;

    /** 不声明文件沙箱模式，由 `bash-instead-of-pwsh` 在 `danger-full-access` 会话下按需挂载。 */
    get sandboxMode(): undefined {
      return undefined;
    }

    /** 使用本机 Git Bash 执行命令；保留 `LocalBashExecutor.executeArgv` 全部超时、后台与落盘契约。 */
    async execute(spec: GitBashCommandSpecLike): Promise<unknown> {
      const nextEnv = resolveGitBashUtf8Env({
        platform,
        explicitEnv: spec.env,
        dshEnv: spec.dshEnv,
        baseEnv: options.baseEnv ?? process.env,
      });
      const nextSpec: GitBashCommandSpecLike =
        nextEnv === undefined || nextEnv === spec.env ? spec : { ...spec, env: nextEnv };
      return this.executeArgv(nextSpec, [bashPath, '-c', spec.command]);
    }
  };
}
