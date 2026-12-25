// 合并「体验优化」行测试：配置规范化、Volatile 解包、子插件按开关热切换与整行释放。
import { describe, expect, it, vi } from 'vitest';

import {
  apply,
  Config,
  type ExperienceOptimizationFeatureSet,
  name,
  resolveExperienceOptimizationConfig,
} from '../src/experience-optimization.ts';
import type { Context } from '../src/types.ts';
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
  const mounted: Array<{
    name?: string | undefined;
    inject?: readonly string[] | undefined;
    disposed: boolean;
  }> = [];

  (ctx as unknown as Record<string, unknown>).plugin = (plugin: {
    name?: string;
    inject?: readonly string[];
    apply: (scope: Context) => unknown;
  }) => {
    const scope = makeCtx();
    const record = { name: plugin.name, inject: plugin.inject, disposed: false };
    mounted.push(record);
    const result = plugin.apply(scope);
    return {
      await: () => Promise.resolve(result),
      dispose: async () => {
        if (record.disposed) return;
        record.disposed = true;
        await scope._dispose();
      },
    };
  };

  return { ctx, mounted };
}

describe('experience-optimization', () => {
  it('导出预期行名与 volatile 配置 schema', () => {
    expect(name).toBe('experience-optimization');
    expect(Config).toBeDefined();
  });

  it('resolveExperienceOptimizationConfig 默认开启全部 6 项并解包 Volatile 与非法值', () => {
    expect(resolveExperienceOptimizationConfig(undefined)).toEqual({
      sidebarFileTools: true,
      keepTerminalMounted: true,
      disableTransitions: true,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: true,
    });
    expect(resolveExperienceOptimizationConfig('not-an-object')).toEqual({
      sidebarFileTools: true,
      keepTerminalMounted: true,
      disableTransitions: true,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: true,
    });
    expect(
      resolveExperienceOptimizationConfig({
        sidebarFileTools: false,
        keepTerminalMounted: makeVolatile(false),
        disableTransitions: 'invalid',
        claudeSkills: makeVolatile(true),
        reasoningReset: {
          get() {
            throw new Error('broken');
          },
        },
        extendTurnFork: makeVolatile(false),
      }),
    ).toEqual({
      sidebarFileTools: false,
      keepTerminalMounted: false,
      disableTransitions: true,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: false,
    });
  });

  it('按开关装配后端子插件并声明各自所需服务注入', async () => {
    const { ctx, mounted } = makePluginHost();
    const features: ExperienceOptimizationFeatureSet = {
      sidebarFileTools: vi.fn(),
      claudeSkills: vi.fn(),
      reasoningReset: vi.fn(),
    };

    await apply(
      ctx,
      { sidebarFileTools: true, claudeSkills: false, reasoningReset: true },
      features,
    );

    expect(mounted.map((item) => ({ name: item.name, inject: item.inject }))).toEqual([
      { name: 'experience-optimization/sidebarFileTools', inject: undefined },
      { name: 'experience-optimization/reasoningReset', inject: ['sessions'] },
    ]);
    expect(features.sidebarFileTools).toHaveBeenCalledTimes(1);
    expect(features.claudeSkills).not.toHaveBeenCalled();
    expect(features.reasoningReset).toHaveBeenCalledTimes(1);

    ctx._dispose();
    await flushMicrotasks();
    expect(mounted.every((item) => item.disposed)).toBe(true);
  });

  it('loader/volatile-update 热切换单个开关只重建对应子插件，其余子插件保持运行', async () => {
    const { ctx, mounted } = makePluginHost();
    const features: ExperienceOptimizationFeatureSet = {
      sidebarFileTools: vi.fn(),
      claudeSkills: vi.fn(),
      reasoningReset: vi.fn(),
    };
    const sidebarRef = makeVolatile(true);
    const claudeRef = makeVolatile(true);
    const reasoningRef = makeVolatile(true);

    await apply(
      ctx,
      {
        sidebarFileTools: sidebarRef as unknown as boolean,
        keepTerminalMounted: makeVolatile(true) as unknown as boolean,
        disableTransitions: makeVolatile(true) as unknown as boolean,
        claudeSkills: claudeRef as unknown as boolean,
        reasoningReset: reasoningRef as unknown as boolean,
      },
      features,
    );
    expect(mounted).toHaveLength(3);

    // 仅关闭 claudeSkills：只有它被释放，其余两项不重建。
    claudeRef.set(false);
    ctx._emit('loader/volatile-update');
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(false);
    expect(mounted[1]?.disposed).toBe(true);
    expect(mounted[2]?.disposed).toBe(false);
    expect(features.sidebarFileTools).toHaveBeenCalledTimes(1);
    expect(features.reasoningReset).toHaveBeenCalledTimes(1);

    // 重新开启 claudeSkills：只补挂 claudeSkills。
    claudeRef.set(true);
    ctx._emit('loader/volatile-update');
    await flushMicrotasks();
    expect(mounted).toHaveLength(4);
    expect(mounted[3]?.name).toBe('experience-optimization/claudeSkills');
    expect(mounted[3]?.inject).toEqual(['skills']);
    expect(features.claudeSkills).toHaveBeenCalledTimes(2);

    // 整行释放后忽略后续 volatile 事件。
    ctx._dispose();
    await flushMicrotasks();
    expect(mounted.every((item) => item.disposed)).toBe(true);
    sidebarRef.set(false);
    ctx._emit('loader/volatile-update');
    await flushMicrotasks();
    expect(mounted).toHaveLength(4);
  });
});
