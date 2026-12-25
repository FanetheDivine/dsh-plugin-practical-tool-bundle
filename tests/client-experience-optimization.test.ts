// 「体验优化」配置纯函数与边界测试：草稿构造、默认值补齐与差异写入计算。
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_EXPERIENCE_OPTIMIZATION_DRAFT,
  experienceOptimizationConfigOps,
  experienceOptimizationDraftFromConfig,
} from '../src/client/experience-optimization.tsx';

describe('体验优化配置草稿与差异写入', () => {
  it('从宿主值生成草稿并按默认开启补齐缺省值与非法值', () => {
    expect(experienceOptimizationDraftFromConfig(undefined)).toEqual(
      DEFAULT_EXPERIENCE_OPTIMIZATION_DRAFT,
    );
    expect(experienceOptimizationDraftFromConfig({})).toEqual(
      DEFAULT_EXPERIENCE_OPTIMIZATION_DRAFT,
    );
    expect(
      experienceOptimizationDraftFromConfig({
        sidebarFileTools: false,
        keepTerminalMounted: true,
        disableTransitions: false,
        claudeSkills: 'invalid',
        reasoningReset: false,
        extendTurnFork: false,
      }),
    ).toEqual({
      sidebarFileTools: false,
      keepTerminalMounted: true,
      disableTransitions: false,
      claudeSkills: true,
      reasoningReset: false,
      extendTurnFork: false,
    });
  });

  it('只提交差异字段，无变更时返回空列表', () => {
    const baseline = experienceOptimizationDraftFromConfig({
      sidebarFileTools: true,
      keepTerminalMounted: true,
      disableTransitions: true,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: true,
    });
    expect(experienceOptimizationConfigOps(baseline, baseline)).toEqual([]);
    expect(
      experienceOptimizationConfigOps(
        {
          sidebarFileTools: false,
          keepTerminalMounted: true,
          disableTransitions: false,
          claudeSkills: true,
          reasoningReset: false,
          extendTurnFork: false,
        },
        baseline,
      ),
    ).toEqual([
      { op: 'set', path: ['sidebarFileTools'], value: false },
      { op: 'set', path: ['disableTransitions'], value: false },
      { op: 'set', path: ['reasoningReset'], value: false },
      { op: 'set', path: ['extendTurnFork'], value: false },
    ]);
  });
});
