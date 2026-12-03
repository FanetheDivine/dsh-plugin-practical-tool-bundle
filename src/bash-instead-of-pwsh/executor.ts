/**
 * 本机 Git Bash 执行器构造器：继承宿主 `@deepseek-ai/dsh-bash-local` 的 `LocalBashExecutor`，
 * 将每条命令通过 `[gitBashPath, '-c', spec.command]` 交给用户本机 Git Bash 执行。
 * 复用宿主超时、后台任务、输出截断落盘、中止清理与受管 `$DSH_*` 环境变量契约。
 */

/** 宿主 `LocalBashExecutor` 构造函数的最小契约。 */
export interface LocalBashExecutorBase {
  executeArgv(spec: { readonly command: string }, argv: readonly string[]): Promise<unknown>;
}

/** 宿主 `LocalBashExecutor` 类构造器类型。 */
export interface LocalBashExecutorCtor {
  new (ctx: unknown, config: unknown): LocalBashExecutorBase;
  readonly inject?: readonly string[];
  readonly Config?: unknown;
}

/**
 * 基于宿主 `LocalBashExecutor` 构造绑定到指定本机 Git Bash 路径的 Cordis 类插件。
 * @param LocalBashExecutor - 宿主 `@deepseek-ai/dsh-bash-local` 导出的类。
 * @param bashPath - 已验证的本机 Git Bash 可执行文件路径。
 * @returns 注册 `ctx.shell` 服务的类插件。
 */
export function createGitBashExecutor(
  LocalBashExecutor: LocalBashExecutorCtor,
  bashPath: string,
): LocalBashExecutorCtor {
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
    async execute(spec: { readonly command: string }): Promise<unknown> {
      return this.executeArgv(spec, [bashPath, '-c', spec.command]);
    }
  };
}
