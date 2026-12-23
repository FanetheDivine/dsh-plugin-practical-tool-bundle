/**
 * 工具 Schema 纯变换：移除 `bash`/`pwsh`/`edit`/`write` 的沙箱提权参数（`sandbox_permissions` 与 `justification`），
 * 同时移除 `bash`/`pwsh` 的 `description` 参数、顶层 `Provide \`description\` before \`command\` in the arguments.` 引导句，
 * 并在回调入口剥离无效（空白或非字符串）`description` 入参。
 */
import { isRecord } from '../utils.ts';

/** 非 shell 类的裁剪目标工具名。 */
export const SLIM_NON_SHELL_TOOL_NAMES = ['edit', 'write'] as const;

/** shell 类的裁剪目标工具名。 */
export const SLIM_SHELL_TOOL_NAMES = ['bash', 'pwsh'] as const;

/** 参与参数裁剪的目标工具名。 */
export const SLIM_TOOL_NAMES = [...SLIM_SHELL_TOOL_NAMES, ...SLIM_NON_SHELL_TOOL_NAMES] as const;

/** 目标工具名联合类型。 */
export type SlimToolName = (typeof SLIM_TOOL_NAMES)[number];

/** shell 目标工具名联合类型。 */
export type SlimShellToolName = (typeof SLIM_SHELL_TOOL_NAMES)[number];

/** 始终移除的沙箱提权参数名。 */
export const REMOVED_PARAMETERS = ['sandbox_permissions', 'justification'] as const;

/** 从 `bash` 与 `pwsh` 移除的命令描述参数名。 */
export const REMOVED_SHELL_DESCRIPTION_PARAMETERS = ['description'] as const;

/** `bash` 与 `pwsh` 合并移除的参数名集合。 */
export const SLIM_SHELL_REMOVED_PARAMETERS = [
  ...REMOVED_PARAMETERS,
  ...REMOVED_SHELL_DESCRIPTION_PARAMETERS,
] as const;

/** 匹配 `bash` 与 `pwsh` 顶层描述中的 `description` 参数顺序引导句。 */
const SHELL_DESCRIPTION_GUIDANCE_PATTERN =
  /(?:^|\s+)Provide\s+`description`\s+before\s+`command`\s+in\s+the\s+arguments\.?/gi;

/** 最小工具定义结构：保留全部运行时属性，仅读取与覆写 `description`、`parameters` 与回调。 */
export interface ToolDefinitionLike {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly [key: string]: unknown;
}

/** 校验工具名是否属于目标集合。 */
export function isSlimTarget(name: string): name is SlimToolName {
  return (SLIM_TOOL_NAMES as readonly string[]).includes(name);
}

/** 校验工具名是否属于 shell 目标集合。 */
export function isSlimShellTarget(name: string): name is SlimShellToolName {
  return (SLIM_SHELL_TOOL_NAMES as readonly string[]).includes(name);
}

/**
 * 从 `bash` / `pwsh` 工具顶层描述中移除 `Provide \`description\` before \`command\` in the arguments.` 引导句。
 * 无匹配时返回原串引用。
 */
