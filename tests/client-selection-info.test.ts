// 编辑态选区信息测试：覆盖 Unicode 码点计数、行列格式与中英文文案。
import { describe, expect, it } from 'vitest';

import { en, zh } from '../src/client/locales.ts';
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
});
