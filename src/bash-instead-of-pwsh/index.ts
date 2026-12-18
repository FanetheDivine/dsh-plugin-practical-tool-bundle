/**
 * 替换行：Windows 上在 `danger-full-access`（或无文件沙箱）会话中把可见的 `pwsh`
 * 替换为由用户本机 Git Bash 执行的 `bash`。
 * 在会话作用域挂载隔离的 `shell` 领域（本机 Git Bash 执行器 + 宿主 `dsh-tool-bash`）并隐藏 `pwsh`；
 * 监听 `sandbox/mode` 事件在会话切换权限模式时动态挂载或释放。
 */

import {
  notifyShellToolsChanged,
  recordAgentOptimizationProbe,
  releaseScopedShellShadow,
  subscribeToolsChange,
  suppressToolsChange,
} from '../tool-change-coordinator.ts';
import type { Context } from '../types.ts';
import {
  BASH_TOOL,
  HOST_PLUGINS_WARNING,
  isSandboxModeEligible,
  PWSH_TOOL,
  shouldSwap,
  unavailableWarning,
} from './compose.ts';
import { type BashToolDefinitionLike, decorateBashTool } from './description.ts';
import { loadShellPlugins, type PluginLike, type ShellPlugins } from './host-plugins.ts';
import { type GitBashProbe, probeGitBash } from './probe.ts';
import { type PromptPresentationLike, suppressBashExitGuidance } from './prompt.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'bash-instead-of-pwsh';

/** 依赖 live Agent 注册表与系统提示词服务；`sandboxPolicy` 按可选服务在运行时读取。 */
export const inject = ['agents', 'systemPrompt'];

/** 替换行的可选插件配置。 */
export interface BashInsteadOfPwshConfig {
  /** 显式指定用户电脑的 Git Bash 路径（例如 `C:\Program Files\Git\bin\bash.exe`）。 */
  readonly bashPath?: string;
}

/** 挂载后插件已激活的 fiber：可等待，可释放。 */
type FiberLike = PromiseLike<unknown> & { dispose(): unknown };

/** 会话上下文的最小工具接口。 */
interface ToolRegistryLike {
  get(toolName: string, scope?: object): unknown;
  restrict(filter: { readonly deny: readonly string[] }): () => void;
}

/** 会话上下文：工具注册、隔离领域与子插件挂载。 */
export interface AgentContextLike {
  readonly tools: ToolRegistryLike;
  isolate(service: string, key: symbol): AgentContextLike;
  plugin(plugin: PluginLike, config?: unknown): FiberLike;
  get(service: string): unknown;
}

/** 一个 live Agent 的最小结构。 */
export interface AgentLike {
  readonly id: string;
  readonly session?: object;
  readonly ctx: AgentContextLike;
}

/** Agent 注册表用到的最小方法集。 */
export interface AgentRegistryLike {
  list(): readonly AgentLike[];
}

/** 可选的宿主沙箱策略服务接口。 */
export interface SandboxPolicyLike {
  resolve(request?: { readonly session?: object }): { readonly mode?: string };
}

/** 宿主上下文的最小结构。 */
export interface HostContextLike {
  readonly agents: AgentRegistryLike;
  readonly logger?: { warn(message: string): void };
  get?(service: string): unknown;
  on(
    event: string,
    listener: (...args: never[]) => unknown,
    options?: { global?: boolean },
  ): unknown;
  effect(fn: () => () => void, label: string): unknown;
}

/** 替换所需的接缝，单元测试可替换。 */
export interface SwapDeps {
  readonly platform: NodeJS.Platform;
  readonly probe: GitBashProbe;
  readonly logger: { warn(message: string): void };
  readonly loadPlugins: (bashPath: string) => Promise<ShellPlugins | undefined>;
}

/** 一个会话已生效的替换。 */
interface SwapState {
  release(): void;
}

