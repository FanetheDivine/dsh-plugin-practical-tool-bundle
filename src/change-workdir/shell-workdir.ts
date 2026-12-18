/**
 * 移除 `bash` 与 `pwsh` 的 `workdir` 参数并清理工具描述引导，
 * 通过共享影子协调器与 `slimToolSchema`、`bashInsteadOfPwsh` 安全共存。
 */
import {
  REMOVED_PARAMETERS,
  SLIM_SHELL_TOOL_NAMES,
  stripParameters,
  type ToolDefinitionLike,
} from '../slim-tool-schema/transform.ts';
import {
  readShadowCapabilities,
  recordAgentOptimizationProbe,
  registerShadowCapability,
  subscribeToolsChange,
  suppressToolsChange,
} from '../tool-change-coordinator.ts';
import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';

/** 识别自定义工具执行器/根注册表模块（如 PTC），用于决定是否同时叠加 `slimToolSchema`。 */
const CUSTOM_EXECUTOR_PATTERN = /tool-(?:executor|registry)-(?!native\b)/;

/** 从 `bash` 与 `pwsh` 参数中移除的工作目录参数名。 */
export const REMOVED_SHELL_WORKDIR_PARAMETERS = ['workdir'] as const;

/** 宿主工具服务最小接口（兼容 Native `get` 与 PTC `registered`）。 */
export interface ShellToolsServiceLike {
  get(name: string, scope?: object): ToolDefinitionLike | undefined;
  registered?(name: string, scope?: object): ToolDefinitionLike | undefined;
  register(definition: ToolDefinitionLike): () => void;
}

/** 活跃 Agent 最小接口。 */
export interface ShellAgentLike {
  readonly id: string;
  readonly ctx: Context & { readonly tools: ShellToolsServiceLike };
}

/** 宿主预设检查服务最小接口。 */
interface AgentPresetsLike {
  inspectCompositions?(
    ctx?: Context,
  ): ReadonlyArray<{ readonly modules: ReadonlyArray<{ readonly moduleName: string }> }>;
}

/** `shell-workdir` 使用的宿主上下文最小视图。 */
export interface ShellHostContext extends Context {
  readonly tools: ShellToolsServiceLike;
  readonly agents: { list(): readonly ShellAgentLike[] };
  readonly agentPresets?: AgentPresetsLike;
}

/** 记录原地补丁前的原始字段与已写入补丁字段，支持外部局部覆写后的无损恢复。 */
interface SavedInPlaceTool {
  originalDescription: unknown;
  originalParameters: unknown;
  originalExecute: unknown;
  originalPresentCall: unknown;
  patchedDescription: unknown;
  patchedParameters: unknown;
  patchedExecute: unknown;
  patchedPresentCall: unknown;
}

/** 原地补丁过的工具对象状态表（主要服务于 `bashInsteadOfPwsh` 在 `agent.ctx` 直接挂载的 `bash`）。 */
const patchedTools = new WeakMap<object, SavedInPlaceTool>();

/** 判断目标 Agent 是否运行在非原生自定义执行器预设（如 PTC）。 */
function isCustomExecutorAgent(host: ShellHostContext, agent: ShellAgentLike): boolean {
  const presets =
    typeof host.get === 'function'
      ? (host.get('agentPresets' as never) as AgentPresetsLike | undefined)
      : host.agentPresets;
  if (presets === undefined || typeof presets.inspectCompositions !== 'function') return false;
  try {
    const compositions = presets.inspectCompositions(agent.ctx);
    return compositions.some((composition) =>
      composition.modules.some((mod) => CUSTOM_EXECUTOR_PATTERN.test(mod.moduleName)),
    );
  } catch {
    return false;
  }
}

/** 从工具底层读取定义（优先 `registered` 以便覆盖 PTC `tools.*` 绑定）。 */
function resolveShellTool(
  tools: ShellToolsServiceLike,
  toolName: string,
  agent: ShellAgentLike,
): ToolDefinitionLike | undefined {
  if (typeof tools.registered === 'function') {
    return tools.registered(toolName, agent) ?? tools.get(toolName, agent);
  }
  return tools.get(toolName, agent);
}

