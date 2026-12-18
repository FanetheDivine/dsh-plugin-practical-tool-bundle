// 编辑态选区信息测试：覆盖 Unicode 码点计数、行列格式、中英文文案、组件输出与工具栏样式。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { en, zh } from '../src/client/locales.ts';
import {
  EDITOR_STYLE_CSS,
  SelectionInfoBadge,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  countSelectionChars,
  formatSelectionRange,
  summarizeSelection,
} from '../src/client/sidebar-file-tools/selection-info.ts';

/** 用最小占位符替换模拟宿主翻译函数。 */
function makeTranslate(dict: Record<string, string>) {
  return (key: string, params?: Record<string, unknown>) => {
    const template = dict[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      params !== undefined && name in params ? String(params[name]) : match,
    );
  };
}

describe('编辑态选区信息纯逻辑', () => {
  it('按 Unicode 码点统计字数并包含空格与换行', () => {
    expect(countSelectionChars('')).toBe(0);
    expect(countSelectionChars('ab c')).toBe(4);
    expect(countSelectionChars('第一行\n第二行')).toBe(7);
    expect(countSelectionChars('a😀b')).toBe(3);
    expect(countSelectionChars('e\u0301')).toBe(2);
  });

  it('格式化为 1-based L行:C列-L行:C列 范围', () => {
    expect(
      formatSelectionRange({ startLine: 1, startCol: 3, endLine: 2, endCol: 5 }),
    ).toBe('L1:C3-L2:C5');
    expect(
      formatSelectionRange({ startLine: 10, startCol: 1, endLine: 10, endCol: 12 }),
    ).toBe('L10:C1-L10:C12');
  });

  it('汇总选区文本与起止行列并支持以换行结尾的终点', () => {
    expect(
      summarizeSelection({
        startLine: 1,
        startCol: 3,
        endLine: 2,
        endCol: 1,
        text: '\nab😀',
      }),
    ).toEqual({ count: 4, range: 'L1:C3-L2:C1' });
  });

  it('中英文文案模板使用约定格式', () => {
    expect(zh['sidebarFileTools.editor.selectionInfo']).toBe('{count}字， {range}');
    expect(en['sidebarFileTools.editor.selectionInfo']).toBe('{count} chars, {range}');

    const params = { count: 5, range: 'L1:C3-L2:C5' };
    expect(makeTranslate(zh)('sidebarFileTools.editor.selectionInfo', params)).toBe(
      '5字， L1:C3-L2:C5',
    );
    expect(makeTranslate(en)('sidebarFileTools.editor.selectionInfo', params)).toBe(
      '5 chars, L1:C3-L2:C5',
    );
  });

  it('按当前语言渲染选区信息徽标', () => {
    const info = { count: 5, range: 'L1:C3-L2:C5' };
    const zhHtml = renderToStaticMarkup(
      createElement(SelectionInfoBadge, {
        info,
        t: makeTranslate(zh) as Parameters<typeof SelectionInfoBadge>[0]['t'],
      }),
    );
    expect(zhHtml).toBe(
      '<span class="dsh-sft-selection-info" data-dsh-sft-selection-info="true">5字， L1:C3-L2:C5</span>',
    );

    const enHtml = renderToStaticMarkup(
      createElement(SelectionInfoBadge, {
        info,
        t: makeTranslate(en) as Parameters<typeof SelectionInfoBadge>[0]['t'],
      }),
    );
    expect(enHtml).toBe(
      '<span class="dsh-sft-selection-info" data-dsh-sft-selection-info="true">5 chars, L1:C3-L2:C5</span>',
    );
  });

  it('工具栏语言标签与选区信息布局保持单行省略且操作按钮不收缩', () => {
    expect(EDITOR_STYLE_CSS).toContain('.dsh-sft-toolbar-main');
    expect(EDITOR_STYLE_CSS).toContain('.dsh-sft-selection-info');
    expect(EDITOR_STYLE_CSS).toContain('text-overflow: ellipsis');
    expect(EDITOR_STYLE_CSS).toContain('white-space: nowrap');
    expect(EDITOR_STYLE_CSS).toContain('.dsh-sft-actions { flex: none;');
  });
});