/**
 * 读取指定会话当前生效的沙箱模式。
 * 宿主未挂载 `sandboxPolicy` 时返回 `undefined`（视为无文件沙箱限制）。
 * @param host - 宿主上下文。
 * @param agent - 目标会话。
 * @returns 模式字符串，或 `undefined`。
 */
export function resolveSessionSandboxMode(
  host: HostContextLike,
  agent: AgentLike,
): string | undefined {
  const service = (agent.ctx.get('sandboxPolicy') ?? host.get?.('sandboxPolicy')) as
    | SandboxPolicyLike
    | undefined;
  if (service === undefined || typeof service.resolve !== 'function') return undefined;
  try {
    const resolved =
      agent.session === undefined ? service.resolve() : service.resolve({ session: agent.session });
    return resolved?.mode;
  } catch {
    // 沙箱策略解析异常时按受限处理，宁可保留 pwsh 也不突破文件沙箱。
    return 'read-only';
  }
}

/**
 * 一个会话是否可见 `pwsh`。
 * @param agent - 目标会话。
 * @returns 可见为 true；工具注册表不可用或不可见为 false。
 */
function visiblePwsh(agent: AgentLike): boolean {
  try {
    // 会话作用域按作用域键查询：预设层的工具只有带上会话才会命中。
    return agent.ctx.tools.get(PWSH_TOOL, agent) !== undefined;
  } catch {
    return false;
  }
}

/**
 * 装饰会话里的 `bash` 工具定义：改写顶层描述为 Git Bash 说明，
 * 并为前景失败与非中止错误附加 Git Bash 排查提示。
 * 定义对象由本会话的 `tool-bash` 实例创建，改动只影响该会话。
 * @param agent - 已挂载 bash 的会话。
 */
function applyBashDecoration(host: HostContextLike, agent: AgentLike): void {
  try {
    const definition = agent.ctx.tools.get(BASH_TOOL, agent) as BashToolDefinitionLike | undefined;
    if (definition === undefined) return;
    decorateBashTool(definition);
    recordAgentOptimizationProbe(host, 'bashDecorations', 1);
  } catch {
    // 读取失败时保留宿主原文，替换本身不受影响。
  }
}

/**
 * 由一个会话释放替换：解除隐藏并卸载子插件。
 * @param state - 已生效的替换。
 */
function releaseState(state: SwapState): void {
  try {
    state.release();
  } catch {
    // 释放失败不改变宿主状态，会话卸载时 fiber 仍会回收。
  }
}

/**
 * 在一个会话作用域挂载隔离 shell 领域并隐藏 `pwsh`。
 * @param agent - 目标会话。
 * @param plugins - 执行器与宿主 bash 工具。
 * @returns 替换句柄；任何一步失败时返回原因，且不留下半挂载的子插件。
 */
async function mountSwap(
  host: HostContextLike,
  agent: AgentLike,
  plugins: ShellPlugins,
  suppress: <T>(action: () => T) => T,
): Promise<{ state: SwapState } | { reason: string }> {
  const fibers: FiberLike[] = [];
  let unrestrict: (() => void) | undefined;
  try {
    // 先同步隐藏 pwsh，再异步挂载 bash，避免切换权限后立即发送时模型同时看到两个 shell 工具。
    // 限制只作用于继承来的同名工具（预设层）；会话自有的同名工具不受影响，注册冲突由挂载 bash 暴露。
    unrestrict = suppress(() => agent.ctx.tools.restrict({ deny: [PWSH_TOOL] }));
    // 每个会话用新标签：服务仓库按标签识别领域，复用同一标签会让两个会话争同一个 shell。
    const realm = agent.ctx.isolate('shell', Symbol('bash-instead-of-pwsh'));
    // 挂载前释放已有同名作用域影子，避免私有工具注册与协调影子冲突。
    suppress(() => {
      releaseScopedShellShadow(host, agent, BASH_TOOL);
    });
    const executorFiber = suppress(() => realm.plugin(plugins.executor, {}));
    fibers.push(executorFiber);
    const toolBashFiber = suppress(() => realm.plugin(plugins.toolBash, {}));
    fibers.push(toolBashFiber);
    await executorFiber;
    await toolBashFiber;
    applyBashDecoration(host, agent);
    notifyShellToolsChanged(host, agent);
  } catch (error) {
    suppress(() => {
      for (const fiber of fibers.reverse()) void fiber.dispose();
      unrestrict?.();
    });
    return { reason: error instanceof Error ? error.message : String(error) };
  }
  return {
    state: {
      release(): void {
        suppress(() => {
          unrestrict?.();
          for (const fiber of fibers.reverse()) void fiber.dispose();
        });
      },
    },
  };
}

