// 「上下文压缩配置」区块测试：中英文字典、输入校验、默认值渲染、DSH 原生组件与无恢复默认按钮。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  CompactionConfigView,
  type CompactionConfigViewProps,
  compactionErrorKey,
  parseDraftThresholds,
} from '../src/client/compaction-config.tsx';
import { en, type PracticalToolKey, zh } from '../src/client/locales.ts';

/** 用真实中文字典回答文案键。 */
const t = ((key: string) =>
  (zh as Record<string, string>)[key] ?? key) as CompactionConfigViewProps['t'];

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
    onRetry: () => undefined,
    ...overrides,
  };
}

describe('上下文压缩配置字典', () => {
  it('中英文键集一致，中文主标题为「上下文压缩配置」且不含恢复默认词条', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    expect(zh['compactionConfig.title']).toBe('上下文压缩配置');
    expect(en['compactionConfig.title']).toBe('Context compaction');
    expect('compactionConfig.reset' in zh).toBe(false);
    const keys: PracticalToolKey[] = [
      'compactionConfig.title',
      'compactionConfig.hint',
      'compactionConfig.thresholdLabel',
      'compactionConfig.retainLabel',
      'compactionConfig.save',
      'compactionConfig.saved',
      'compactionConfig.readOnly',
      'compactionConfig.error.invalid',
    ];
    for (const key of keys) {
      expect(zh[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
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

describe('区块渲染', () => {
  it('ready 状态展示标题「上下文压缩配置」、默认输入值 0.4 / 0.05、DSH 原生组件且无恢复默认', () => {
    const html = renderToStaticMarkup(createElement(CompactionConfigView, viewProps()));
    expect(html).toContain('上下文压缩配置');
    expect(html).toContain('value="0.4"');
    expect(html).toContain('value="0.05"');
    expect(html).toContain('保存');
    expect(html).toContain('data-dsh-primitive="input"');
    expect(html).toContain('data-dsh-primitive="button"');
    expect(html).not.toContain('恢复默认');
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
