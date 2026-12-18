/**
 * 精简工具 Schema 行：在原生工具执行（native）会话的作用域内为 `bash`/`pwsh`/`edit`/`write`
 * 注册影子定义，移除 `sandbox_permissions` 与 `justification` 参数，保留工具原有顶层描述。
 * 自动跳过 PTC 等自定义执行器预设；本行停用时随 fiber 卸载影子，恢复官方原始 Schema。
 */
import {
  readShadowCapabilities,
  recordAgentOptimizationProbe,
  registerShadowCapability,
  subscribeToolsChange,
  suppressToolsChange,
} from '../tool-change-coordinator.ts';
import type { Context } from '../types.ts';
import {
  SLIM_NON_SHELL_TOOL_NAMES,
  SLIM_TOOL_NAMES,
  slimToolDefinition,
  type ToolDefinitionLike,
} from './transform.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'slim-tool-schema';

/** 依赖工具注册表与 live Agent 注册表。 */
export const inject = ['tools', 'agents'];

/** 识别自定义工具执行器/根注册表模块（如 PTC），这些会话不套用原生 Schema 裁剪。 */
const CUSTOM_EXECUTOR_PATTERN = /tool-(?:executor|registry)-(?!native\b)/;

/** 宿主工具服务用到的最小方法集。 */
export interface ToolsServiceLike {
  get(name: string, scope?: object): ToolDefinitionLike | undefined;
  register(definition: ToolDefinitionLike): () => void;
}

/** 单个 live Agent 暴露的最小结构。 */
export interface AgentLike {
  readonly id: string;
  readonly ctx: Context & { readonly tools: ToolsServiceLike };
}

/** Agent 注册表用到的最小方法集。 */
export interface AgentRegistryLike {
  list(): readonly AgentLike[];
}

/** 预设注册表用到的最小检测接口（可选服务）。 */
export interface AgentPresetsLike {
  inspectCompositions?(
    ctx?: Context,
  ): ReadonlyArray<{ readonly modules: ReadonlyArray<{ readonly moduleName: string }> }>;
}

/** 宿主上下文最小结构。 */
interface HostContext extends Context {
  readonly tools: ToolsServiceLike;
  readonly agents: AgentRegistryLike;
}

/** 判断一个会话是否使用非原生工具执行器（例如 PTC）。 */
export function usesCustomExecutor(ctx: Context, agent: AgentLike): boolean {
  const presets = ctx.get('agentPresets') as AgentPresetsLike | undefined;
  if (presets === undefined || typeof presets.inspectCompositions !== 'function') return false;
  try {
    const inspections = presets.inspectCompositions(agent.ctx);
    return inspections.some((inspection) =>
      inspection.modules.some((mod) => CUSTOM_EXECUTOR_PATTERN.test(mod.moduleName)),
    );
  } catch {
    return false;
  }
}

/**
 * 在一个 live Agent 的作用域内同步裁剪后的影子定义。
 * 先释放旧影子再读底层定义，避免读到自己注册的影子并能响应底层工具热更新。
 */
export function syncAgentShadows(
  host: HostContext,
  agent: AgentLike,
  shadows: Map<AgentLike, Map<string, () => void>>,
): void {
  suppressToolsChange(host, () => {
    const previous = shadows.get(agent);
    if (previous !== undefined) {
      shadows.delete(agent);
      recordAgentOptimizationProbe(host, 'slimShadowsReleased', previous.size);
      for (const dispose of previous.values()) dispose();
    }
    if (usesCustomExecutor(host, agent)) return;

    // 当 changeWorkdir 同时启用时，`bash` 与 `pwsh` 影子由合并影子协调注册，避免同作用域重名冲突。
    const targets = readShadowCapabilities(host).changeWorkdir
      ? SLIM_NON_SHELL_TOOL_NAMES
      : SLIM_TOOL_NAMES;

    const registered = new Map<string, () => void>();
    for (const toolName of targets) {
      const original = host.tools.get(toolName, agent);
      if (original === undefined) continue;
      const slimmed = slimToolDefinition(original);
      if (slimmed === undefined) continue;
      try {
        registered.set(toolName, agent.ctx.tools.register(slimmed));
      } catch {
        // 若该会话在自身作用域已存在同名私有工具，跳过以免冲突。
      }
    }
    if (registered.size > 0) {
      shadows.set(agent, registered);
      recordAgentOptimizationProbe(host, 'slimShadowsRegistered', registered.size);
    }
  });
}

