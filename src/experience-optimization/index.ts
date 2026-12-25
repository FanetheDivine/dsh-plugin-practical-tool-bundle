/**
 * 「体验优化」行：按配置装配侧栏能力增强、Shell 保持连接、禁止过渡动画、加载项目 Claude 技能、推理报错自动重试与拓展 Turn Fork。
 * 导出配置 schema、配置规范化与热切换装配入口，供宿主行与测试使用。
 */
import z from '@deepseek-ai/schemastery';

import { apply as applyClaudeSkills } from '../claude-skills/index.ts';
import { apply as applyReasoningReset } from '../reasoning-reset/index.ts';
import { ROW_IDS } from '../rows.ts';
import { apply as applySidebarFileTools } from '../sidebar-file-tools/index.ts';
import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = ROW_IDS.experienceOptimization;

/** 合并行的原始配置选项。 */
export interface ExperienceOptimizationConfig {
  /** 侧栏文件编辑、文件操作、引用与 Shell 快捷键增强，默认开启。 */
  readonly sidebarFileTools?: boolean;
  /** 终端标签页保持挂载不断连，默认开启。 */
  readonly keepTerminalMounted?: boolean;
  /** 关闭左右侧栏展开收起渐变与过渡动画，默认开启。 */
  readonly disableTransitions?: boolean;
  /** 加载项目 `.claude/skills` 技能目录，默认开启。 */
  readonly claudeSkills?: boolean;
  /** 历史推理块报错时自动去除并重试，默认开启。 */
  readonly reasoningReset?: boolean;
  /** 让全部已渲染的 Turn 尾部 Fork 按钮均保持可用，默认开启。 */
  readonly extendTurnFork?: boolean;
}

/** 宿主配置表单只展示 volatile 字段；保存后通过 `loader/volatile-update` 实时生效。 */
export const Config = z.object({
  sidebarFileTools: z.boolean().default(true).volatile(),
  keepTerminalMounted: z.boolean().default(true).volatile(),
  disableTransitions: z.boolean().default(true).volatile(),
  claudeSkills: z.boolean().default(true).volatile(),
  reasoningReset: z.boolean().default(true).volatile(),
  extendTurnFork: z.boolean().default(true).volatile(),
});

/** 规范化后的配置。 */
export interface ResolvedExperienceOptimizationConfig {
  readonly sidebarFileTools: boolean;
  readonly keepTerminalMounted: boolean;
  readonly disableTransitions: boolean;
  readonly claudeSkills: boolean;
  readonly reasoningReset: boolean;
  readonly extendTurnFork: boolean;
}

/** 后端三个子能力的装配入口集合，测试可替换。 */
export interface ExperienceOptimizationFeatureSet {
  readonly sidebarFileTools: (host: Context) => void;
  readonly claudeSkills: (host: Context) => void;
  readonly reasoningReset: (host: Context) => void;
}

/** 默认后端子能力装配入口。 */
const DEFAULT_FEATURES: ExperienceOptimizationFeatureSet = {
  sidebarFileTools: applySidebarFileTools,
  claudeSkills: applyClaudeSkills,
  reasoningReset: applyReasoningReset,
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
 * 规范化原始行配置：六项开关均默认开启。
 * @param raw - 宿主传入的原始配置。
 * @returns 规范化后的配置。
 */
export function resolveExperienceOptimizationConfig(
  raw: unknown,
): ResolvedExperienceOptimizationConfig {
  const record = isRecord(raw) ? raw : {};
  return {
    sidebarFileTools: booleanOption(record.sidebarFileTools),
    keepTerminalMounted: booleanOption(record.keepTerminalMounted),
    disableTransitions: booleanOption(record.disableTransitions),
    claudeSkills: booleanOption(record.claudeSkills),
    reasoningReset: booleanOption(record.reasoningReset),
    extendTurnFork: booleanOption(record.extendTurnFork),
  };
}

/** 拥有后端子插件的能力键。 */
type BackendFeatureKey = 'sidebarFileTools' | 'claudeSkills' | 'reasoningReset';

/** 可等待、可释放的子插件 fiber 最小结构。 */
interface MountedFeature {
  readonly fiber: {
    await?(): Promise<unknown>;
    dispose(): Promise<void> | void;
  };
}

/** 按配置声明装配一个后端能力子插件。 */
function mountFeature(
  ctx: Context,
  key: BackendFeatureKey,
  features: ExperienceOptimizationFeatureSet,
): MountedFeature {
  const inject =
    key === 'claudeSkills' ? ['skills'] : key === 'reasoningReset' ? ['sessions'] : undefined;
  const fiber = ctx.plugin(
    {
      name: `experience-optimization/${key}`,
      ...(inject !== undefined ? { inject } : {}),
      apply: (scope) => features[key](scope),
    },
    undefined,
  );
  return { fiber: fiber as unknown as MountedFeature['fiber'] };
}

/**
 * 插件启用时按配置装配后端子能力，并在 volatile 配置更新时串行热切换。
 * 关闭的选项仅释放对应子插件，其余能力保持运行。
 * @param ctx - 宿主上下文。
 * @param config - 行配置，字段可以是宿主 volatile 引用。
 * @param features - 后端能力装配入口，缺省使用真实实现。
 */
export async function apply(
  ctx: Context,
  config?: ExperienceOptimizationConfig,
  features: ExperienceOptimizationFeatureSet = DEFAULT_FEATURES,
): Promise<void> {
  const mounted = new Map<BackendFeatureKey, MountedFeature>();
  const keys: readonly BackendFeatureKey[] = ['sidebarFileTools', 'claudeSkills', 'reasoningReset'];
  let serial: Promise<void> = Promise.resolve();
  let disposed = false;

  const disposeFeature = async (key: BackendFeatureKey): Promise<void> => {
    const entry = mounted.get(key);
    if (entry === undefined) return;
    mounted.delete(key);
    await entry.fiber.dispose();
  };

  const sync = async (): Promise<void> => {
    if (disposed) return;
    const next = resolveExperienceOptimizationConfig(config);
    for (const key of keys) {
      if (!next[key]) {
        await disposeFeature(key);
        continue;
      }
      if (mounted.has(key)) continue;
      const entry = mountFeature(ctx, key, features);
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
        ctx.logger?.warn?.(
          `experience-optimization: failed to apply updated config: ${String(error)}`,
        );
      });
    }) as never,
  );
  ctx.effect(
    () => async () => {
      disposed = true;
      offVolatile?.();
      await serial.catch(() => undefined);
      await Promise.allSettled([...mounted.keys()].map((key) => disposeFeature(key)));
    },
    'experience-optimization: feature lifecycle',
  );

  await enqueue();
}
