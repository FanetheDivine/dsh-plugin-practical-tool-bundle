// 优化Agent工具行配置面板测试：槽位注册、字典键集、差异写入构造与各状态渲染。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  AGENT_TOOLS_ROW_CONFIG_KEY,
  AgentToolsConfigPanel,
  agentToolsConfigOps,
  agentToolsDraftFromConfig,
  DEFAULT_AGENT_TOOLS_DRAFT,
  installAgentTools,
} from '../src/client/agent-tools.tsx';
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

describe('installAgentTools', () => {
  it('注册到 plugins.row.config，键由包名与行 id 组成', () => {
    const ctx = makeClientCtx({ services: ['slots', 'locale'] });
    installAgentTools(ctx as never);
    expect(ctx._slotInjections).toContain('plugins.row.config');
    const registration = ctx._slotRegistrations.at(-1);
    expect(registration?.options).toMatchObject({
      name: 'plugins.row.config',
      key: AGENT_TOOLS_ROW_CONFIG_KEY,
      locale: NS,
    });
    expect(AGENT_TOOLS_ROW_CONFIG_KEY).toBe(`${PLUGIN_NAME}#${ROW_IDS.agentTools}`);
    expect(registration?.component).toBe(AgentToolsConfigPanel);
    const summaryHtml = renderToStaticMarkup(
      createElement(AgentToolsConfigPanel, { view: 'summary', t } as never),
    );
    expect(summaryHtml).toContain(zh['agentTools.summary']);
  });
});

describe('字典', () => {
  it('中英文字典键集一致并覆盖配置面板文案', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    for (const key of [
      'agentTools.summary',
      'agentTools.loading',
      'agentTools.unavailable',
      'agentTools.readOnly',
      'agentTools.slimToolSchema.label',
      'agentTools.jobBackgroundWait.label',
      'agentTools.bashInsteadOfPwsh.label',
      'agentTools.changeWorkdir.label',
      'agentTools.changeWorkdir.hint',
      'agentTools.bashPath.label',
      'agentTools.save',
      'agentTools.saveFailed',
    ] as const) {
      expect(zh[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });
});

describe('配置草稿与差异写入', () => {
  it('从宿主值生成草稿并按默认开启补齐缺省值', () => {
    expect(agentToolsDraftFromConfig(undefined)).toEqual(DEFAULT_AGENT_TOOLS_DRAFT);
    expect(
      agentToolsDraftFromConfig({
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
    const baseline = agentToolsDraftFromConfig({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
      bashPath: 'C:\\Git\\bin\\bash.exe',
    });
    expect(agentToolsConfigOps(baseline, baseline)).toEqual([]);
    expect(
      agentToolsConfigOps(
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
      agentToolsConfigOps(
        { ...baseline, bashPath: '  D:\\Git\\bin\\bash.exe  ' },
        { ...baseline, bashPath: '' },
      ),
    ).toEqual([{ op: 'set', path: ['bashPath'], value: 'D:\\Git\\bin\\bash.exe' }]);
  });
});

describe('AgentToolsConfigPanel 渲染', () => {
  it('加载与不可用状态显示提示', () => {
    const loading = renderToStaticMarkup(
      createElement(AgentToolsConfigPanel, { view: 'page', t } as never),
    );
    expect(loading).toContain(zh['agentTools.loading']);
    const unavailable = renderToStaticMarkup(
      createElement(AgentToolsConfigPanel, {
        view: 'page',
        t,
        form: makeForm({}, { status: 'unavailable' }),
      } as never),
    );
    expect(unavailable).toContain(zh['agentTools.unavailable']);
  });

  it('可写状态渲染四个开关、路径输入与保存按钮', () => {
    const html = renderToStaticMarkup(
      createElement(AgentToolsConfigPanel, {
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
    expect(html).toContain('data-agent-tools-config="true"');
    expect(html).toContain(zh['agentTools.slimToolSchema.label']);
    expect(html).toContain(zh['agentTools.jobBackgroundWait.label']);
    expect(html).toContain(zh['agentTools.bashInsteadOfPwsh.label']);
    expect(html).toContain(zh['agentTools.changeWorkdir.label']);
    expect(html).toContain(zh['agentTools.bashPath.label']);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('data-dsh-primitive="input"');
    expect(html).toContain(zh['agentTools.save']);
  });

  it('只读状态显示只读提示并禁用控件', () => {
    const html = renderToStaticMarkup(
      createElement(AgentToolsConfigPanel, {
        view: 'page',
        t,
        form: makeForm({}, { writable: false }),
      } as never),
    );
    expect(html).toContain(zh['agentTools.readOnly']);
    expect(html).toContain('disabled');
  });
});
