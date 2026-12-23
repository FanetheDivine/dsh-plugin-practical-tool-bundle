// Markdown 源码行号到渲染结构路径映射纯函数单测：覆盖路径判定、全语法块索引、嵌套路径、空行回落与越界钳制。
import { describe, expect, it } from 'vitest';

import {
  indexMarkdownBlocks,
  isMarkdownFilePath,
  resolveMarkdownLineTarget,
} from '../src/client/sidebar-file-tools/markdown-line-map.ts';

describe('isMarkdownFilePath', () => {
  it('识别 .md 与 .markdown 后缀（不区分大小写与路径分隔符）并拒绝其他文件', () => {
    expect(isMarkdownFilePath('README.md')).toBe(true);
    expect(isMarkdownFilePath('docs/guide.MD')).toBe(true);
    expect(isMarkdownFilePath('D:\\repo\\notes\\spec.markdown')).toBe(true);
    expect(isMarkdownFilePath('/abs/path/a.b.md')).toBe(true);

    expect(isMarkdownFilePath('src/app.ts')).toBe(false);
    expect(isMarkdownFilePath('docs/mdx-doc.mdx')).toBe(false);
    expect(isMarkdownFilePath('.md')).toBe(false);
    expect(isMarkdownFilePath('README')).toBe(false);
    expect(isMarkdownFilePath('')).toBe(false);
  });
});

describe('indexMarkdownBlocks 与 resolveMarkdownLineTarget', () => {
  it('空文档或仅空白返回空索引与 undefined 目标', () => {
    expect(indexMarkdownBlocks('')).toEqual({
      frontmatter: undefined,
      blocks: [],
      totalLines: 0,
    });
    expect(resolveMarkdownLineTarget('', 1)).toBeUndefined();
    expect(resolveMarkdownLineTarget('   \n\n\t\n', 2)).toBeUndefined();
  });

  it('正确解析 YAML frontmatter（--- 与 ... 结尾）与后续正文行号偏移', () => {
    const md = [
      '---',
      'title: Demo',
      'tags: [a, b]',
      '---',
      '',
      '# Heading',
      '',
      'Body paragraph',
    ].join('\n');

    const index = indexMarkdownBlocks(md);
    expect(index.frontmatter).toEqual({ startLine: 1, endLine: 4 });
    expect(index.blocks.map((b) => [b.kind, b.startLine, b.endLine])).toEqual([
      ['heading', 6, 6],
      ['paragraph', 8, 8],
    ]);

    expect(resolveMarkdownLineTarget(md, 2)).toEqual({
      kind: 'frontmatter',
      resolvedLine: 2,
    });
    expect(resolveMarkdownLineTarget(md, 6)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 0 }],
      resolvedLine: 6,
    });
    expect(resolveMarkdownLineTarget(md, 8)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 1 }],
      resolvedLine: 8,
    });

    const dotsFm = ['---', 'a: 1', '...', '# Top'].join('\r\n');
    expect(indexMarkdownBlocks(dotsFm).frontmatter).toEqual({ startLine: 1, endLine: 3 });
    expect(resolveMarkdownLineTarget(dotsFm, 4)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 0 }],
      resolvedLine: 4,
    });
  });

  it('精确映射标题、段落、分割线、围栏代码块及块内行偏移', () => {
    const md = [
      '# Title',
      '',
      'First line of para',
      'Second line of para',
      '',
      '---',
      '',
      '```ts',
      'const a = 1;',
      'const b = 2;',
      '```',
      '',
      'Setext Heading',
      '==============',
    ].join('\n');

    // 第 1 行标题 -> block 0
    expect(resolveMarkdownLineTarget(md, 1)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 0 }],
      resolvedLine: 1,
    });
    // 第 4 行段落第二行 -> block 1
    expect(resolveMarkdownLineTarget(md, 4)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 1 }],
      resolvedLine: 4,
    });
    // 第 6 行分割线 -> block 2
    expect(resolveMarkdownLineTarget(md, 6)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 2 }],
      resolvedLine: 6,
    });
    // 第 8 行围栏起始行 -> block 3（代码块本身）
    expect(resolveMarkdownLineTarget(md, 8)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 3 }],
      resolvedLine: 8,
    });
    // 第 10 行代码块第二行内容 -> block 3 -> code-line 1
    expect(resolveMarkdownLineTarget(md, 10)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 3 },
        { kind: 'code-line', index: 1 },
      ],
      resolvedLine: 10,
    });
    // 第 13-14 行 Setext 标题 -> block 4
    expect(resolveMarkdownLineTarget(md, 14)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 4 }],
      resolvedLine: 14,
    });
  });

  it('精确映射有序/无序/任务列表项及多级嵌套列表', () => {
    const md = [
      '- Item 1',
      '- Item 2',
      '  - Nested A',
      '  - Nested B',
      '- [x] Item 3',
      '',
      '1. Ordered 1',
      '2. Ordered 2',
    ].join('\n');

    expect(resolveMarkdownLineTarget(md, 1)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'list-item', index: 0 },
      ],
      resolvedLine: 1,
    });
    expect(resolveMarkdownLineTarget(md, 4)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'list-item', index: 1 },
        { kind: 'nested-list', index: 0 },
        { kind: 'list-item', index: 1 },
      ],
      resolvedLine: 4,
    });
    expect(resolveMarkdownLineTarget(md, 5)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'list-item', index: 2 },
      ],
      resolvedLine: 5,
    });
    expect(resolveMarkdownLineTarget(md, 8)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 1 },
        { kind: 'list-item', index: 1 },
      ],
      resolvedLine: 8,
    });
  });

  it('精确映射 GFM 表格表头与数据行、引用块内部块，并跳过不可见链接定义', () => {
    const md = [
      '[ref]: https://example.com',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| R1A | R1B |',
      '| R2A | R2B |',
      '',
      '> Quote p1',
      '>',
      '> Quote p2',
    ].join('\n');

    // [ref] 定义不占 DOM 块索引，表格应为 block 0
    expect(resolveMarkdownLineTarget(md, 3)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'table-row', index: 0 },
      ],
      resolvedLine: 3,
    });
    // 分隔线行（第 4 行）回落到表头行 0
    expect(resolveMarkdownLineTarget(md, 4)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'table-row', index: 0 },
      ],
      resolvedLine: 3,
    });
    // 第二条数据行（第 6 行）-> table-row 2
    expect(resolveMarkdownLineTarget(md, 6)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 0 },
        { kind: 'table-row', index: 2 },
      ],
      resolvedLine: 6,
    });
    // 引用块第二段（第 10 行）-> block 1 -> block 1
    expect(resolveMarkdownLineTarget(md, 10)).toEqual({
      kind: 'block',
      steps: [
        { kind: 'block', index: 1 },
        { kind: 'block', index: 1 },
      ],
      resolvedLine: 10,
    });
  });

  it('空行回落至最近后续有效块，越界行号钳制至首尾有效元素', () => {
    const md = ['# First', '', '', 'Second paragraph', '', ''].join('\n');

    // 第 2、3 行为空行，回落到紧随其后的 block 1（第 4 行）
    expect(resolveMarkdownLineTarget(md, 2)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 1 }],
      resolvedLine: 4,
    });
    // 小于 1 钳制到首块（第 1 行）
    expect(resolveMarkdownLineTarget(md, 0)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 0 }],
      resolvedLine: 1,
    });
    // 超过总行数与尾部空行回落到末块（第 4 行）
    expect(resolveMarkdownLineTarget(md, 999)).toEqual({
      kind: 'block',
      steps: [{ kind: 'block', index: 1 }],
      resolvedLine: 4,
    });
  });
});