/**
 * 从 `bash` / `pwsh`（含替换后的 Git Bash）工具顶层描述中移除 `workdir` 相关引导句。
 * 无匹配时原样返回。
 */
export function stripWorkdirFromDescription(description: string): string {
  const cleaned = description
    .replace(/;\s*pass\s+`workdir`\s+instead\s+of\s+using\s+`cd`/gi, '')
    .replace(
      /\s*`workdir`\s+takes\s+a\s+native\s+Windows\s+path\s*\([^)]*\)\s*,?\s*(?:while\s+)?/gi,
      ' ',
    )
    .replace(/(?:^|\s)pass\s+`workdir`\s+instead\s+of\s+using\s+`cd`\.?/gi, '')
    .replace(/:\s{2,}/g, ': ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

/** 从运行时入参对象剥离残留的 `workdir` 字段，无残留时原样返回。 */
export function stripWorkdirFromArgs(args: unknown): unknown {
  if (!isRecord(args) || !Object.hasOwn(args, 'workdir')) return args;
  const cloned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key === 'workdir') continue;
    cloned[key] = value;
  }
  return cloned;
}

/** 构造 `execute` 包装函数，在进入底层执行器前剥离 `workdir`。 */
function wrapExecute(
  execute: ((args: unknown, exec?: unknown) => Promise<unknown>) | undefined,
): ((args: unknown, exec?: unknown) => Promise<unknown>) | undefined {
  if (typeof execute !== 'function') return execute;
  return (args: unknown, exec?: unknown) => execute(stripWorkdirFromArgs(args), exec);
}

/** 构造 `presentCall` 包装函数，剥离待展示参数中的 `workdir`。 */
function wrapPresentCall(
  presentCall: ((args: unknown) => unknown) | undefined,
): ((args: unknown) => unknown) | undefined {
  if (typeof presentCall !== 'function') return presentCall;
  return (args: unknown) => presentCall(stripWorkdirFromArgs(args));
}

/**
 * 为 `bash` / `pwsh` 构造合成影子定义（按需同时叠加 `slimToolSchema` 裁剪与 `workdir` 移除）。
 */
export function buildShellShadowDefinition(
  original: ToolDefinitionLike,
  options: { readonly stripSandbox: boolean; readonly stripWorkdir: boolean },
): ToolDefinitionLike | undefined {
  if (!isRecord(original.parameters)) return undefined;
  const removedKeys: string[] = [];
  if (options.stripSandbox) removedKeys.push(...REMOVED_PARAMETERS);
  if (options.stripWorkdir) removedKeys.push(...REMOVED_SHELL_WORKDIR_PARAMETERS);

  const nextParameters = stripParameters(original.parameters, removedKeys);
  const originalDescription =
    typeof original.description === 'string' ? original.description : undefined;
  const nextDescription =
    options.stripWorkdir && originalDescription !== undefined
      ? stripWorkdirFromDescription(originalDescription)
      : originalDescription;

  const parametersChanged = nextParameters !== original.parameters;
  const descriptionChanged = nextDescription !== originalDescription;
  if (!parametersChanged && !descriptionChanged && !options.stripWorkdir) {
    return undefined;
  }
  // 原生工具既无 workdir 也无沙箱参数可裁剪且描述未含 workdir 时不注册多余影子。
  if (!parametersChanged && !descriptionChanged) {
    return undefined;
  }

  const mutableOriginal = original as Record<string, unknown>;
  const origExecute =
    typeof mutableOriginal.execute === 'function'
      ? (mutableOriginal.execute as (args: unknown, exec?: unknown) => Promise<unknown>)
      : undefined;
  const origPresentCall =
    typeof mutableOriginal.presentCall === 'function'
      ? (mutableOriginal.presentCall as (args: unknown) => unknown)
      : undefined;

  return {
    ...original,
    ...(nextDescription !== undefined ? { description: nextDescription } : {}),
    parameters: nextParameters,
    ...(options.stripWorkdir && origExecute !== undefined
      ? { execute: wrapExecute(origExecute) }
      : {}),
    ...(options.stripWorkdir && origPresentCall !== undefined
      ? { presentCall: wrapPresentCall(origPresentCall) }
      : {}),
  };
}

