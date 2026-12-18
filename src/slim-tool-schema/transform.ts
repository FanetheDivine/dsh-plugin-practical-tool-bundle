/**
 * 工具 Schema 纯变换：移除 `bash`/`pwsh`/`edit`/`write` 参数中的 `sandbox_permissions` 与 `justification`。
 * 保留工具原有的顶层描述、执行回调、输出契约、呈现回调与其他参数字段。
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

/** 始终移除的沙箱提权参数名。 */
export const REMOVED_PARAMETERS = ['sandbox_permissions', 'justification'] as const;

/** 最小工具定义结构：保留全部运行时属性，仅读取与覆写 `parameters`。 */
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

/**
 * 生成裁剪后的工具定义副本；若无需变更则返回 `undefined`。
 * 浅克隆保留原定义的顶层 `description`、`execute`、`output`、`presentCall`、`presentResult`、`isConcurrencySafe` 等全部成员。
 */
export function slimToolDefinition<T extends ToolDefinitionLike>(tool: T): T | undefined {
  if (!isSlimTarget(tool.name)) return undefined;
  const nextParameters = stripSandboxParameters(tool.parameters);
  if (nextParameters === tool.parameters) {
    return undefined;
  }
  return {
    ...tool,
    parameters: nextParameters,
  };
}
