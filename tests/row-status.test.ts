// 行状态单元测试：验证 readRowStatus 在精确/前缀匹配优先级、fiber 状态、disabled、非数组可迭代与缺失 loader 下的边界行为。
import { describe, expect, it } from 'vitest';

import { type LoaderEntryLike, type LoaderLike, readRowStatus } from '../src/row-status.ts';

/** 构造一条最小 loader 条目。 */
function entry(
  id: string,
  options: { disabled?: boolean; state?: number | undefined } = {},
): LoaderEntryLike {
  return {
    id,
    disabled: options.disabled ?? false,
    fiber: options.state === undefined ? undefined : { state: options.state },
  };
}

/** 用任意可迭代集合构造 loader。 */
function loader(entries: Iterable<LoaderEntryLike>): LoaderLike {
  return { entries: () => entries };
}

describe('readRowStatus', () => {
  it('loader 缺失时全部功能行返回 null', () => {
    expect(readRowStatus(undefined)).toEqual({
      sweeper: null,
      reasoningReset: null,
      claudeSkills: null,
      restart: null,
      mobile: null,
      officialFeatures: null,
      agentOptimization: null,
      sidebarFileTools: null,
      perfOptimization: null,
    });
  });

  it('loader 条目为空表时全部功能行返回 false', () => {
    expect(readRowStatus(loader([]))).toEqual({
      sweeper: false,
      reasoningReset: false,
      claudeSkills: false,
      restart: false,
      mobile: false,
      officialFeatures: false,
      agentOptimization: false,
      sidebarFileTools: false,
      perfOptimization: false,
    });
  });

  it('精确 id 与带组前缀 :id 在未禁用且 fiber 为 ACTIVE(2) 时均报告可用，忽略无关条目', () => {
    const status = readRowStatus(
      loader([
        entry('include:session-sweeper', { state: 2 }),
        entry('root:include:reasoning-reset', { state: 2 }),
        entry('claude-skills', { state: 2 }),
        entry('bundle:restart-button', { state: 2 }),
        entry('mobile-touch-ui', { state: 2 }),
        entry('group:official-features', { state: 2 }),
        entry('agent-optimization', { state: 2 }),
        entry('a:b:sidebar-file-tools', { state: 2 }),
        entry('perf-optimization', { state: 2 }),
        entry('unrelated-plugin', { state: 2 }),
      ]),
    );

    expect(status).toEqual({
      sweeper: true,
      reasoningReset: true,
      claudeSkills: true,
      restart: true,
      mobile: true,
      officialFeatures: true,
      agentOptimization: true,
      sidebarFileTools: true,
      perfOptimization: true,
    });
    expect(Object.keys(status)).toHaveLength(9);
  });

  it('精确 id 优先级高于组前缀 :id，精确条目不可用时不会回退到可用的前缀条目', () => {
    const status = readRowStatus(
      loader([
        entry('include:session-sweeper', { state: 2 }),
        entry('session-sweeper', { disabled: true, state: 2 }),
        entry('restart-button', { state: 1 }),
        entry('include:restart-button', { state: 2 }),
        entry('include:mobile-touch-ui', { disabled: true, state: 2 }),
        entry('mobile-touch-ui', { state: 2 }),
      ]),
    );

    expect(status.sweeper).toBe(false);
    expect(status.restart).toBe(false);
    expect(status.mobile).toBe(true);
  });

  it('后缀匹配要求冒号分隔且位于末尾，同 id 重复条目以后出现者覆盖', () => {
    const status = readRowStatus(
      loader([
        entry('my-session-sweeper', { state: 2 }),
        entry('include:reasoning-reset-v2', { state: 2 }),
        entry('claude-skills:child', { state: 2 }),
        // 相同完整 id：后写入 Map 的条目覆盖前者
        entry('restart-button', { disabled: true, state: 2 }),
        entry('restart-button', { disabled: false, state: 2 }),
        // 两个不同组前缀条目：Map 保持插入顺序，首条匹配生效
        entry('first:mobile-touch-ui', { disabled: true, state: 2 }),
        entry('second:mobile-touch-ui', { state: 2 }),
      ]),
    );

    expect(status.sweeper).toBe(false);
    expect(status.reasoningReset).toBe(false);
    expect(status.claudeSkills).toBe(false);
    expect(status.restart).toBe(true);
    expect(status.mobile).toBe(false);
  });

  it('仅 fiber.state === 2 且 disabled === false 判定可用，其余 fiber 状态与缺失 fiber 均不可用', () => {
    const status = readRowStatus(
      loader([
        entry('session-sweeper', { state: 0 }), // PENDING
        entry('reasoning-reset', { state: 1 }), // LOADING
        entry('claude-skills', { state: 2 }), // ACTIVE
        entry('restart-button', { state: 3 }), // FAILED
        entry('mobile-touch-ui', { state: 4 }), // DISPOSED
        entry('official-features', { state: 5 }), // UNLOADING
        entry('agent-optimization', { state: -1 }),
        entry('sidebar-file-tools', { state: Number.NaN }),
        entry('perf-optimization'), // fiber undefined
      ]),
    );

    expect(status).toEqual({
      sweeper: false,
      reasoningReset: false,
      claudeSkills: true,
      restart: false,
      mobile: false,
      officialFeatures: false,
      agentOptimization: false,
      sidebarFileTools: false,
      perfOptimization: false,
    });

    const outOfRange = readRowStatus(
      loader([
        entry('claude-skills', { state: 99 }),
        entry('restart-button', { disabled: true, state: 2 }),
      ]),
    );
    expect(outOfRange.claudeSkills).toBe(false);
    expect(outOfRange.restart).toBe(false);
  });

  it('支持 Set、Map.values() 与生成器等非数组 Iterable', () => {
    const fromSet = readRowStatus(
      loader(
        new Set<LoaderEntryLike>([
          entry('include:session-sweeper', { state: 2 }),
          entry('claude-skills', { state: 2 }),
        ]),
      ),
    );
    expect(fromSet.sweeper).toBe(true);
    expect(fromSet.claudeSkills).toBe(true);
    expect(fromSet.restart).toBe(false);

    function* generateEntries(): Generator<LoaderEntryLike> {
      yield entry('group:restart-button', { state: 2 });
      yield entry('perf-optimization', { state: 2 });
    }
    const fromGenerator = readRowStatus({ entries: () => generateEntries() });
    expect(fromGenerator.restart).toBe(true);
    expect(fromGenerator.perfOptimization).toBe(true);
    expect(fromGenerator.sweeper).toBe(false);

    const map = new Map<string, LoaderEntryLike>([
      ['k1', entry('sidebar-file-tools', { state: 2 })],
    ]);
    const fromMapValues = readRowStatus({ entries: () => map.values() });
    expect(fromMapValues.sidebarFileTools).toBe(true);
    expect(fromMapValues.mobile).toBe(false);
  });
});
