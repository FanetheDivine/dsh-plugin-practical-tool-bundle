/**
 * 「Agent优化」行：按配置装配精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash 三个能力。
 * 导出配置 schema、配置规范化与能力入口，供宿主行与测试使用。
 */
import z from '@deepseek-ai/schemastery';

import { apply as applyBashInsteadOfPwsh } from '../bash-instead-of-pwsh/index.ts';
import { apply as applyChangeWorkdir } from '../change-workdir/index.ts';
import { apply as applyJobBackgroundWait } from '../job-background-wait/index.ts';
import { apply as applySlimToolSchema } from '../slim-tool-schema/index.ts';
import { bindToolsChangeHost, type ToolsChangeEventHost } from '../tool-change-coordinator.ts';
import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'agent-optimization';

/** 合并行装配三个能力所需的宿主服务。 */
export const inject = ['tools', 'agents', 'systemPrompt'];

/** 合并行的原始配置选项。 */
export interface AgentOptimizationConfig {
  /** 精简原生工具 Schema 参数，默认开启。 */
  readonly slimToolSchema?: boolean;
  /** 后台任务等待规范与 `job_output` 影子，默认开启。 */
  readonly jobBackgroundWait?: boolean;
  /** Windows 上替换 `pwsh` 为 Git Bash，默认开启。 */
  readonly bashInsteadOfPwsh?: boolean;
  /** 注册 `change_workdir` 工具并移除 `bash`/`pwsh` 的 `workdir` 参数，默认开启。 */
  readonly changeWorkdir?: boolean;
  /** 可选的用户本机 Git Bash 路径。 */
  readonly bashPath?: string;
}

/** 宿主配置表单只展示 volatile 字段；保存后通过 `loader/volatile-update` 实时生效。 */
export const Config = z.object({
  slimToolSchema: z.boolean().default(true).volatile(),
  jobBackgroundWait: z.boolean().default(true).volatile(),
  bashInsteadOfPwsh: z.boolean().default(true).volatile(),
  changeWorkdir: z.boolean().default(true).volatile(),
  bashPath: z.string().volatile(),
});

/** 规范化后的配置。 */
export interface ResolvedAgentOptimizationConfig {
  readonly slimToolSchema: boolean;
  readonly jobBackgroundWait: boolean;
  readonly bashInsteadOfPwsh: boolean;
  readonly changeWorkdir: boolean;
  readonly bashPath?: string;
}

/** 四个能力的装配入口集合，测试可替换。 */
export interface AgentOptimizationFeatureSet {
  readonly slimToolSchema: (host: Context) => void;
  readonly jobBackgroundWait: (host: Context) => void;
  readonly bashInsteadOfPwsh: (
    host: Context,
    config?: { readonly bashPath?: string },
  ) => Promise<void>;
  readonly changeWorkdir: (host: Context) => void;
}

/** 默认能力装配入口。 */
const DEFAULT_FEATURES: AgentOptimizationFeatureSet = {
  slimToolSchema: applySlimToolSchema,
  jobBackgroundWait: applyJobBackgroundWait,
  bashInsteadOfPwsh: applyBashInsteadOfPwsh,
  changeWorkdir: applyChangeWorkdir,
};

/** 读取配置字段：宿主 volatile 字段带 `.get()`，普通配置直接使用。 */
function configValue(value: unknown): unknown {
  if (typeof value === 'object' && value !== null) {
    const getter = (value as { get?: unknown }).get;
    if (typeof getter === 'function') {
      try {
        return (getter as () => unknown).call(value);
      } catch {
        return undefined;
      }
    }
  }
  return value;
}

/** 仅明确的 `false` 关闭能力，缺省与非法值回落默认开启。 */
function booleanOption(value: unknown): boolean {
  const resolved = configValue(value);
  return typeof resolved === 'boolean' ? resolved : true;
}

/**
 * 规范化原始行配置：三个开关默认开启，空白路径视为未设置。
 * @param raw - 宿主传入的原始配置。
 * @returns 规范化后的配置。
 */
export function resolveAgentOptimizationConfig(raw: unknown): ResolvedAgentOptimizationConfig {
  const record = isRecord(raw) ? raw : {};
  const rawPath = configValue(record.bashPath);
  const bashPath =
    typeof rawPath === 'string' && rawPath.trim() !== '' ? rawPath.trim() : undefined;
  return {
    slimToolSchema: booleanOption(record.slimToolSchema),
    jobBackgroundWait: booleanOption(record.jobBackgroundWait),
    bashInsteadOfPwsh: booleanOption(record.bashInsteadOfPwsh),
    changeWorkdir: booleanOption(record.changeWorkdir),
    ...(bashPath !== undefined ? { bashPath } : {}),
  };
}

/**
 * 按配置装配四个工具能力；关闭的能力不注册监听、工具与影子。
 * @param host - 宿主上下文。
 * @param rawConfig - 原始行配置。
 * @param features - 能力装配入口，缺省使用真实实现。
 */
