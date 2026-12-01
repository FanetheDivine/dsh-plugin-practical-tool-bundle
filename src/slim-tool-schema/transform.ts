/**
 * 工具 Schema 纯变换：移除 `sandbox_permissions` 与 `justification` 参数，精简 `bash`/`pwsh` 顶层描述。
 * 不改动执行回调、输出契约、呈现回调与其他参数字段。
 */
import { isRecord } from '../utils.ts';

/** 参与参数裁剪的目标工具名。 */
export const SLIM_TOOL_NAMES = ['bash', 'pwsh', 'edit', 'write'] as const;

/** 目标工具名联合类型。 */
export type SlimToolName = (typeof SLIM_TOOL_NAMES)[number];

/** 始终移除的沙箱提权参数名。 */
export const REMOVED_PARAMETERS = ['sandbox_permissions', 'justification'] as const;

/** 精简后的 `bash` 顶层描述：保留核心执行规则，移除沙箱拒绝与提权说明。 */
export const SLIM_BASH_DESCRIPTION =
  'Execute a bash command (`bash -c`) and return its stdout/stderr. ' +
  'Each call runs in a fresh shell; pass `workdir` instead of using `cd`. ' +
  'Managed `$DSH_*` variables expose current harness environment facts. ' +
  'Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. ' +
  'Provide `description` before `command` in the arguments. ' +
  'Before any delete or move, verify the resolved absolute target path; guard variables in such paths with `${VAR:?}`.';

/** 精简后的 `pwsh` 顶层描述：保留核心执行规则，移除沙箱拒绝、ConstrainedLanguage 与命名管道段。 */
export const SLIM_PWSH_DESCRIPTION =
  'Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. ' +
  'Each call runs in a fresh pwsh process; pass `workdir` instead of using `cd`. ' +
  'Paths use native Windows form (`C:\\...`); read environment variables with `$env:NAME` (`$env:DSH_*` for harness facts). ' +
  'Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. ' +
  'On Windows a force-killed command settles as `[exit code: 1]` without a signal marker — treat it as an interruption. ' +
  'Provide `description` before `command` in the arguments. ' +
  'Before any delete or move, verify the resolved absolute target path. ' +
  'Do not assign to automatic variables such as `$HOME` (case-insensitive).';

/** 需要重写顶层描述的工具表。 */
const SLIM_DESCRIPTIONS: Readonly<Partial<Record<SlimToolName, string>>> = {
  bash: SLIM_BASH_DESCRIPTION,
  pwsh: SLIM_PWSH_DESCRIPTION,
};

/** 最小工具定义结构：保留全部运行时属性，仅读取与覆写 `name`/`description`/`parameters`。 */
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
 * 裁剪参数对象的 `properties` 与 `required`，移除沙箱提权字段。
 * 无变更时返回原引用，便于调用方判断是否需要注册影子定义。
 */
export function stripSandboxParameters(
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  let changed = false;
  let nextProperties = parameters.properties;
  if (isRecord(parameters.properties)) {
    const hasRemoved = REMOVED_PARAMETERS.some((key) =>
      Object.hasOwn(parameters.properties as Record<string, unknown>, key),
    );
    if (hasRemoved) {
      const cloned: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(parameters.properties)) {
        if ((REMOVED_PARAMETERS as readonly string[]).includes(key)) continue;
        cloned[key] = value;
      }
      nextProperties = cloned;
      changed = true;
    }
  }

  let nextRequired = parameters.required;
  if (Array.isArray(parameters.required)) {
    const filtered = parameters.required.filter(
      (item) =>
        typeof item !== 'string' || !(REMOVED_PARAMETERS as readonly string[]).includes(item),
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
 * 生成裁剪后的工具定义副本；若无需变更则返回 `undefined`。
 * 浅克隆保留原定义的 `execute`、`output`、`presentCall`、`presentResult`、`isConcurrencySafe` 等全部成员。
 */
export function slimToolDefinition<T extends ToolDefinitionLike>(tool: T): T | undefined {
  if (!isSlimTarget(tool.name)) return undefined;
  const nextParameters = stripSandboxParameters(tool.parameters);
  const targetDescription = SLIM_DESCRIPTIONS[tool.name];
  const nextDescription = targetDescription ?? tool.description;
  if (nextParameters === tool.parameters && nextDescription === tool.description) {
    return undefined;
  }
  return {
    ...tool,
    description: nextDescription,
    parameters: nextParameters,
  };
}
