/**
 * 后台任务等待行：在提示词装配瀑布上把宿主的 `tool:jobs` 段替换为统一等待规则，
 * 并在可见 `job_output` 的原生与 PTC 会话作用域内移除 `wait`/`timeout_ms` 参数与改写描述。
 * 停用时随 fiber 同步释放提示词监听与全部作用域影子。
 */
import type { Context } from '../types.ts';
import { HOST_SECTION_NAME, JOB_TOOL_NAMES, JOB_WAIT_RULE } from './rule.ts';
import {
  installJobOutputShadows,
  type JobAgentLike,
  type JobAgentRegistryLike,
  type JobShadowHostContext,
  type JobToolDefinitionLike,
  type JobToolsServiceLike,
  resolveJobOutput,
  slimJobOutputDefinition,
  stripWaitArgs,
  stripWaitParameters,
  syncAgentJobOutput,
} from './shadow.ts';

export type {
  JobAgentLike,
  JobAgentRegistryLike,
  JobShadowHostContext,
  JobToolDefinitionLike,
  JobToolsServiceLike,
};
export {
  installJobOutputShadows,
  resolveJobOutput,
  slimJobOutputDefinition,
  stripWaitArgs,
  stripWaitParameters,
  syncAgentJobOutput,
};

/** PTC 根在提示词中声明程序绑定的段名。 */
export const PTC_SDK_SECTION = 'tools:sdk';

/**
 * 判断 PTC SDK 段是否声明了指定工具绑定。
 * @param text - `tools:sdk` 段文本。
 * @param toolName - 工具名。
 * @returns 存在顶层属性声明时为 true。
 */
export function declaresSdkTool(text: string, toolName: string): boolean {
  const escaped = toolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const quoted = JSON.stringify(toolName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `(?:^[ \\t]{2}${escaped}(?:\\?)?\\s*:|^tools\\.${escaped}\\s*:|^tools\\[${quoted}\\]\\s*:)`,
    'm',
  ).test(text);
}

/** 插件名，与 cordis.patch.yml 的行 id 一致。 */
export const name = 'job-background-wait';

/** 依赖提示词服务、工具注册表与 live Agent 注册表。 */
export const inject = ['systemPrompt', 'tools', 'agents'];

/** 装配结果中的一段。 */
export interface AssembledSectionLike {
  readonly name: string;
  readonly text: string;
  readonly interpolate?: boolean;
}

/** 装配结果中的一段动态上下文。 */
export interface AssembledContextLike {
  readonly name: string;
  readonly text: string;
  readonly interpolate?: boolean;
}

/** 装配结果，只列本行读取与返回的字段。 */
export interface PromptPresentationLike {
  readonly sections: readonly AssembledSectionLike[];
  readonly contexts: readonly AssembledContextLike[];
  readonly variables: Readonly<Record<string, string | undefined>>;
}

/** 一个工具声明的最小子集。 */
export interface ToolDeclarationLike {
  readonly name: string;
}

/** 模型步声明的工具集。 */
export interface ToolStepLike {
  readonly declarations: readonly ToolDeclarationLike[];
}

/** 一次装配的上下文，只列本行读取的字段。 */
export interface AssembleContextLike {
  readonly scope?: unknown;
  readonly toolStep?: ToolStepLike;
}

/** 瀑布下游的续接函数。 */
type AssembleNext = () => Promise<PromptPresentationLike>;

/** 宿主瀑布监听的签名。 */
export type AssembleListener = (
  assembly: PromptPresentationLike,
  context: AssembleContextLike,
  next: AssembleNext,
) => Promise<PromptPresentationLike>;

/** 本行用到的宿主上下文。 */
interface HostContext extends JobShadowHostContext {
  on(event: 'system-prompt/assemble', listener: AssembleListener): () => void;
  on(event: string, listener: (...args: never[]) => unknown): () => void;
}

/**
 * 会话是否可见任一后台任务工具。
 * @param context - 本次装配的上下文，缺 `toolStep` 时视为不可见。
 * @param assembly - 装配结果，用于识别 PTC 根在 SDK 段声明的绑定。
 */
export function hasJobTools(
  context: AssembleContextLike,
  assembly?: PromptPresentationLike,
): boolean {
  const declarations = context.toolStep?.declarations;
  if (declarations === undefined) return false;
  if (
    declarations.some((declaration) =>
      JOB_TOOL_NAMES.some((toolName) => declaration.name === toolName),
    )
  ) {
    return true;
  }
  const sdk = assembly?.sections.find((section) => section.name === PTC_SDK_SECTION);
  if (sdk === undefined) return false;
  return JOB_TOOL_NAMES.some((toolName) => declaresSdkTool(sdk.text, toolName));
}

/**
 * 把 `tool:jobs` 段的文本换成等待规则；条件不满足时原样返回。
 * @param assembly - 下游返回的装配结果。
 * @param context - 本次装配的上下文。
 */
export function replaceJobRule(
  assembly: PromptPresentationLike,
  context: AssembleContextLike,
): PromptPresentationLike {
  if (!hasJobTools(context, assembly)) return assembly;
  const target = assembly.sections.findIndex((section) => section.name === HOST_SECTION_NAME);
  if (target < 0) return assembly;
  return {
    ...assembly,
    sections: assembly.sections.map((section, index) =>
      index === target ? { ...section, text: JOB_WAIT_RULE } : section,
    ),
  };
}

/**
 * 插件启用时注册提示词瀑布监听与 `job_output` 影子同步，卸载时随 fiber 释放。
 * @param ctx - 宿主上下文。
 */
export function apply(ctx: Context): void {
  const host = ctx as unknown as HostContext;
  ctx.effect(
    () =>
      host.on('system-prompt/assemble', async (_assembly, context, next) => {
        const result = await next();
        return replaceJobRule(result, context);
      }),
    'job-background-wait: prompt',
  );
  ctx.effect(() => installJobOutputShadows(host), 'job-background-wait: job_output shadow');
}