/** 替换行的运行状态：已完成替换的会话、进行中的挂载及待释标记。 */
interface SwapSession {
  readonly host: HostContextLike;
  readonly plugins: ShellPlugins;
  readonly suppress: <T>(action: () => T) => T;
  readonly states: Map<AgentLike, SwapState>;
  readonly pending: Map<AgentLike, Promise<void>>;
  readonly logger: { warn(message: string): void };
}

/** 释放单个会话的替换状态（若已挂载）。 */
function unmountAgent(session: SwapSession, agent: AgentLike): void {
  const state = session.states.get(agent);
  if (state === undefined) return;
  session.states.delete(agent);
  releaseState(state);
  recordAgentOptimizationProbe(session.host, 'bashUnmounts', 1);
  notifyShellToolsChanged(session.host, agent);
}

/**
 * 让一个会话达到与当前沙箱模式一致的目标状态：
 * - 允许替换且可见 `pwsh` 时挂载 Git Bash `bash` 并隐藏 `pwsh`；
 * - 已挂载但不再允许替换时卸载并恢复 `pwsh`；
 * - 已挂载且仍允许替换时补齐 `bash` 装饰（应对 `jobs` 变化引发的重建）。
 * @param session - 同步状态。
 * @param agent - 目标会话。
 */
function syncAgent(session: SwapSession, agent: AgentLike): Promise<void> {
  const eligible = isSandboxModeEligible(resolveSessionSandboxMode(session.host, agent));
  if (!eligible) {
    unmountAgent(session, agent);
    return Promise.resolve();
  }

  const running = session.pending.get(agent);
  if (running !== undefined) return running;

  if (session.states.has(agent)) {
    applyBashDecoration(session.host, agent);
    notifyShellToolsChanged(session.host, agent);
    return Promise.resolve();
  }
  if (!visiblePwsh(agent)) return Promise.resolve();

  const task = (async () => {
    const result = await mountSwap(session.host, agent, session.plugins, session.suppress);
    if ('reason' in result) {
      session.logger.warn(
        `bash-instead-of-pwsh: cannot mount the Git Bash shell in session ${agent.id}; keeping pwsh. ${result.reason}`,
      );
      return;
    }
    // 异步挂载期间会话可能切回受限模式，二次核验不满足则立即回滚。
    if (!isSandboxModeEligible(resolveSessionSandboxMode(session.host, agent))) {
      releaseState(result.state);
      return;
    }
    session.states.set(agent, result.state);
    recordAgentOptimizationProbe(session.host, 'bashMounts', 1);
  })();
  session.pending.set(agent, task);
  return task.finally(() => {
    session.pending.delete(agent);
  });
}

/**
 * 启用替换：Windows 且本机 Git Bash 就绪时，为 `danger-full-access` 会话挂载 Git Bash `bash` 并隐藏 `pwsh`。
 * 非 Windows 直接返回；本机 Git Bash 或宿主包不可用时只告警。
 * @param host - 宿主上下文。
 * @param deps - 平台、探针、日志与插件加载接缝。
 */
