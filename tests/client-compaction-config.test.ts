// 「配置压缩参数」面板测试：槽位注册、中英文字典、输入校验、默认值与状态渲染。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  COMPACTION_ROW_CONFIG_KEY,
  CompactionConfigPanel,
  type CompactionConfigPanelProps,
  CompactionConfigView,
  type CompactionConfigViewProps,
  compactionErrorKey,
  installCompactionConfig,
  parseDraftThresholds,
} from '../src/client/compaction-config.tsx';
import { en, NS, type PracticalToolKey, zh } from '../src/client/locales.ts';
import { PLUGIN_NAME, ROW_IDS } from '../src/rows.ts';
import { makeClientCtx } from './helpers.ts';

/** 用真实中文字典回答文案键。 */
const t = ((key: string) =>
  (zh as Record<string, string>)[key] ?? key) as CompactionConfigPanelProps['t'];

/** 构造默认展示属性。 */
function viewProps(overrides: Partial<CompactionConfigViewProps> = {}): CompactionConfigViewProps {
  return {
    t,
    state: 'ready',
    available: true,
    writable: true,
    thresholdDraft: '0.4',
    retainDraft: '0.05',
    busy: false,
    saved: false,
    error: null,
    onThresholdChange: () => undefined,
    onRetainChange: () => undefined,
    onSave: () => undefined,
    onReset: () => undefined,
    onRetry: () => undefined,
    ...overrides,
  };
}

describe('配置压缩参数字典与槽位', () => {
  it('中英文键集一致，中文主标题为「配置压缩参数」', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    expect(zh['compactionConfig.title']).toBe('配置压缩参数');
    expect(en['compactionConfig.title']).toBe('Compaction settings');
    const keys: PracticalToolKey[] = [
      'compactionConfig.title',
      'compactionConfig.summary',
      'compactionConfig.hint',
      'compactionConfig.thresholdLabel',
      'compactionConfig.retainLabel',
      'compactionConfig.save',
      'compactionConfig.reset',
      'compactionConfig.saved',
      'compactionConfig.readOnly',
      'compactionConfig.error.invalid',
    ];
    for (const key of keys) {
      expect(zh[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });

  it('在 plugins.row.config 注册 compaction-config 槽位并在卸载时释放', () => {
    const ctx = makeClientCtx();
    installCompactionConfig(ctx as never);
    expect(COMPACTION_ROW_CONFIG_KEY).toBe(`${PLUGIN_NAME}#${ROW_IDS.compactionConfig}`);
    expect(ctx._slotRegistrations).toHaveLength(1);
    const entry = ctx._slotRegistrations[0];
    expect(entry?.options).toEqual({
      name: 'plugins.row.config',
      key: `${PLUGIN_NAME}#compaction-config`,
      locale: NS,
    });
    expect(ctx._activeSlots.size).toBe(1);
    ctx._dispose();
    expect(ctx._activeSlots.size).toBe(0);
  });
});

describe('输入校验与错误映射', () => {
  it('解析合法草稿并拒绝越界或倒挂输入', () => {
    expect(parseDraftThresholds('0.4', '0.05')).toEqual({
      thresholdRatio: 0.4,
      retainRatio: 0.05,
    });
    expect(parseDraftThresholds('1', '0.2')).toEqual({ thresholdRatio: 1, retainRatio: 0.2 });
    expect(parseDraftThresholds('', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '')).toBeNull();
    expect(parseDraftThresholds('abc', '0.05')).toBeNull();
    expect(parseDraftThresholds('0', '0.05')).toBeNull();
    expect(parseDraftThresholds('1.2', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.3', '0.3')).toBeNull();
    expect(parseDraftThresholds('0.3', '0.5')).toBeNull();
  });

  it('按错误码映射提示键', () => {
    expect(compactionErrorKey('invalid-request')).toBe('compactionConfig.error.invalid');
    expect(compactionErrorKey('unavailable')).toBe('compactionConfig.error.unavailable');
    expect(compactionErrorKey('apply-failed')).toBe('compactionConfig.error.apply');
    expect(compactionErrorKey('other')).toBe('compactionConfig.error.unknown');
    expect(compactionErrorKey(undefined)).toBe('compactionConfig.error.unknown');
  });
});

describe('面板渲染', () => {
  it('summary 视图渲染简介文本', () => {
    const html = renderToStaticMarkup(createElement(CompactionConfigPanel, { view: 'summary', t }));
    expect(html).toContain('0.4 / 0.05');
  });

  it('ready 状态展示标题「配置压缩参数」及默认输入值 0.4 / 0.05', () => {
    const html = renderToStaticMarkup(createElement(CompactionConfigView, viewProps()));
    expect(html).toContain('配置压缩参数');
    expect(html).toContain('value="0.4"');
    expect(html).toContain('value="0.05"');
    expect(html).toContain('保存');
    expect(html).toContain('恢复默认');
  });

  it('输入非法或只读时显示提示并禁用保存按钮', () => {
    const invalidHtml = renderToStaticMarkup(
      createElement(CompactionConfigView, viewProps({ thresholdDraft: '0.2', retainDraft: '0.3' })),
    );
    expect(invalidHtml).toContain(zh['compactionConfig.error.invalid']);
    expect(invalidHtml).toMatch(
      /<button\b(?=[^>]*\bdata-compaction-save="true")(?=[^>]*\bdisabled="")[^>]*>/,
    );

    const readonlyHtml = renderToStaticMarkup(
      createElement(CompactionConfigView, viewProps({ writable: false })),
    );
    expect(readonlyHtml).toContain(zh['compactionConfig.readOnly']);
    expect(readonlyHtml).toMatch(
      /<input\b(?=[^>]*\bname="thresholdRatio")(?=[^>]*\bdisabled="")[^>]*>/,
    );
  });

  it('保存成功后显示已保存提示', () => {
    const html = renderToStaticMarkup(
      createElement(CompactionConfigView, viewProps({ saved: true })),
    );
    expect(html).toContain(zh['compactionConfig.saved']);
  });
});
