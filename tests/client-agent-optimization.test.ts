// Agent优化配置纯函数与边界测试：草稿构造、默认值补齐与差异写入计算。
import { describe, expect, it } from 'vitest';

import {
  agentOptimizationConfigOps,
  agentOptimizationDraftFromConfig,
  DEFAULT_AGENT_OPTIMIZATION_DRAFT,
} from '../src/client/agent-optimization.tsx';

describe('配置草稿与差异写入', () => {
  it('从宿主值生成草稿并按默认开启补齐缺省值', () => {
    expect(agentOptimizationDraftFromConfig(undefined)).toEqual(DEFAULT_AGENT_OPTIMIZATION_DRAFT);
    expect(agentOptimizationDraftFromConfig({})).toEqual(DEFAULT_AGENT_OPTIMIZATION_DRAFT);
    expect(
      agentOptimizationDraftFromConfig({
        slimToolSchema: false,
        jobBackgroundWait: true,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
        bashPath: 'C:\\Git\\bin\\bash.exe',
      }),
    ).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: false,
      changeWorkdir: false,
      bashPath: 'C:\\Git\\bin\\bash.exe',
    });
  });

  it('只提交差异字段并区分 set 与 unset', () => {
    const baseline = agentOptimizationDraftFromConfig({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
      bashPath: 'C:\\Git\\bin\\bash.exe',
    });
    expect(agentOptimizationConfigOps(baseline, baseline)).toEqual([]);
    expect(
      agentOptimizationConfigOps(
        {
          slimToolSchema: false,
          jobBackgroundWait: true,
          bashInsteadOfPwsh: false,
          changeWorkdir: false,
          bashPath: '',
        },
        baseline,
      ),
    ).toEqual([
      { op: 'set', path: ['slimToolSchema'], value: false },
      { op: 'set', path: ['bashInsteadOfPwsh'], value: false },
      { op: 'set', path: ['changeWorkdir'], value: false },
      { op: 'unset', path: ['bashPath'] },
    ]);
    expect(
      agentOptimizationConfigOps(
        { ...baseline, bashPath: '  D:\\Git\\bin\\bash.exe  ' },
        { ...baseline, bashPath: '' },
      ),
    ).toEqual([{ op: 'set', path: ['bashPath'], value: 'D:\\Git\\bin\\bash.exe' }]);
  });

  it('仅空白符的 bashPath 与空字符串视为等价且不产生冗余 unset', () => {
    const baseline = agentOptimizationDraftFromConfig({ bashPath: '' });
    expect(agentOptimizationConfigOps({ ...baseline, bashPath: '   ' }, baseline)).toEqual([]);
  });
});