export async function applySwap(host: HostContextLike, deps: SwapDeps): Promise<void> {
  if (
    !shouldSwap({ platform: deps.platform, engineReady: deps.probe.ready }) ||
    deps.probe.bashPath === undefined
  ) {
    if (deps.platform === 'win32') deps.logger.warn(unavailableWarning(deps.probe));
    return;
  }
  const plugins = await deps.loadPlugins(deps.probe.bashPath);
  if (plugins === undefined) {
    deps.logger.warn(HOST_PLUGINS_WARNING);
    return;
  }

  const suppress = <T>(action: () => T): T => suppressToolsChange(host, action);
  const session: SwapSession = {
    host,
    plugins,
    suppress,
    states: new Map(),
    pending: new Map(),
    logger: deps.logger,
  };
  // 本行自己的注册会触发 tools/change；守卫避免同一轮同步重入。
  let syncing = false;
  let queue: Promise<void> = Promise.resolve();

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };

  const syncAll = async (): Promise<void> => {
    if (syncing) return;
    syncing = true;
    try {
      for (const agent of [...host.agents.list()]) {
        await syncAgent(session, agent);
      }
    } finally {
      syncing = false;
    }
  };

  const onEvent = host.on as unknown as (
    event: string,
    listener: (...args: never[]) => unknown,
    options?: { global?: boolean },
  ) => () => void;

  host.effect(() => {
    const offCreated = onEvent('agent/created', (async (payload: { agent?: AgentLike }) => {
      const agent = payload?.agent;
      if (agent === undefined) return;
      try {
        // 串行 await 的创建事件：这里完成挂载，首步已能解析到 bash。
        await syncAgent(session, agent);
      } catch (error) {
        deps.logger.warn(`bash-instead-of-pwsh: agent/created sync failed: ${String(error)}`);
      }
    }) as (...args: never[]) => unknown);

    const offDisposed = onEvent('agent/disposed', ((payload: { agent?: AgentLike }) => {
      const agent = payload?.agent;
      if (agent === undefined) return;
      unmountAgent(session, agent);
    }) as (...args: never[]) => unknown);

    const offTools = subscribeToolsChange(
      host,
      () => {
        void enqueue(syncAll);
      },
      'bashInsteadOfPwsh',
    );

    const offSessionEvent = onEvent(
      'session/event',
      ((targetSession: object | undefined, event: { readonly type?: string } | undefined) => {
        if (event?.type !== 'sandbox/mode' || targetSession === undefined) return;
        return enqueue(async () => {
          for (const agent of [...host.agents.list()]) {
            if (agent.session === targetSession) {
              await syncAgent(session, agent);
            }
          }
        });
      }) as (...args: never[]) => unknown,
      { global: true },
    );

    const offAssemble = onEvent('system-prompt/assemble', (async (
      _assembly: PromptPresentationLike,
      context: { readonly agent?: AgentLike } | undefined,
      next: () => Promise<PromptPresentationLike>,
    ) => {
      const result = await next();
      if (context?.agent === undefined || !session.states.has(context.agent)) return result;
      return suppressBashExitGuidance(result);
    }) as (...args: never[]) => unknown);

    enqueue(syncAll);

    return () => {
      offCreated();
      offDisposed();
      offTools();
      offSessionEvent();
      offAssemble();
      for (const state of [...session.states.values()]) {
        releaseState(state);
        recordAgentOptimizationProbe(host, 'bashUnmounts', 1);
      }
      session.states.clear();
      notifyShellToolsChanged(host);
    };
  }, 'bash-instead-of-pwsh: session shells');

  await queue;
}

/**
 * 插件启用时按平台与本机 Git Bash 状态装配；停用时释放全部替换。
 * @param ctx - 宿主上下文。
 * @param config - 可选插件配置（支持 `bashPath` 覆写）。
 */
export async function apply(ctx: Context, config?: BashInsteadOfPwshConfig): Promise<void> {
  const host = ctx as unknown as HostContextLike;
  const platform = process.platform;
  const probe =
    platform === 'win32'
      ? probeGitBash(undefined, platform, { bashPath: config?.bashPath })
      : { ready: false };
  await applySwap(host, {
    platform,
    probe,
    logger: {
      warn: (message) => host.logger?.warn(message),
    },
    loadPlugins: loadShellPlugins,
  });
}