export function stripShellDescriptionGuidance(description: string): string {
  if (description === '') return description;
  SHELL_DESCRIPTION_GUIDANCE_PATTERN.lastIndex = 0;
  if (!SHELL_DESCRIPTION_GUIDANCE_PATTERN.test(description)) return description;
  SHELL_DESCRIPTION_GUIDANCE_PATTERN.lastIndex = 0;
  return description
    .replace(SHELL_DESCRIPTION_GUIDANCE_PATTERN, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * 剥离入参对象中无效的 `description` 字段（空串、纯空白串或非字符串）。
 * 非对象、未含该键或含有效非空字符串时原样返回原引用。
 */
export function stripInvalidDescriptionArg(args: unknown): unknown {
  if (!isRecord(args) || !Object.hasOwn(args, 'description')) return args;
  const value = args.description;
  if (typeof value === 'string' && value.trim().length > 0) return args;
  const cloned: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(args)) {
    if (key === 'description') continue;
    cloned[key] = entry;
  }
  return cloned;
}

/**
 * 裁剪参数对象的 `properties` 与 `required`，移除指定参数字段集合。
 * 无变更时返回原引用，便于调用方判断是否需要注册影子定义。
 */
export function stripParameters(
  parameters: Record<string, unknown>,
  removedKeys: readonly string[],
): Record<string, unknown> {
  if (removedKeys.length === 0) return parameters;
  let changed = false;
  let nextProperties = parameters.properties;
  if (isRecord(parameters.properties)) {
    const props = parameters.properties;
    const hasRemoved = removedKeys.some((key) => Object.hasOwn(props, key));
    if (hasRemoved) {
      const cloned: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(props)) {
        if (removedKeys.includes(key)) continue;
        cloned[key] = value;
      }
      nextProperties = cloned;
      changed = true;
    }
  }

  let nextRequired = parameters.required;
  if (Array.isArray(parameters.required)) {
    const filtered = parameters.required.filter(
      (item) => typeof item !== 'string' || !removedKeys.includes(item),
    );
    if (filtered.length !== parameters.required.length) {
      nextRequired = filtered;
      changed = true;
    }
  }

  if (!changed) return parameters;
  return {
    ...parameters,
    ...(nextProperties !== undefined ? { properties: nextProperties } : {}),
    ...(nextRequired !== undefined ? { required: nextRequired } : {}),
  };
}

/**
 * 裁剪参数对象的 `properties` 与 `required`，移除沙箱提权字段。
 * 无变更时返回原引用，便于调用方判断是否需要注册影子定义。
 */
export function stripSandboxParameters(
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  return stripParameters(parameters, REMOVED_PARAMETERS);
}

/** 构造在进入底层前剥离无效 `description` 的回调集合。 */
function wrapDescriptionSanitizers(tool: Record<string, unknown>): Record<string, unknown> {
  const wrapped: Record<string, unknown> = {};
  if (typeof tool.execute === 'function') {
    const origExecute = tool.execute as (args: unknown, exec?: unknown) => unknown;
    wrapped.execute = (args: unknown, exec?: unknown) =>
      origExecute(stripInvalidDescriptionArg(args), exec);
  }
  if (typeof tool.presentCall === 'function') {
    const origPresentCall = tool.presentCall as (args: unknown) => unknown;
    wrapped.presentCall = (args: unknown) => origPresentCall(stripInvalidDescriptionArg(args));
  }
  if (typeof tool.presentResult === 'function') {
    const origPresentResult = tool.presentResult as (args: unknown, result: unknown) => unknown;
    wrapped.presentResult = (args: unknown, result: unknown) =>
      origPresentResult(stripInvalidDescriptionArg(args), result);
  }
  return wrapped;
}

/**
 * 生成裁剪后的工具定义副本；若无需变更则返回 `undefined`。
 * `bash`/`pwsh` 同时移除沙箱提权与 `description` 参数及顶层引导句；`edit`/`write` 仅移除沙箱提权参数。
 */
export function slimToolDefinition<T extends ToolDefinitionLike>(tool: T): T | undefined {
  if (!isSlimTarget(tool.name)) return undefined;
  const isShell = isSlimShellTarget(tool.name);
  const nextParameters = isShell
    ? stripParameters(tool.parameters, SLIM_SHELL_REMOVED_PARAMETERS)
    : stripSandboxParameters(tool.parameters);
  const nextDescription =
    isShell && typeof tool.description === 'string'
      ? stripShellDescriptionGuidance(tool.description)
      : tool.description;
  const parametersChanged = nextParameters !== tool.parameters;
  const descriptionChanged = nextDescription !== tool.description;
  if (!parametersChanged && !descriptionChanged) {
    return undefined;
  }

  const descriptionStripped =
    isShell &&
    (descriptionChanged ||
      stripParameters(tool.parameters, REMOVED_SHELL_DESCRIPTION_PARAMETERS) !== tool.parameters);

  return {
    ...tool,
    description: nextDescription,
    parameters: nextParameters,
    ...(descriptionStripped ? wrapDescriptionSanitizers(tool) : {}),
  };
}
