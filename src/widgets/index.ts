/**
 * 「小工具」行：按配置装配重启按钮与清理会话按钮的后端路由。
 * 导出配置 schema、配置规范化与热切换装配入口，供宿主行与测试使用。
 */
import z from '@deepseek-ai/schemastery';

import { apply as applyRestart } from '../restart/index.ts';
import { ROW_IDS } from '../rows.ts';
import { apply as applySweeper } from '../sweeper/index.ts';
import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = ROW_IDS.widgets;

/** 合并行的原始配置选项。 */
export interface WidgetsConfig {
  /** 重启按钮及其后端路由，默认开启。 */
  readonly restart?: boolean;
  /** 清理会话按钮及其后端路由，默认开启。 */
  readonly sweeper?: boolean;
}

/** 宿主配置表单只展示 volatile 字段；保存后通过 `loader/volatile-update` 实时生效。 */
export const Config = z.object({
  restart: z.boolean().default(true).volatile(),
  sweeper: z.boolean().default(true).volatile(),
});

/** 规范化后的配置。 */
export interface ResolvedWidgetsConfig {
  readonly restart: boolean;
  readonly sweeper: boolean;
}

/** 两个按钮能力的装配入口集合，测试可替换。 */
export interface WidgetsFeatureSet {
  readonly restart: (host: Context) => void;
  readonly sweeper: (host: Context) => void;
}

/** 默认按钮能力装配入口。 */
const DEFAULT_FEATURES: WidgetsFeatureSet = {
  restart: applyRestart,
  sweeper: applySweeper,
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
 * 规范化原始行配置：两个按钮开关均默认开启。
 * @param raw - 宿主传入的原始配置。
 * @returns 规范化后的配置。
 */
export function resolveWidgetsConfig(raw: unknown): ResolvedWidgetsConfig {
  const record = isRecord(raw) ? raw : {};
  return {
    restart: booleanOption(record.restart),
    sweeper: booleanOption(record.sweeper),
  };
}

/** 能力键。 */
type WidgetFeatureKey = 'restart' | 'sweeper';

/** 可等待、可释放的子插件 fiber 最小结构。 */
interface MountedFeature {
  readonly fiber: {
    await?(): Promise<unknown>;
    dispose(): Promise<void> | void;
  };
}

/** 按配置声明装配一个按钮后端子插件。 */
function mountFeature(
  ctx: Context,
  key: WidgetFeatureKey,
  features: WidgetsFeatureSet,
): MountedFeature {
  const fiber = ctx.plugin(
    {
      name: `widgets/${key}`,
      apply: (scope) => features[key](scope),
    },
    undefined,
  );
  return { fiber: fiber as unknown as MountedFeature['fiber'] };
}

/**
 * 插件启用时按配置装配重启与清理路由，并在 volatile 配置更新时串行热切换。
 * 关闭的选项释放对应子插件与路由，另一按钮保持不变。
 * @param ctx - 宿主上下文。
 * @param config - 行配置，字段可以是宿主 volatile 引用。
 * @param features - 能力装配入口，缺省使用真实实现。
 */
export async function apply(
  ctx: Context,
  config?: WidgetsConfig,
  features: WidgetsFeatureSet = DEFAULT_FEATURES,
): Promise<void> {
  const mounted = new Map<WidgetFeatureKey, MountedFeature>();
  const keys: readonly WidgetFeatureKey[] = ['restart', 'sweeper'];
  let serial: Promise<void> = Promise.resolve();
  let disposed = false;

  const disposeFeature = async (key: WidgetFeatureKey): Promise<void> => {
    const entry = mounted.get(key);
    if (entry === undefined) return;
    mounted.delete(key);
    await entry.fiber.dispose();
  };

  const sync = async (): Promise<void> => {
    if (disposed) return;
    const next = resolveWidgetsConfig(config);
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
        ctx.logger?.warn?.(`widgets: failed to apply updated config: ${String(error)}`);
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
    'widgets: feature lifecycle',
  );

  await enqueue();
}
