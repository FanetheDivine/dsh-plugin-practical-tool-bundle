// 官方功能开关面板测试：槽位注册、六项中英文字典、变更/范围说明渲染、受管行状态与已禁用行汇总。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { en, NS, type PracticalToolKey, zh } from '../src/client/locales.ts';
import {
  defaultFeaturesApi,
  errorKey,
  type FeatureRow,
  type FeaturesApi,
  FeaturesBody,
  FeaturesError,
  FeaturesView,
  type FeaturesViewProps,
  OfficialFeaturesPanel,
  type OfficialFeaturesPanelProps,
  panelState,
  toggleAndSettle,
} from '../src/client/official-config-panel.tsx';
import {
  installOfficialFeatures,
  LazyOfficialFeaturesPanel,
  ROW_CONFIG_KEY,
} from '../src/client/official-features.tsx';
import { FEATURE_IDS } from '../src/official-features/catalog.ts';
import { PLUGIN_NAME, ROW_IDS } from '../src/rows.ts';
import { makeClientCtx } from './helpers.ts';

/** 固定六项状态。 */
const ROWS: FeatureRow[] = [
  {
    id: 'schedule',
    on: true,
    rows: [
      { id: 'schedule', status: 'active' },
      { id: 'ui-schedule', status: 'active' },
    ],
  },
  { id: 'plan', on: false, rows: [{ id: 'ui-plan', status: 'disabled' }] },
  {
    id: 'present',
    on: true,
    rows: [{ id: 'deliverable-file-references', status: 'active' }],
  },
  {
    id: 'harnessDevContext',
    on: false,
    rows: [{ id: 'harness-dev-context', status: 'disabled' }],
  },
  { id: 'mcpResources', on: true, rows: [{ id: 'mcp-resources', status: 'active' }] },
  {
    id: 'workspaceDependencies',
    on: false,
    unavailable: true,
    rows: [{ id: 'workspace-dependencies', status: 'conditional-off' }],
  },
];

/** 用真实中文字典回答键。 */
function translate(key: string, params?: Record<string, unknown>): string {
  const template = (zh as Record<string, string>)[key] ?? key;
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}

/** 渲染用的翻译座。 */
const t = translate as OfficialFeaturesPanelProps['t'];

/** 造一个可控接口。 */
function makeApi(
  options: {
    rows?: FeatureRow[];
    disabledRows?: string[];
    toggleError?: unknown;
    neverSettles?: boolean;
    restartRequired?: boolean;
  } = {},
) {
  let rows = options.rows ?? ROWS;
  let disabledRows = options.disabledRows ?? ['ui-plan', 'harness-dev-context'];
  const reads: number[] = [];
  let toggles = 0;
  const api: FeaturesApi = {
    read: async () => {
      reads.push(1);
      return { ok: true, features: rows, disabledRows, writable: true, busy: false };
    },
    toggle: async (id, enabled) => {
      toggles += 1;
      if (options.toggleError !== undefined) throw options.toggleError;
      if (options.neverSettles !== true) {
        rows = rows.map((row) => (row.id === id ? { ...row, on: enabled } : row));
      }
      if (!enabled && !disabledRows.includes(id)) disabledRows = [...disabledRows, id];
      return {
        ok: true,
        features: rows,
        disabledRows,
        writable: true,
        busy: false,
        restartRequired: options.restartRequired === true,
      };
    },
  };
  return { api, reads, toggles: () => toggles };
}

describe('字典', () => {
  it('中英文键集一致，且覆盖六项功能的名称、变更内容与范围说明', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    for (const id of FEATURE_IDS) {
      for (const prefix of [
        'officialFeatures.feature',
        'officialFeatures.change',
        'officialFeatures.limit',
      ]) {
        expect(zh[`${prefix}.${id}` as PracticalToolKey]).toBeTruthy();
        expect(en[`${prefix}.${id}` as PracticalToolKey]).toBeTruthy();
      }
    }
    // 明确说明 plan/present 改不了三个预设内置工具
    expect(zh['officialFeatures.limit.plan']).toContain('exit_plan_mode');
    expect(zh['officialFeatures.limit.present']).toContain('present');
  });
});

describe('installOfficialFeatures', () => {
  it('注册到 plugins.row.config，键由包名与行 id 组成', () => {
    const ctx = makeClientCtx({ services: ['slots', 'locale'] });
    installOfficialFeatures(ctx as never);
    expect(ctx._slotInjections).toContain('plugins.row.config');
    const registration = ctx._slotRegistrations.at(-1);
    expect(registration?.options).toMatchObject({
      name: 'plugins.row.config',
      key: ROW_CONFIG_KEY,
      locale: NS,
    });
    expect(ROW_CONFIG_KEY).toBe(`${PLUGIN_NAME}#${ROW_IDS.officialFeatures}`);
    expect(registration?.component).toBe(LazyOfficialFeaturesPanel);
    const summaryHtml = renderToStaticMarkup(
      createElement(LazyOfficialFeaturesPanel, {
        view: 'summary',
        pluginId: PLUGIN_NAME,
        rowId: ROW_IDS.officialFeatures,
        t,
      } as never),
    );
    expect(summaryHtml).toContain(zh['officialFeatures.summary']);
  });
});