/** 将已记录外部更新的原始字段写回原地补丁对象并清除记录。 */
function restoreInPlaceTool(tool: ToolDefinitionLike): void {
  const saved = patchedTools.get(tool);
  if (saved === undefined) return;
  const mutable = tool as Record<string, unknown>;
  if (mutable.description === saved.patchedDescription) {
    mutable.description = saved.originalDescription;
  }
  if (mutable.parameters === saved.patchedParameters) {
    mutable.parameters = saved.originalParameters;
  }
  if (mutable.execute === saved.patchedExecute) {
    mutable.execute = saved.originalExecute;
  }
  if (mutable.presentCall === saved.patchedPresentCall) {
    mutable.presentCall = saved.originalPresentCall;
  }
  patchedTools.delete(tool);
}

/** 对 `agent.ctx` 自有层中的工具执行可逆原地补丁（用于 `bashInsteadOfPwsh` 挂载的 `bash`）。 */
function applyInPlaceToolPatch(
  tool: ToolDefinitionLike,
  options: { readonly stripSandbox: boolean },
): boolean {
  const mutable = tool as Record<string, unknown>;
  const existing = patchedTools.get(tool);
  if (existing !== undefined) {
    // 捕获外部（如 decorateBashTool）在补丁期间更新的新原始字段。
    if (mutable.description !== existing.patchedDescription) {
      existing.originalDescription = mutable.description;
    }
    if (mutable.parameters !== existing.patchedParameters) {
      existing.originalParameters = mutable.parameters;
    }
    if (mutable.execute !== existing.patchedExecute) {
      existing.originalExecute = mutable.execute;
    }
    if (mutable.presentCall !== existing.patchedPresentCall) {
      existing.originalPresentCall = mutable.presentCall;
    }
    restoreInPlaceTool(tool);
  }

  const savedOriginalDescription = mutable.description;
  const savedOriginalParameters = mutable.parameters;
  const savedOriginalExecute = mutable.execute;
  const savedOriginalPresentCall = mutable.presentCall;

  const built = buildShellShadowDefinition(tool, {
    stripSandbox: options.stripSandbox,
    stripWorkdir: true,
  });
  if (built === undefined) return false;

  const builtRecord = built as Record<string, unknown>;
  mutable.description = builtRecord.description;
  mutable.parameters = builtRecord.parameters;
  if (builtRecord.execute !== undefined) mutable.execute = builtRecord.execute;
  if (builtRecord.presentCall !== undefined) mutable.presentCall = builtRecord.presentCall;

  patchedTools.set(tool, {
    originalDescription: savedOriginalDescription,
    originalParameters: savedOriginalParameters,
    originalExecute: savedOriginalExecute,
    originalPresentCall: savedOriginalPresentCall,
    patchedDescription: mutable.description,
    patchedParameters: mutable.parameters,
    patchedExecute: mutable.execute,
    patchedPresentCall: mutable.presentCall,
  });
  return true;
}

/**
 * 为指定宿主启用 `bash`/`pwsh` 的 `workdir` 移除与多能力影子协调。
 * @param host - 宿主上下文。
 * @returns 清理全部影子与原地补丁的释放函数。
 */