/** 释放某个 Agent 的全部影子注册。 */
function releaseAgentShadows(
  host: HostContext,
  agent: AgentLike,
  shadows: Map<AgentLike, Map<string, () => void>>,
): void {
  const disposers = shadows.get(agent);
  if (disposers === undefined) return;
  shadows.delete(agent);
  recordAgentOptimizationProbe(host, 'slimShadowsReleased', disposers.size);
  suppressToolsChange(host, () => {
    for (const dispose of disposers.values()) dispose();
  });
}

/** 释放某个 Agent 指定工具名的影子注册。 */
function releaseSingleShadow(
  host: HostContext,
  agent: AgentLike,
  toolName: string,
  shadows: Map<AgentLike, Map<string, () => void>>,
): void {
  const disposers = shadows.get(agent);
  const dispose = disposers?.get(toolName);
  if (disposers === undefined || dispose === undefined) return;
  disposers.delete(toolName);
  if (disposers.size === 0) shadows.delete(agent);
  recordAgentOptimizationProbe(host, 'slimShadowsReleased', 1);
  suppressToolsChange(host, () => {
    dispose();
  });
}

/**
 * 插件启用时挂载已有与后续创建的原生会话，并在工具变更时重同步；停用时释放全部影子。
 * @param ctx - 宿主上下文。
 */
export function apply(ctx: Context): void {
  const host = ctx as HostContext;
  ctx.effect(() => {
    const shadows = new Map<AgentLike, Map<string, () => void>>();
    let syncing = false;

    const withGuard = (fn: () => void): void => {
      if (syncing) return;
      syncing = true;
      try {
        fn();
      } finally {
        syncing = false;
      }
    };

    const syncAll = (): void => {
      withGuard(() => {
        for (const agent of host.agents.list()) {
          syncAgentShadows(host, agent, shadows);
        }
      });
    };

    const onCreated = (payload: { readonly agent?: AgentLike }): void => {
      const agent = payload?.agent;
      if (agent === undefined) return;
      withGuard(() => {
        syncAgentShadows(host, agent, shadows);
      });
    };

    const onDisposed = (payload: { readonly agent?: AgentLike }): void => {
      const agent = payload?.agent;
      if (agent === undefined) return;
      withGuard(() => {
        releaseAgentShadows(host, agent, shadows);
      });
    };

    const onEvent = ctx.on as unknown as (
      event: string,
      listener: (...args: never[]) => unknown,
    ) => () => void;

    const offCapability = registerShadowCapability(host, 'slimToolSchema', {
      onSync: (targetAgent) => {
        if (targetAgent === undefined) {
          syncAll();
          return;
        }
        withGuard(() => {
          syncAgentShadows(host, targetAgent as AgentLike, shadows);
        });
      },
      onReleaseTool: (targetAgent, toolName) => {
        withGuard(() => {
          releaseSingleShadow(host, targetAgent as AgentLike, toolName, shadows);
        });
      },
    });
    const offCreated = onEvent('agent/created', onCreated as (...args: never[]) => unknown);
    const offDisposed = onEvent('agent/disposed', onDisposed as (...args: never[]) => unknown);
    const offTools = subscribeToolsChange(host, syncAll, 'slimToolSchema');

    syncAll();

    return () => {
      offCreated();
      offDisposed();
      offTools();
      withGuard(() => {
        for (const agent of [...shadows.keys()]) {
          releaseAgentShadows(host, agent, shadows);
        }
      });
      offCapability();
    };
  }, 'slim-tool-schema: scoped tool shadows');
}
