/**
 * 「优化Agent工具」行：按配置装配精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash 三个能力。
 * 导出配置 schema、配置规范化与能力入口，供宿主行与测试使用。
 */
import z from '@deepseek-ai/schemastery';

import { apply as applyBashInsteadOfPwsh } from '../bash-instead-of-pwsh/index.ts';
import { apply as applyJobBackgroundWait } from '../job-background-wait/index.ts';
import { apply as applySlimToolSchema } from '../slim-tool-schema/index.ts';
import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'agent-tools';

/** 合并行装配三个能力所需的宿主服务。 */
export const inject = ['tools', 'agents', 'systemPrompt'];

/** 合并行的原始配置选项。 */
export interface AgentToolsConfig {
  /** 精简原生工具 Schema 参数，默认开启。 */
  readonly slimToolSchema?: boolean;
  /** 后台任务等待规范与 `job_output` 影子，默认开启。 */
  readonly jobBackgroundWait?: boolean;
  /** Windows 上替换 `pwsh` 为 Git Bash，默认开启。 */
  readonly bashInsteadOfPwsh?: boolean;
  /** 可选的用户本机 Git Bash 路径。 */
  readonly bashPath?: string;
}

/** 宿主解析与默认值填充使用的配置 schema。 */
export const Config: z<AgentToolsConfig> = z.object({
  slimToolSchema: z.boolean().default(true),
  jobBackgroundWait: z.boolean().default(true),
  bashInsteadOfPwsh: z.boolean().default(true),
  bashPath: z.string(),
});

/** 规范化后的配置。 */
export interface ResolvedAgentToolsConfig {
  readonly slimToolSchema: boolean;
  readonly jobBackgroundWait: boolean;
  readonly bashInsteadOfPwsh: boolean;
  readonly bashPath?: string;
}

/** 三个能力的装配入口集合，测试可替换。 */
export interface AgentToolsFeatureSet {
  readonly slimToolSchema: (host: Context) => void;
  readonly jobBackgroundWait: (host: Context) => void;
  readonly bashInsteadOfPwsh: (
    host: Context,
    config?: { readonly bashPath?: string },
  ) => Promise<void>;
}

/** 默认能力装配入口。 */
const DEFAULT_FEATURES: AgentToolsFeatureSet = {
  slimToolSchema: applySlimToolSchema,
  jobBackgroundWait: applyJobBackgroundWait,
  bashInsteadOfPwsh: applyBashInsteadOfPwsh,
};

/** 仅明确的 `false` 关闭能力，缺省与非法值回落默认开启。 */
function booleanOption(value: unknown): boolean {
  return typeof value === 'boolean' ? value : true;
}

/**
 * 规范化原始行配置：三个开关默认开启，空白路径视为未设置。
 * @param raw - 宿主传入的原始配置。
 * @returns 规范化后的配置。
 */
export function resolveAgentToolsConfig(raw: unknown): ResolvedAgentToolsConfig {
  const record = isRecord(raw) ? raw : {};
  const rawPath = record.bashPath;
  const bashPath =
    typeof rawPath === 'string' && rawPath.trim() !== '' ? rawPath.trim() : undefined;
  return {
    slimToolSchema: booleanOption(record.slimToolSchema),
    jobBackgroundWait: booleanOption(record.jobBackgroundWait),
    bashInsteadOfPwsh: booleanOption(record.bashInsteadOfPwsh),
    ...(bashPath !== undefined ? { bashPath } : {}),
  };
}

/**
 * 按配置装配三个工具能力；关闭的能力不注册监听与影子。
 * @param host - 宿主上下文。
 * @param rawConfig - 原始行配置。
 * @param features - 能力装配入口，缺省使用真实实现。
 */
export async function applyAgentTools(
  host: Context,
  rawConfig?: AgentToolsConfig,
  features: AgentToolsFeatureSet = DEFAULT_FEATURES,
): Promise<void> {
  const config = resolveAgentToolsConfig(rawConfig);
  if (config.slimToolSchema) features.slimToolSchema(host);
  if (config.jobBackgroundWait) features.jobBackgroundWait(host);
  if (config.bashInsteadOfPwsh) {
    await features.bashInsteadOfPwsh(
      host,
      config.bashPath !== undefined ? { bashPath: config.bashPath } : undefined,
    );
  }
}

/**
 * 插件启用时按配置装配三个工具能力。
 * @param ctx - 宿主上下文。
 * @param config - 行配置。
 */
export function apply(ctx: Context, config?: AgentToolsConfig): Promise<void> {
  return applyAgentTools(ctx, config);
}
