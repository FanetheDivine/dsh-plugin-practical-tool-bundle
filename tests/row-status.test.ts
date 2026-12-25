// 行状态测试：读 loader 条目与运行配置判断各功能行与子能力是否可用，覆盖子开关、禁用、fiber 状态与 loader 缺失。
import { describe, expect, it } from 'vitest';

import { type LoaderEntryLike, readRowStatus } from '../src/row-status.ts';

/** 造一个宿主风格的 Volatile 引用。 */
function volatile<T>(value: T) {
  return { get: () => value };
}

/** 造一条 loader 条目。 */
function entry(
  id: string,
  options: {
    disabled?: boolean;
    state?: number | undefined;
    effectiveConfig?: unknown;
    rawConfig?: unknown;
  } = {},
): LoaderEntryLike {
  return {
    id,
    disabled: options.disabled ?? false,
    ...(options.rawConfig !== undefined ? { options: { config: options.rawConfig } } : {}),
    fiber:
      options.state === undefined
        ? undefined
        : {
            state: options.state,
            ...(options.effectiveConfig !== undefined
              ? { effectiveConfig: options.effectiveConfig }
              : {}),
          },
  };
}

/** 造一个 loader。 */
function loader(entries: LoaderEntryLike[]) {
  return { entries: () => entries };
}

describe('readRowStatus', () => {
  it('合并行 fiber 处于 ACTIVE 且未禁用时默认全部能力可用', () => {
    const status = readRowStatus(
      loader([
        // bundle 行的运行时 id 带组路径前缀
        entry('include:official-features', { state: 2 }),
        entry('agent-optimization', { state: 2 }),
        entry('include:experience-optimization', { state: 2 }),
        entry('widgets', { state: 2 }),
      ]),
    );
    expect(status).toEqual({
      officialFeatures: true,
      agentOptimization: true,
      experienceOptimization: true,
      widgets: true,
      sidebarFileTools: true,
      keepTerminalMounted: true,
      disableTransitions: true,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: true,
      restart: true,
      sweeper: true,
    });
  });

  it('优先读取 fiber.effectiveConfig 中的 Volatile 子开关并按开关独立报告', () => {
    const status = readRowStatus(
      loader([
        entry('experience-optimization', {
          state: 2,
          effectiveConfig: {
            sidebarFileTools: volatile(false),
            keepTerminalMounted: volatile(true),
            disableTransitions: volatile(false),
            claudeSkills: volatile(true),
            reasoningReset: volatile(false),
            extendTurnFork: volatile(false),
          },
          rawConfig: {
            sidebarFileTools: true,
            disableTransitions: true,
            extendTurnFork: true,
          },
        }),
        entry('widgets', {
          state: 2,
          effectiveConfig: {
            restart: volatile(false),
            sweeper: volatile(true),
          },
        }),
      ]),
    );
    expect(status.experienceOptimization).toBe(true);
    expect(status.sidebarFileTools).toBe(false);
    expect(status.keepTerminalMounted).toBe(true);
    expect(status.disableTransitions).toBe(false);
    expect(status.claudeSkills).toBe(true);
    expect(status.reasoningReset).toBe(false);
    expect(status.extendTurnFork).toBe(false);
    expect(status.widgets).toBe(true);
    expect(status.restart).toBe(false);
    expect(status.sweeper).toBe(true);
  });

  it('effectiveConfig 缺失时回退读取 options.config，非法值回落默认开启', () => {
    const status = readRowStatus(
      loader([
        entry('experience-optimization', {
          state: 2,
          rawConfig: {
            sidebarFileTools: 'invalid',
            keepTerminalMounted: false,
            disableTransitions: null,
          },
        }),
        entry('widgets', {
          state: 2,
          rawConfig: {
            restart: 0,
            sweeper: false,
          },
        }),
      ]),
    );
    expect(status.sidebarFileTools).toBe(true);
    expect(status.keepTerminalMounted).toBe(false);
    expect(status.disableTransitions).toBe(true);
    expect(status.claudeSkills).toBe(true);
    expect(status.reasoningReset).toBe(true);
    expect(status.extendTurnFork).toBe(true);
    expect(status.restart).toBe(true);
    expect(status.sweeper).toBe(false);
  });

  it('Volatile.get() 抛错时安全回落为默认开启', () => {
    const status = readRowStatus(
      loader([
        entry('widgets', {
          state: 2,
          effectiveConfig: {
            restart: {
              get() {
                throw new Error('detached volatile');
              },
            },
            sweeper: volatile(false),
          },
        }),
      ]),
    );
    expect(status.restart).toBe(true);
    expect(status.sweeper).toBe(false);
  });

  it('禁用、fiber 未 ACTIVE 与缺失条目时整行与全部子能力都报告不可用', () => {
    const status = readRowStatus(
      loader([
        entry('official-features', { state: 0 }),
        entry('agent-optimization', { disabled: true, state: 2 }),
        entry('experience-optimization', {
          disabled: true,
          state: 2,
          rawConfig: { sidebarFileTools: true, disableTransitions: true },
        }),
        entry('widgets', {
          state: 1,
          rawConfig: { restart: true, sweeper: true },
        }),
      ]),
    );
    expect(status).toEqual({
      officialFeatures: false,
      agentOptimization: false,
      experienceOptimization: false,
      widgets: false,
      sidebarFileTools: false,
      keepTerminalMounted: false,
      disableTransitions: false,
      claudeSkills: false,
      reasoningReset: false,
      extendTurnFork: false,
      restart: false,
      sweeper: false,
    });
  });

  it('loader 缺失时各项都是 null', () => {
    expect(readRowStatus(undefined)).toEqual({
      officialFeatures: null,
      agentOptimization: null,
      experienceOptimization: null,
      widgets: null,
      sidebarFileTools: null,
      keepTerminalMounted: null,
      disableTransitions: null,
      claudeSkills: null,
      reasoningReset: null,
      extendTurnFork: null,
      restart: null,
      sweeper: null,
    });
  });
});
