// 合并「小工具」行测试：配置规范化、Volatile 解包、双按钮路由子插件热切换与整行释放。
import { describe, expect, it, vi } from 'vitest';

import type { Context } from '../src/types.ts';
import {
  apply,
  Config,
  name,
  resolveWidgetsConfig,
  type WidgetsFeatureSet,
} from '../src/widgets.ts';
import { makeCtx } from './helpers.ts';

/** 冲刷挂起的微任务队列，等待串行热切换与异步释放完成。 */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

/** 造一个支持读取与更新的 Volatile 引用。 */
function makeVolatile<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

/** 造一个记录子插件挂载与释放的宿主模拟上下文。 */
function makePluginHost() {
  const ctx = makeCtx();
  const mounted: Array<{ name?: string | undefined; disposed: boolean }> = [];

  (ctx as unknown as Record<string, unknown>).plugin = (plugin: {
    name?: string;
    apply: (scope: Context) => unknown;
  }) => {
    const scope = makeCtx();
    const record = { name: plugin.name, disposed: false };
    mounted.push(record);
    const result = plugin.apply(scope);
    return {
      await: () => Promise.resolve(result),
      dispose: async () => {
        if (record.disposed) return;
        record.disposed = true;
        scope._dispose();
      },
    };
  };

  return { ctx, mounted };
}

describe('widgets', () => {
  it('导出预期行名与 volatile 配置 schema', () => {
    expect(name).toBe('widgets');
    expect(Config).toBeDefined();
  });

  it('resolveWidgetsConfig 默认开启全部 2 项并解包 Volatile 与非法值', () => {
    expect(resolveWidgetsConfig(undefined)).toEqual({ restart: true, sweeper: true });
    expect(resolveWidgetsConfig(null)).toEqual({ restart: true, sweeper: true });
    expect(
      resolveWidgetsConfig({
        restart: makeVolatile(false),
        sweeper: 'invalid',
      }),
    ).toEqual({
      restart: false,
      sweeper: true,
    });
    expect(
      resolveWidgetsConfig({
        restart: {
          get() {
            throw new Error('broken');
          },
        },
        sweeper: false,
      }),
    ).toEqual({
      restart: true,
      sweeper: false,
    });
  });

  it('按开关独立装配重启与清理子插件并支持单按钮热切换', async () => {
    const { ctx, mounted } = makePluginHost();
    const features: WidgetsFeatureSet = {
      restart: vi.fn(),
      sweeper: vi.fn(),
    };
    const restartRef = makeVolatile(true);
    const sweeperRef = makeVolatile(true);

    await apply(
      ctx,
      {
        restart: restartRef as unknown as boolean,
        sweeper: sweeperRef as unknown as boolean,
      },
      features,
    );
    expect(mounted.map((item) => item.name)).toEqual(['widgets/restart', 'widgets/sweeper']);
    expect(features.restart).toHaveBeenCalledTimes(1);
    expect(features.sweeper).toHaveBeenCalledTimes(1);

    // 仅关闭 restart：sweeper 保持运行不重建。
    restartRef.set(false);
    ctx._emit('loader/volatile-update');
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(true);
    expect(mounted[1]?.disposed).toBe(false);
    expect(features.sweeper).toHaveBeenCalledTimes(1);

    // 重新开启 restart：仅重新挂载 restart。
    restartRef.set(true);
    ctx._emit('loader/volatile-update');
    await flushMicrotasks();
    expect(mounted).toHaveLength(3);
    expect(mounted[2]?.name).toBe('widgets/restart');
    expect(features.restart).toHaveBeenCalledTimes(2);

    // 整行卸载释放全部子插件。
    ctx._dispose();
    await flushMicrotasks();
    expect(mounted.every((item) => item.disposed)).toBe(true);
  });
});
