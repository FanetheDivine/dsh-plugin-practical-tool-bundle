// 编辑态选区信息纯逻辑单元测试：覆盖空选区、单字符、多行/反向选区、CRLF、Unicode 代理对码点计数与行列范围格式化。
import { describe, expect, it } from 'vitest';

import {
  countSelectionChars,
  formatSelectionRange,
  summarizeSelection,
} from '../src/client/sidebar-file-tools/selection-info.ts';

describe('countSelectionChars Unicode 码点计数', () => {
  it('空字符串返回 0，单字符与空白均按码点计数', () => {
    expect(countSelectionChars('')).toBe(0);
    expect(countSelectionChars('a')).toBe(1);
    expect(countSelectionChars('中')).toBe(1);
    expect(countSelectionChars(' ')).toBe(1);
    expect(countSelectionChars('\t')).toBe(1);
    expect(countSelectionChars('\n')).toBe(1);
    expect(countSelectionChars('ab c')).toBe(4);
  });

  it('多行选区与 CRLF 换行均计入总码点数', () => {
    expect(countSelectionChars('第一行\n第二行')).toBe(7);
    expect(countSelectionChars('a\n\nb')).toBe(4);
    expect(countSelectionChars('\r\n')).toBe(2);
    expect(countSelectionChars('a\r\nb')).toBe(4);
    expect(countSelectionChars('line1\r\nline2\n')).toBe(13);
  });

  it('正确按 Unicode 码点统计代理对 emoji、扩展汉字、组合变音符与孤立代理项', () => {
    expect(countSelectionChars('😀')).toBe(1);
    expect(countSelectionChars('a😀b')).toBe(3);
    // CJK 扩展 B 字符（UTF-16 长度为 2，实际 1 个码点）
    expect(countSelectionChars('𠮷')).toBe(1);
    expect(countSelectionChars('𠮷野家')).toBe(3);
    // 基字符 + 组合变音符为 2 个独立码点
    expect(countSelectionChars('e\u0301')).toBe(2);
    // 区域指示符旗帜（2 个代理对码点）与 ZWJ 家庭 emoji（5 个码点）
    expect(countSelectionChars('🇨🇳')).toBe(2);
    expect(countSelectionChars('👨‍👩‍👧')).toBe(5);
    // 孤立代理码元不抛错且计为 1
    expect(countSelectionChars('\uD800')).toBe(1);
  });
});

describe('formatSelectionRange 行列范围格式化', () => {
  it('格式化单行、多行、空折叠选区与大行列坐标为 1-based L行:C列-L行:C列', () => {
    expect(formatSelectionRange({ startLine: 1, startCol: 1, endLine: 1, endCol: 1 })).toBe(
      'L1:C1-L1:C1',
    );
    expect(formatSelectionRange({ startLine: 1, startCol: 1, endLine: 1, endCol: 2 })).toBe(
      'L1:C1-L1:C2',
    );
    expect(formatSelectionRange({ startLine: 1, startCol: 3, endLine: 2, endCol: 5 })).toBe(
      'L1:C3-L2:C5',
    );
    expect(formatSelectionRange({ startLine: 1000, startCol: 25, endLine: 1200, endCol: 1 })).toBe(
      'L1000:C25-L1200:C1',
    );
  });

  it('反向选区坐标按入参起止顺序原样格式化', () => {
    expect(formatSelectionRange({ startLine: 5, startCol: 8, endLine: 2, endCol: 1 })).toBe(
      'L5:C8-L2:C1',
    );
    expect(formatSelectionRange({ startLine: 3, startCol: 10, endLine: 3, endCol: 4 })).toBe(
      'L3:C10-L3:C4',
    );
  });
});

describe('summarizeSelection 选区摘要组合', () => {
  it('空选区与单字符选区输出正确字数与范围', () => {
    expect(
      summarizeSelection({
        startLine: 3,
        startCol: 4,
        endLine: 3,
        endCol: 4,
        text: '',
      }),
    ).toEqual({ count: 0, range: 'L3:C4-L3:C4' });

    expect(
      summarizeSelection({
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 2,
        text: '😀',
      }),
    ).toEqual({ count: 1, range: 'L1:C1-L1:C2' });
  });

  it('跨行首尾边界与 CRLF/emoji 混合内容输出准确摘要', () => {
    // 从上一行行尾换行符起始、跨到下一行中段
    expect(
      summarizeSelection({
        startLine: 1,
        startCol: 3,
        endLine: 2,
        endCol: 1,
        text: '\nab😀',
      }),
    ).toEqual({ count: 4, range: 'L1:C3-L2:C1' });

    // 以行尾换行符结束（终点落在下一行第 1 列）
    expect(
      summarizeSelection({
        startLine: 2,
        startCol: 1,
        endLine: 4,
        endCol: 1,
        text: 'first\r\nsecond\r\n',
      }),
    ).toEqual({ count: 15, range: 'L2:C1-L4:C1' });
  });
});