export function installShellWorkdirSync(host: ShellHostContext): () => void {
  const shadows = new Map<ShellAgentLike, Map<string, () => void>>();
  const inPlaceByAgent = new Map<ShellAgentLike, Set<ToolDefinitionLike>>();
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

  const releaseAgent = (agent: ShellAgentLike): void => {
    const patchedSet = inPlaceByAgent.get(agent);
    if (patchedSet !== undefined) {
      inPlaceByAgent.delete(agent);
      for (const tool of patchedSet) restoreInPlaceTool(tool);
    }
    const disposers = shadows.get(agent);
    if (disposers !== undefined) {
      shadows.delete(agent);
      recordAgentOptimizationProbe(host, 'workdirShadowsReleased', disposers.size);
      suppressToolsChange(host, () => {
        for (const dispose of disposers.values()) dispose();
      });
    }
  };

  const releaseSingleTool = (agent: ShellAgentLike, toolName: string): void => {
    const patchedSet = inPlaceByAgent.get(agent);
    if (patchedSet !== undefined) {
      for (const tool of [...patchedSet]) {
        if (tool.name === toolName) {
          restoreInPlaceTool(tool);
          patchedSet.delete(tool);
        }
      }
      if (patchedSet.size === 0) inPlaceByAgent.delete(agent);
    }
    const disposers = shadows.get(agent);
    const dispose = disposers?.get(toolName);
    if (disposers === undefined || dispose === undefined) return;
    disposers.delete(toolName);
    if (disposers.size === 0) shadows.delete(agent);
    recordAgentOptimizationProbe(host, 'workdirShadowsReleased', 1);
    suppressToolsChange(host, () => {
      dispose();
    });
  };

  const syncAgent = (agent: ShellAgentLike): void => {
    suppressToolsChange(host, () => {
      releaseAgent(agent);

      const stripSandbox =
        readShadowCapabilities(host).slimToolSchema && !isCustomExecutorAgent(host, agent);
      const registered = new Map<string, () => void>();
      const patched = new Set<ToolDefinitionLike>();

      for (const toolName of SLIM_SHELL_TOOL_NAMES) {
        const original = resolveShellTool(host.tools, toolName, agent);
        if (original === undefined) continue;
        const shadow = buildShellShadowDefinition(original, {
          stripSandbox,
          stripWorkdir: true,
        });
        if (shadow === undefined) continue;
        try {
          registered.set(toolName, agent.ctx.tools.register(shadow));
        } catch {
          // 作用域自身已注册同名私有工具（如 bashInsteadOfPwsh 的 bash）时回退到可逆原地补丁。
          if (applyInPlaceToolPatch(original, { stripSandbox })) {
            patched.add(original);
          }
        }
      }

      if (registered.size > 0) {
        shadows.set(agent, registered);
        recordAgentOptimizationProbe(host, 'workdirShadowsRegistered', registered.size);
      }
      if (patched.size > 0) {
        inPlaceByAgent.set(agent, patched);
      }
    });
  };

  const syncAll = (): void => {
    withGuard(() => {
      for (const agent of host.agents.list()) {
        syncAgent(agent);
      }
    });
  };

  const onEvent = host.on as unknown as (
    event: string,
    listener: (...args: never[]) => unknown,
  ) => () => void;

  const offCapability = registerShadowCapability(host, 'changeWorkdir', {
    onSync: (targetAgent) => {
      if (targetAgent === undefined) {
        syncAll();
        return;
      }
      withGuard(() => {
        syncAgent(targetAgent as ShellAgentLike);
      });
    },
    onReleaseTool: (targetAgent, toolName) => {
      withGuard(() => {
        releaseSingleTool(targetAgent as ShellAgentLike, toolName);
      });
    },
  });

  const offCreated = onEvent('agent/created', ((payload: { readonly agent?: ShellAgentLike }) => {
    if (payload?.agent === undefined) return;
    withGuard(() => {
      syncAgent(payload.agent as ShellAgentLike);
    });
  }) as (...args: never[]) => unknown);

  const offDisposed = onEvent('agent/disposed', ((payload: { readonly agent?: ShellAgentLike }) => {
    if (payload?.agent === undefined) return;
    withGuard(() => {
      releaseAgent(payload.agent as ShellAgentLike);
    });
  }) as (...args: never[]) => unknown);

  const offTools = subscribeToolsChange(host, syncAll, 'changeWorkdir');

  syncAll();

  return () => {
    offCreated();
    offDisposed();
    offTools();
    withGuard(() => {
      for (const agent of [...new Set([...shadows.keys(), ...inPlaceByAgent.keys()])]) {
        releaseAgent(agent);
      }
    });
    offCapability();
  };
}