export async function applyAgentOptimization(
  host: Context,
  rawConfig?: AgentOptimizationConfig,
  features: AgentOptimizationFeatureSet = DEFAULT_FEATURES,
): Promise<void> {
  const config = resolveAgentOptimizationConfig(rawConfig);
  if (config.slimToolSchema) features.slimToolSchema(host);
  if (config.jobBackgroundWait) features.jobBackgroundWait(host);
  if (config.bashInsteadOfPwsh) {
    await features.bashInsteadOfPwsh(
      host,
      config.bashPath !== undefined ? { bashPath: config.bashPath } : undefined,
    );
  }
  if (config.changeWorkdir) features.changeWorkdir(host);
}

/** 能力键。 */
type FeatureKey = 'slimToolSchema' | 'jobBackgroundWait' | 'bashInsteadOfPwsh' | 'changeWorkdir';

/** 可等待、可释放的子插件 fiber 最小结构。 */
interface MountedFeature {
  readonly fiber: {
    await?(): Promise<unknown>;
    dispose(): Promise<void> | void;
  };
  readonly bashPath?: string | undefined;
}

/** 按配置声明装配一个能力子插件。 */
function mountFeature(
  ctx: Context,
  key: FeatureKey,
  config: ResolvedAgentOptimizationConfig,
  features: AgentOptimizationFeatureSet,
): MountedFeature {
  const inject =
    key === 'slimToolSchema'
      ? ['tools', 'agents']
      : key === 'jobBackgroundWait'
        ? ['systemPrompt', 'tools', 'agents']
        : key === 'changeWorkdir'
          ? ['tools', 'agents', 'workingDirectory']
          : ['agents', 'systemPrompt'];
  const applyFeature = (scope: Context): void | Promise<void> => {
    if (key === 'slimToolSchema') return features.slimToolSchema(scope);
    if (key === 'jobBackgroundWait') return features.jobBackgroundWait(scope);
    if (key === 'changeWorkdir') return features.changeWorkdir(scope);
    return features.bashInsteadOfPwsh(
      scope,
      config.bashPath !== undefined ? { bashPath: config.bashPath } : undefined,
    );
  };
  const fiber = ctx.plugin(
    {
      name: `agent-optimization/${key}`,
      inject,
      apply: (scope) => applyFeature(scope),
    },
    undefined,
  );
  return {
    fiber: fiber as unknown as MountedFeature['fiber'],
    ...(key === 'bashInsteadOfPwsh' ? { bashPath: config.bashPath } : {}),
  };
}

/**
 * 插件启用时按配置装配三个工具能力，并在 volatile 配置更新时热切换能力子插件。
 * 关闭的选项释放对应子插件，其余能力保持不变。
 * @param ctx - 宿主上下文。
 * @param config - 行配置，字段可以是宿主 volatile 引用。
 * @param features - 能力装配入口，缺省使用真实实现。
 */
export async function apply(
  ctx: Context,
  config?: AgentOptimizationConfig,
  features: AgentOptimizationFeatureSet = DEFAULT_FEATURES,
): Promise<void> {
  const mounted = new Map<FeatureKey, MountedFeature>();
  const keys: readonly FeatureKey[] = [
    'slimToolSchema',
    'jobBackgroundWait',
    'bashInsteadOfPwsh',
    'changeWorkdir',
  ];
  let serial: Promise<void> = Promise.resolve();
  let disposed = false;
  // 根行绑定宿主监听，避免能力子插件热切换时把监听挂到已释放的子上下文。
  const unbindHost = bindToolsChangeHost(ctx as unknown as ToolsChangeEventHost);

  const disposeFeature = async (key: FeatureKey): Promise<void> => {
    const entry = mounted.get(key);
    if (entry === undefined) return;
    mounted.delete(key);
    await entry.fiber.dispose();
  };

  const sync = async (): Promise<void> => {
    if (disposed) return;
    const next = resolveAgentOptimizationConfig(config);
    for (const key of keys) {
      const enabled = next[key];
      if (!enabled) {
        await disposeFeature(key);
        continue;
      }
      if (key === 'bashInsteadOfPwsh') {
        const current = mounted.get(key);
        if (current !== undefined && current.bashPath !== next.bashPath) await disposeFeature(key);
      }
      if (mounted.has(key)) continue;
      const entry = mountFeature(ctx, key, next, features);
      mounted.set(key, entry);
      await entry.fiber.await?.();
    }
  };

  const enqueue = (): Promise<void> => {
    const task = serial.then(sync, sync);
    serial = task.catch(() => undefined);
    return task;
  };

  const offVolatile = ctx.on(
    'loader/volatile-update' as never,
    (() => {
      void enqueue().catch((error: unknown) => {
        ctx.logger?.warn?.(`agent-optimization: failed to apply updated config: ${String(error)}`);
      });
    }) as never,
  );
  ctx.effect(
    () => async () => {
      disposed = true;
      offVolatile?.();
      await serial.catch(() => undefined);
      await Promise.allSettled([...mounted.keys()].map((key) => disposeFeature(key)));
      unbindHost();
    },
    'agent-optimization: feature lifecycle',
  );

  await enqueue();
}
