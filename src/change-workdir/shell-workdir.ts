/**
 * 移除 `bash` 与 `pwsh` 的 `workdir` 参数并清理工具描述引导，
 * 通过共享影子协调器与 `slimToolSchema`、`bashInsteadOfPwsh` 安全共存。
 */
import { applyInPlaceToolPatch, restoreInPlaceTool } from '../slim-tool-schema/in-place.ts';
import {
  REMOVED_PARAMETERS,
  REMOVED_SHELL_DESCRIPTION_PARAMETERS,
  SLIM_SHELL_TOOL_NAMES,
  stripInvalidDescriptionArg,
  stripParameters,
  stripShellDescriptionGuidance,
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

/** 宿主工具服务最小接口（兼容 Native `get` 与 PTC `getRegistration` / `registered`）。 */
export interface ShellToolsServiceLike {
  get(name: string, scope?: object): ToolDefinitionLike | undefined;
  getRegistration?(name: string, scope?: object): ToolDefinitionLike | undefined;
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

/** 从工具底层读取定义（优先 `getRegistration` 以便覆盖 PTC `tools.*` 绑定）。 */
function resolveShellTool(
  tools: ShellToolsServiceLike,
  toolName: string,
  agent: ShellAgentLike,
): ToolDefinitionLike | undefined {
  if (typeof tools.getRegistration === 'function') {
    return tools.getRegistration(toolName, agent) ?? tools.get(toolName, agent);
  }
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

/** 构造 `execute` 包装函数，在进入底层执行器前按需剥离 `workdir` 与无效 `description`。 */
function wrapExecute(
  execute: ((args: unknown, exec?: unknown) => Promise<unknown>) | undefined,
  sanitize: (args: unknown) => unknown,
): ((args: unknown, exec?: unknown) => Promise<unknown>) | undefined {
  if (typeof execute !== 'function') return execute;
  return (args: unknown, exec?: unknown) => execute(sanitize(args), exec);
}

/** 构造 `presentCall` 包装函数，按需剥离待展示参数中的 `workdir` 与无效 `description`。 */
function wrapPresentCall(
  presentCall: ((args: unknown) => unknown) | undefined,
  sanitize: (args: unknown) => unknown,
): ((args: unknown) => unknown) | undefined {
  if (typeof presentCall !== 'function') return presentCall;
  return (args: unknown) => presentCall(sanitize(args));
}

/** 构造 `presentResult` 包装函数，按需剥离待展示参数中的无效 `description`。 */
function wrapPresentResult(
  presentResult: ((args: unknown, result: unknown) => unknown) | undefined,
  sanitize: (args: unknown) => unknown,
): ((args: unknown, result: unknown) => unknown) | undefined {
  if (typeof presentResult !== 'function') return presentResult;
  return (args: unknown, result: unknown) => presentResult(sanitize(args), result);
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
  if (options.stripSandbox) {
    removedKeys.push(...REMOVED_PARAMETERS, ...REMOVED_SHELL_DESCRIPTION_PARAMETERS);
  }
  if (options.stripWorkdir) removedKeys.push(...REMOVED_SHELL_WORKDIR_PARAMETERS);

  const nextParameters = stripParameters(original.parameters, removedKeys);
  const originalDescription =
    typeof original.description === 'string' ? original.description : undefined;
  let nextDescription = originalDescription;
  if (options.stripWorkdir && nextDescription !== undefined) {
    nextDescription = stripWorkdirFromDescription(nextDescription);
  }
  if (options.stripSandbox && nextDescription !== undefined) {
    nextDescription = stripShellDescriptionGuidance(nextDescription);
  }

  const parametersChanged = nextParameters !== original.parameters;
  const descriptionChanged = nextDescription !== originalDescription;
  if (!parametersChanged && !descriptionChanged) {
    return undefined;
  }

  const descriptionStripped =
    options.stripSandbox &&
    (stripParameters(original.parameters, REMOVED_SHELL_DESCRIPTION_PARAMETERS) !==
      original.parameters ||
      (originalDescription !== undefined &&
        stripShellDescriptionGuidance(originalDescription) !== originalDescription));

  const sanitizeArgs = (args: unknown): unknown => {
    let next = options.stripWorkdir ? stripWorkdirFromArgs(args) : args;
    if (descriptionStripped) next = stripInvalidDescriptionArg(next);
    return next;
  };
  const shouldWrapArgs = options.stripWorkdir || descriptionStripped;

  const mutableOriginal = original as Record<string, unknown>;
  const origExecute =
    typeof mutableOriginal.execute === 'function'
      ? (mutableOriginal.execute as (args: unknown, exec?: unknown) => Promise<unknown>)
      : undefined;
  const origPresentCall =
    typeof mutableOriginal.presentCall === 'function'
      ? (mutableOriginal.presentCall as (args: unknown) => unknown)
      : undefined;
  const origPresentResult =
    typeof mutableOriginal.presentResult === 'function'
      ? (mutableOriginal.presentResult as (args: unknown, result: unknown) => unknown)
      : undefined;

  return {
    ...original,
    ...(nextDescription !== undefined ? { description: nextDescription } : {}),
    parameters: nextParameters,
    ...(shouldWrapArgs && origExecute !== undefined
      ? { execute: wrapExecute(origExecute, sanitizeArgs) }
      : {}),
    ...(shouldWrapArgs && origPresentCall !== undefined
      ? { presentCall: wrapPresentCall(origPresentCall, sanitizeArgs) }
      : {}),
    ...(descriptionStripped && origPresentResult !== undefined
      ? { presentResult: wrapPresentResult(origPresentResult, sanitizeArgs) }
      : {}),
  };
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
          // 作用域自身已注册同名私有工具（如 bashInsteadOfPwsh 的 bash）时回退到共享可逆原地补丁。
          if (
            applyInPlaceToolPatch(original, (base) =>
              buildShellShadowDefinition(base, { stripSandbox, stripWorkdir: true }),
            )
          ) {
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
