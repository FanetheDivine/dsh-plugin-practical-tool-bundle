/**
 * 替换行：Windows 上把会话可见的 `pwsh` 工具替换为随包引擎执行的 `bash`。
 * 在会话作用域挂载隔离的 `shell` 领域（dsh-bash-native 执行器 + 宿主 bash 工具）并隐藏 `pwsh`；
 * 引擎不可用或挂载失败时保持 `pwsh`，只记录 warning。
 */

import { SLIM_BASH_DESCRIPTION } from '../slim-tool-schema/transform.ts';
import type { Context } from '../types.ts';
import {
  BASH_TOOL,
  HOST_TOOL_WARNING,
  PWSH_TOOL,
  shouldSwap,
  unavailableWarning,
} from './compose.ts';
import {
  EXECUTOR_CONFIG,
  loadShellPlugins,
  type PluginLike,
  type ShellPlugins,
} from './host-plugins.ts';
import { type EngineProbe, probeBashEngine } from './probe.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'bash-instead-of-pwsh';

/** 依赖 live Agent 注册表；会话作用域的工具注册表由各会话自带。 */
export const inject = ['agents'];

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
}

/** 一个 live Agent 的最小结构。 */
export interface AgentLike {
  readonly id: string;
  readonly ctx: AgentContextLike;
}

/** Agent 注册表用到的最小方法集。 */
export interface AgentRegistryLike {
  list(): readonly AgentLike[];
}

/** 宿主上下文的最小结构。 */
export interface HostContextLike {
  readonly agents: AgentRegistryLike;
  readonly logger?: { warn(message: string): void };
  on(event: string, listener: (...args: never[]) => unknown): unknown;
  effect(fn: () => () => void, label: string): unknown;
}

/** 替换所需的接缝，单元测试可替换。 */
export interface SwapDeps {
  readonly platform: NodeJS.Platform;
  readonly probe: EngineProbe;
  readonly logger: { warn(message: string): void };
  readonly loadPlugins: () => Promise<ShellPlugins | undefined>;
}

/** 一个会话已生效的替换。 */
interface SwapState {
  release(): void;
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
 * 把会话里 `bash` 的顶层描述换成简洁模式的精简文本。
 * 定义对象由本会话的 `tool-bash` 实例创建，改动只影响该会话；提示词段沿用宿主 `tool:bash` 的短说明。
 * @param agent - 已挂载 bash 的会话。
 */
function applyConciseDescription(agent: AgentLike): void {
  try {
    const definition = agent.ctx.tools.get(BASH_TOOL, agent) as
      | { description?: unknown }
      | undefined;
    if (definition !== undefined && typeof definition.description === 'string') {
      definition.description = SLIM_BASH_DESCRIPTION;
    }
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
 * @returns 替换句柄；任何一步失败时返回 undefined，且不留下半挂载的子插件。
 */
async function mountSwap(
  agent: AgentLike,
  plugins: ShellPlugins,
): Promise<{ state: SwapState } | { reason: string }> {
  const fibers: FiberLike[] = [];
  let unrestrict: (() => void) | undefined;
  try {
    // 每个会话用新标签：服务仓库按标签识别领域，复用同一标签会让两个会话争同一个 shell。
    const realm = agent.ctx.isolate('shell', Symbol('bash-instead-of-pwsh'));
    fibers.push(realm.plugin(plugins.executor, EXECUTOR_CONFIG));
    await fibers[0];
    fibers.push(realm.plugin(plugins.toolBash, {}));
    await fibers[1];
    applyConciseDescription(agent);
    // 限制只作用于继承来的同名工具（预设层）；会话自有的同名工具不受影响，注册冲突已在上面失败。
    unrestrict = agent.ctx.tools.restrict({ deny: [PWSH_TOOL] });
  } catch (error) {
    unrestrict?.();
    for (const fiber of fibers.reverse()) void fiber.dispose();
    return { reason: error instanceof Error ? error.message : String(error) };
  }
  return {
    state: {
      release(): void {
        unrestrict?.();
        for (const fiber of fibers.reverse()) void fiber.dispose();
      },
    },
  };
}

/** 一个会话的同步状态：已完成替换的会话、进行中的挂载及其句柄。 */
interface SwapSession {
  readonly plugins: ShellPlugins;
  readonly states: Map<AgentLike, SwapState>;
  readonly pending: Map<AgentLike, Promise<void>>;
  readonly logger: { warn(message: string): void };
}

/**
 * 让一个会话达到目标状态：可见 `pwsh` 且尚未替换时挂载；已替换的会话保持原状。
 * 同一会话的并发调用共用同一次挂载，避免重复注册同名工具。
 * @param session - 同步状态。
 * @param agent - 目标会话。
 */
function syncAgent(session: SwapSession, agent: AgentLike): Promise<void> {
  const running = session.pending.get(agent);
  if (running !== undefined) return running;
  if (session.states.has(agent) || !visiblePwsh(agent)) return Promise.resolve();
  const task = (async () => {
    const result = await mountSwap(agent, session.plugins);
    if ('reason' in result) {
      session.logger.warn(
        `bash-instead-of-pwsh: cannot mount the bash shell in session ${agent.id}; keeping pwsh. ${result.reason}`,
      );
      return;
    }
    session.states.set(agent, result.state);
  })();
  session.pending.set(agent, task);
  return task.finally(() => {
    session.pending.delete(agent);
  });
}

/**
 * 启用替换：Windows 且引擎就绪时为每个会话挂载 bash 并隐藏 pwsh。
 * 非 Windows 直接返回；引擎或宿主工具不可用时只告警。
 * @param host - 宿主上下文。
 * @param deps - 平台、探针、日志与插件加载接缝。
 */
export async function applySwap(host: HostContextLike, deps: SwapDeps): Promise<void> {
  if (!shouldSwap({ platform: deps.platform, engineReady: deps.probe.ready })) {
    if (deps.platform === 'win32') deps.logger.warn(unavailableWarning(deps.probe));
    return;
  }
  const plugins = await deps.loadPlugins();
  if (plugins === undefined) {
    deps.logger.warn(HOST_TOOL_WARNING);
    return;
  }

  const session: SwapSession = {
    plugins,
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
      const state = session.states.get(agent);
      if (state === undefined) return;
      session.states.delete(agent);
      releaseState(state);
    }) as (...args: never[]) => unknown);

    const offTools = onEvent('tools/change', (() => {
      return enqueue(syncAll);
    }) as (...args: never[]) => unknown);

    enqueue(syncAll);

    return () => {
      offCreated();
      offDisposed();
      offTools();
      for (const state of [...session.states.values()]) releaseState(state);
      session.states.clear();
    };
  }, 'bash-instead-of-pwsh: session shells');

  await queue;
}

/**
 * 插件启用时按平台与引擎状态装配；停用时释放全部替换。
 * @param ctx - 宿主上下文。
 */
export async function apply(ctx: Context): Promise<void> {
  const host = ctx as unknown as HostContextLike;
  const platform = process.platform;
  const probe = platform === 'win32' ? probeBashEngine() : { ready: false };
  await applySwap(host, {
    platform,
    probe,
    logger: {
      warn: (message) => host.logger?.warn(message),
    },
    loadPlugins: loadShellPlugins,
  });
}

/** 工具名常量随行导出，测试与文档共用同一份字符串。 */
export { BASH_TOOL, PWSH_TOOL };
