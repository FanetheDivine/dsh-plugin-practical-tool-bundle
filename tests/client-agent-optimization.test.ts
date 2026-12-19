/**
 * 「Agent优化」配置前端纯逻辑测试：验证草稿规范化、非预期类型回落与差异 patch 计算。
 */
import { describe, expect, it } from 'vitest';

import {
  type AgentOptimizationConfigDraft,
  agentOptimizationConfigOps,
  agentOptimizationDraftFromConfig,
  DEFAULT_AGENT_OPTIMIZATION_DRAFT,
} from '../src/client/agent-optimization.tsx';

describe('agentOptimizationDraftFromConfig', () => {
  it('空值、空对象与非对象类型均回落为全默认草稿副本', () => {
    for (const input of [undefined, null, {}, [], 'invalid', 123, true, false]) {
      const draft = agentOptimizationDraftFromConfig(input);
      expect(draft).toEqual(DEFAULT_AGENT_OPTIMIZATION_DRAFT);
      expect(draft).not.toBe(DEFAULT_AGENT_OPTIMIZATION_DRAFT);
    }
  });

  it('严格区分显式 false 与其他真假值，非字符串路径回落为空串', () => {
    expect(
      agentOptimizationDraftFromConfig({
        slimToolSchema: false,
        jobBackgroundWait: 'false',
        bashInsteadOfPwsh: 0,
        changeWorkdir: null,
        bashPath: 42,
      }),
    ).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
      bashPath: '',
    });

    expect(
      agentOptimizationDraftFromConfig({
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
        bashPath: '  C:\\Git\\bin\\bash.exe  ',
      }),
    ).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: false,
      bashInsteadOfPwsh: false,
      changeWorkdir: false,
      bashPath: '  C:\\Git\\bin\\bash.exe  ',
    });
  });
});

describe('agentOptimizationConfigOps', () => {
  const base: AgentOptimizationConfigDraft = {
    slimToolSchema: true,
    jobBackgroundWait: true,
    bashInsteadOfPwsh: true,
    changeWorkdir: true,
    bashPath: 'C:\\Git\\bin\\bash.exe',
  };

  it('无变更或仅路径前后空白变化时返回空操作列表', () => {
    expect(
      agentOptimizationConfigOps(
        DEFAULT_AGENT_OPTIMIZATION_DRAFT,
        DEFAULT_AGENT_OPTIMIZATION_DRAFT,
      ),
    ).toEqual([]);
    expect(agentOptimizationConfigOps(base, { ...base })).toEqual([]);
    expect(
      agentOptimizationConfigOps({ ...base, bashPath: '  C:\\Git\\bin\\bash.exe\t ' }, base),
    ).toEqual([]);
    expect(
      agentOptimizationConfigOps(
        { ...DEFAULT_AGENT_OPTIMIZATION_DRAFT, bashPath: '   \t\n ' },
        DEFAULT_AGENT_OPTIMIZATION_DRAFT,
      ),
    ).toEqual([]);
  });

  it('单个布尔开关变更只生成对应字段的一条 set 操作', () => {
    for (const field of [
      'slimToolSchema',
      'jobBackgroundWait',
      'bashInsteadOfPwsh',
      'changeWorkdir',
    ] as const) {
      expect(agentOptimizationConfigOps({ ...base, [field]: false }, base)).toEqual([
        { op: 'set', path: [field], value: false },
      ]);
      expect(agentOptimizationConfigOps(base, { ...base, [field]: false })).toEqual([
        { op: 'set', path: [field], value: true },
      ]);
    }
  });

  it('路径变更自动裁剪首尾空白，清空或纯空白路径生成 unset', () => {
    expect(
      agentOptimizationConfigOps(
        { ...DEFAULT_AGENT_OPTIMIZATION_DRAFT, bashPath: '  D:\\Git\\bin\\bash.exe  ' },
        DEFAULT_AGENT_OPTIMIZATION_DRAFT,
      ),
    ).toEqual([{ op: 'set', path: ['bashPath'], value: 'D:\\Git\\bin\\bash.exe' }]);

    expect(agentOptimizationConfigOps({ ...base, bashPath: '  /usr/bin/bash ' }, base)).toEqual([
      { op: 'set', path: ['bashPath'], value: '/usr/bin/bash' },
    ]);

    expect(agentOptimizationConfigOps({ ...base, bashPath: '' }, base)).toEqual([
      { op: 'unset', path: ['bashPath'] },
    ]);

    expect(agentOptimizationConfigOps({ ...base, bashPath: '   \t  ' }, base)).toEqual([
      { op: 'unset', path: ['bashPath'] },
    ]);
  });

  it('多字段同时变更时按固定字段顺序输出完整差异 patch', () => {
    expect(
      agentOptimizationConfigOps(
        {
          slimToolSchema: false,
          jobBackgroundWait: true,
          bashInsteadOfPwsh: false,
          changeWorkdir: false,
          bashPath: '',
        },
        base,
      ),
    ).toEqual([
      { op: 'set', path: ['slimToolSchema'], value: false },
      { op: 'set', path: ['bashInsteadOfPwsh'], value: false },
      { op: 'set', path: ['changeWorkdir'], value: false },
      { op: 'unset', path: ['bashPath'] },
    ]);
  });
});