describe('panelState 与 errorKey', () => {
  it('按已知状态与读取结果判断面板状态', () => {
    expect(panelState(null, false)).toBe('loading');
    expect(panelState(null, true)).toBe('failed');
    expect(panelState(ROWS, true)).toBe('ready');
  });

  it('路由错误码映射到对应文案键', () => {
    expect(errorKey('unavailable')).toBe('officialFeatures.error.unavailable');
    expect(errorKey('apply-failed')).toBe('officialFeatures.error.apply');
    expect(errorKey(undefined)).toBe('officialFeatures.error.unknown');
  });
});

describe('toggleAndSettle', () => {
  it('切换生效后立即返回最新行与 disabledRows', async () => {
    const { api, reads, toggles } = makeApi();
    const result = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 200,
      intervalMs: 10,
      sleep: async () => {},
    });
    expect(toggles()).toBe(1);
    expect(reads).toHaveLength(0);
    expect(result.settled).toBe(true);
    expect(result.restartRequired).toBe(false);
    expect(result.rows?.find((item) => item.id === 'schedule')?.on).toBe(false);
  });

  it('需要重启时直接结束而不轮询', async () => {
    const { api, reads } = makeApi({ neverSettles: true, restartRequired: true });
    const result = await toggleAndSettle(api, 'schedule', false);
    expect(result.restartRequired).toBe(true);
    expect(result.settled).toBe(true);
    expect(reads).toHaveLength(0);
  });

  it('超时未收敛时返回 settled: false', async () => {
    const { api } = makeApi({ neverSettles: true });
    let clock = 0;
    const result = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 100,
      intervalMs: 40,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    expect(result.settled).toBe(false);
  });
});

describe('FeaturesView 与 OfficialFeaturesPanel 渲染', () => {
  const baseProps: FeaturesViewProps = {
    t,
    rows: ROWS,
    disabledRows: ['ui-plan', 'harness-dev-context'],
    writable: true,
    loadFailed: false,
    busy: false,
    error: null,
    onToggle: () => {},
    onRetry: () => {},
  };

  it('渲染六项功能、每项变更内容/局限说明、DSH 原生 Switch/Tag 与已禁用行汇总', () => {
    const html = renderToStaticMarkup(createElement(FeaturesView, baseProps));
    expect(html).toContain(zh['officialFeatures.title']);
    expect(html).toContain(zh['officialFeatures.disabledHeading']);
    expect(html).toContain('ui-plan');
    expect(html).toContain('harness-dev-context');
    expect(html).toContain('自动化任务');
    expect(html).toContain('计划界面');
    expect(html).toContain(zh['officialFeatures.limit.plan']);
    expect(html).toContain('交付文件引用');
    expect(html).toContain('DSH 开发上下文');
    expect(html).toContain('MCP 资源工具');
    expect(html).toContain('内置运行环境路径');
    expect(html).toContain('环境未启用');
    expect(html).toContain('data-dsh-primitive="switch"');
    expect(html).toContain('data-dsh-primitive="tag"');
    expect(html).not.toContain('恢复默认');
  });

  it('无已禁用行时显示空提示；只读或需重启时显示对应横幅', () => {
    const html = renderToStaticMarkup(
      createElement(FeaturesView, {
        ...baseProps,
        disabledRows: [],
        writable: false,
        restartRequired: true,
      }),
    );
    expect(html).toContain(zh['officialFeatures.disabledNone']);
    expect(html).toContain(zh['officialFeatures.readOnly']);
    expect(html).toContain(zh['officialFeatures.restartRequired']);
  });

  it('summary 视图渲染摘要句', () => {
    const html = renderToStaticMarkup(
      createElement(OfficialFeaturesPanel, {
        t,
        view: 'summary',
      } as OfficialFeaturesPanelProps),
    );
    expect(html).toContain(zh['officialFeatures.summary']);
  });

  it('page 视图严格按「上下文压缩配置 → Worktree 配置 → 关闭的插件配置」顺序渲染且无恢复默认', () => {
    const html = renderToStaticMarkup(
      createElement(OfficialFeaturesPanel, {
        t,
        view: 'page',
        api: makeApi().api,
        compactionApi: {
          read: async () => ({
            ok: true,
            available: true,
            writable: true,
            config: { thresholdRatio: 0.4, retainRatio: 0.05 },
          }),
          save: async () => ({ ok: true }),
        },
        worktreeApi: {
          read: async () => ({
            ok: true,
            available: true,
            hostRowActive: true,
            writable: true,
            config: { directory: 'worktrees' },
          }),
          save: async () => ({ ok: true }),
        },
      } as OfficialFeaturesPanelProps),
    );
    const compactionIdx = html.indexOf('data-compaction-config-panel="true"');
    const worktreeIdx = html.indexOf('data-worktree-config-panel="true"');
    const featuresIdx = html.indexOf('data-official-features-panel="true"');
    expect(compactionIdx).toBeGreaterThan(-1);
    expect(worktreeIdx).toBeGreaterThan(compactionIdx);
    expect(featuresIdx).toBeGreaterThan(worktreeIdx);
    expect(html).not.toContain('恢复默认');
  });

  it('detail 视图挂载 FeaturesBody 并保持默认导出可用', () => {
    const html = renderToStaticMarkup(createElement(FeaturesBody, { t, api: makeApi().api }));
    expect(html).toContain(zh['officialFeatures.loading']);
    expect(typeof defaultFeaturesApi.read).toBe('function');
    expect(new FeaturesError('x', 'unavailable').code).toBe('unavailable');
    expect(vi.fn).toBeDefined();
  });
});
