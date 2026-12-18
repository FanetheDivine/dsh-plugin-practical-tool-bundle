// Agent优化行配置面板测试：槽位注册、字典键集、差异写入构造与各状态渲染。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  AGENT_OPTIMIZATION_ROW_CONFIG_KEY,
  AgentOptimizationConfigPanel,
  agentOptimizationConfigOps,
  agentOptimizationDraftFromConfig,
  DEFAULT_AGENT_OPTIMIZATION_DRAFT,
  installAgentOptimization,
} from '../src/client/agent-optimization.tsx';
import { en, NS, zh } from '../src/client/locales.ts';
import { PLUGIN_NAME, ROW_IDS } from '../src/rows.ts';
import { makeClientCtx } from './helpers.ts';

/** 用真实中文字典回答键。 */
function translate(key: string): string {
  return (zh as Record<string, string>)[key] ?? key;
}

/** 配置面板翻译座。 */
const t = translate as never;

/** 构造宿主配置表单 props。 */
function makeForm(
  value: Record<string, unknown>,
  options: { writable?: boolean; status?: 'ready' | 'loading' | 'unavailable' } = {},
) {
  return {
    state: {
      status: options.status ?? 'ready',
      value,
      base: {},
      user: {},
      revision: 1,
      writable: options.writable ?? true,
    },
    mutate: async () => true,
  };
}

describe('installAgentOptimization', () => {
  it('注册到 plugins.row.config，键由包名与行 id 组成', () => {
    const ctx = makeClientCtx({ services: ['slots', 'locale'] });
    installAgentOptimization(ctx as never);
    expect(ctx._slotInjections).toContain('plugins.row.config');
    const registration = ctx._slotRegistrations.at(-1);
    expect(registration?.options).toMatchObject({
      name: 'plugins.row.config',
      key: AGENT_OPTIMIZATION_ROW_CONFIG_KEY,
      locale: NS,
    });
    expect(AGENT_OPTIMIZATION_ROW_CONFIG_KEY).toBe(`${PLUGIN_NAME}#${ROW_IDS.agentOptimization}`);
    expect(registration?.component).toBe(AgentOptimizationConfigPanel);
    const summaryHtml = renderToStaticMarkup(
      createElement(AgentOptimizationConfigPanel, { view: 'summary', t } as never),
    );
    expect(summaryHtml).toContain(zh['agentOptimization.summary']);
  });
});

describe('字典', () => {
  it('中英文字典键集一致并覆盖配置面板文案', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    for (const key of [
      'agentOptimization.summary',
      'agentOptimization.loading',
      'agentOptimization.unavailable',
      'agentOptimization.readOnly',
      'agentOptimization.slimToolSchema.label',
      'agentOptimization.jobBackgroundWait.label',
      'agentOptimization.bashInsteadOfPwsh.label',
      'agentOptimization.changeWorkdir.label',
      'agentOptimization.changeWorkdir.hint',
      'agentOptimization.bashPath.label',
      'agentOptimization.save',
      'agentOptimization.saveFailed',
    ] as const) {
      expect(zh[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });
});

describe('配置草稿与差异写入', () => {
  it('从宿主值生成草稿并按默认开启补齐缺省值', () => {
    expect(agentOptimizationDraftFromConfig(undefined)).toEqual(DEFAULT_AGENT_OPTIMIZATION_DRAFT);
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
});

describe('AgentOptimizationConfigPanel 渲染', () => {
  it('加载与不可用状态显示提示', () => {
    const loading = renderToStaticMarkup(
      createElement(AgentOptimizationConfigPanel, { view: 'page', t } as never),
    );
    expect(loading).toContain(zh['agentOptimization.loading']);
    const unavailable = renderToStaticMarkup(
      createElement(AgentOptimizationConfigPanel, {
        view: 'page',
        t,
        form: makeForm({}, { status: 'unavailable' }),
      } as never),
    );
    expect(unavailable).toContain(zh['agentOptimization.unavailable']);
  });

  it('可写状态渲染四个开关、路径输入与保存按钮', () => {
    const html = renderToStaticMarkup(
      createElement(AgentOptimizationConfigPanel, {
        view: 'page',
        t,
        form: makeForm(
          {
            slimToolSchema: true,
            jobBackgroundWait: false,
            bashInsteadOfPwsh: true,
            changeWorkdir: true,
          },
          { writable: true },
        ),
      } as never),
    );
    expect(html).toContain('data-agent-optimization-config="true"');
    expect(html).toContain(zh['agentOptimization.slimToolSchema.label']);
    expect(html).toContain(zh['agentOptimization.jobBackgroundWait.label']);
    expect(html).toContain(zh['agentOptimization.bashInsteadOfPwsh.label']);
    expect(html).toContain(zh['agentOptimization.changeWorkdir.label']);
    expect(html).toContain(zh['agentOptimization.bashPath.label']);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('data-dsh-primitive="input"');
    expect(html).toContain(zh['agentOptimization.save']);
  });

  it('只读状态显示只读提示并禁用控件', () => {
    const html = renderToStaticMarkup(
      createElement(AgentOptimizationConfigPanel, {
        view: 'page',
        t,
        form: makeForm({}, { writable: false }),
      } as never),
    );
    expect(html).toContain(zh['agentOptimization.readOnly']);
    expect(html).toContain('disabled');
  });
});
