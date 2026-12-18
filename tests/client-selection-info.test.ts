// 编辑态选区信息测试：覆盖 Unicode 码点计数、行列格式、中英文文案、组件输出、工具栏样式与编辑器选区回调。
import { readFileSync } from 'node:fs';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 在 Node 无 DOM 环境中模拟最小 EditorView，真实驱动 EditorState 与选区更新回调
vi.mock('@codemirror/view', async () => {
  const actual = await vi.importActual<typeof import('@codemirror/view')>('@codemirror/view');
  class MockEditorView {
    state: EditorState;
    scrollDOM = {
      scrollTop: 0,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    destroyed = false;
    constructor(config: { state: EditorState }) {
      this.state = config.state;
    }
    dispatch(spec: Parameters<EditorState['update']>[0]): void {
      if (this.destroyed) return;
      const tr = this.state.update(spec);
      this.state = tr.state;
      for (const listener of this.state.facet(actual.EditorView.updateListener)) {
        listener({
          docChanged: tr.docChanged,
          selectionSet: tr.selection !== undefined,
          focusChanged: false,
          state: tr.state,
          transactions: [tr],
        } as never);
      }
    }
    focus(): void {}
    coordsAtPos(): null {
      return null;
    }
    destroy(): void {
      this.destroyed = true;
    }
  }
  return {
    ...actual,
    EditorView: Object.assign(MockEditorView, {
      lineWrapping: actual.EditorView.lineWrapping,
      editable: actual.EditorView.editable,
      decorations: actual.EditorView.decorations,
      updateListener: actual.EditorView.updateListener,
      scrollIntoView: actual.EditorView.scrollIntoView,
    }),
  };
});

import { en, zh } from '../src/client/locales.ts';
import { sidebarDraftStore } from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  EDITOR_STYLE_CSS,
  EditableDocumentBody,
  SelectionInfoBadge,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  type CodeEditorSelection,
  EditableCodeEditor,
} from '../src/client/sidebar-file-tools/editor-engine.ts';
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

afterEach(() => {
  sidebarDraftStore.dispose();
  vi.restoreAllMocks();
});

describe('编辑态选区信息纯逻辑', () => {
  it('按 Unicode 码点统计字数并包含空格与换行', () => {
    expect(countSelectionChars('')).toBe(0);
    expect(countSelectionChars('ab c')).toBe(4);
    expect(countSelectionChars('第一行\n第二行')).toBe(7);
    expect(countSelectionChars('a😀b')).toBe(3);
    expect(countSelectionChars('e\u0301')).toBe(2);
  });

  it('格式化为 1-based L行:C列-L行:C列 范围', () => {
    expect(formatSelectionRange({ startLine: 1, startCol: 3, endLine: 2, endCol: 5 })).toBe(
      'L1:C3-L2:C5',
    );
    expect(formatSelectionRange({ startLine: 10, startCol: 1, endLine: 10, endCol: 12 })).toBe(
      'L10:C1-L10:C12',
    );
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
    expect(zh['sidebarFileTools.editor.selectionInfo']).toBe('{count}字, {range}');
    expect(en['sidebarFileTools.editor.selectionInfo']).toBe('{count} chars, {range}');

    const params = { count: 5, range: 'L1:C3-L2:C5' };
    expect(makeTranslate(zh)('sidebarFileTools.editor.selectionInfo', params)).toBe(
      '5字, L1:C3-L2:C5',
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
      '<span class="dsh-sft-selection-info" data-dsh-sft-selection-info="true">5字, L1:C3-L2:C5</span>',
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

  it('工具栏语言标签与选区信息布局保持单行省略、样式醒目且操作按钮不收缩', () => {
    expect(EDITOR_STYLE_CSS).toContain('.dsh-sft-toolbar-main');
    const infoRule = /\.dsh-sft-selection-info \{[^}]*\}/.exec(EDITOR_STYLE_CSS)?.[0] ?? '';
    expect(infoRule).toContain('text-overflow: ellipsis');
    expect(infoRule).toContain('white-space: nowrap');
    expect(infoRule).toContain('color: var(--dsw-alias-label-primary)');
    expect(infoRule).toContain('font-weight: 600');
    expect(EDITOR_STYLE_CSS).toContain('.dsh-sft-actions { flex: none;');
  });

  it('编辑器主选区回调输出起止行列与文本，并在清空选区时回调 null', () => {
    const reports: Array<CodeEditorSelection | null> = [];
    const editor = new EditableCodeEditor({} as HTMLElement, {
      text: '一二\nab',
      path: 'notes.txt',
      wrap: false,
      readOnly: false,
      phrases: {},
      onChange: () => undefined,
      onSave: () => undefined,
      onSelectionChange: (selection) => reports.push(selection),
    });

    editor.view.dispatch({ selection: EditorSelection.range(2, 5) });
    expect(reports.at(-1)).toMatchObject({
      startLine: 1,
      startCol: 3,
      endLine: 2,
      endCol: 3,
      text: '\nab',
      from: 2,
      to: 5,
    });

    editor.view.dispatch({ selection: EditorSelection.range(0, 2) });
    expect(reports.at(-1)).toMatchObject({
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 3,
      text: '一二',
    });

    editor.view.dispatch({ selection: EditorSelection.cursor(2) });
    expect(reports.at(-1)).toBeNull();
    editor.destroy();
  });

  it('无选区时编辑器工具栏包含 markdown 语言标签且不渲染选区信息', () => {
    const html = renderToStaticMarkup(
      createElement(EditableDocumentBody, {
        resourceAddress: 'dsh-resource://file/session/s1/README.md',
        content: { kind: 'text', text: '# Title' },
        wrap: false,
        t: makeTranslate(zh) as Parameters<typeof EditableDocumentBody>[0]['t'],
      }),
    );
    expect(html).toContain('class="dsh-sft-toolbar-main"');
    expect(html).toContain('class="dsh-sft-lang">markdown</span>');
    expect(html).not.toContain('data-dsh-sft-selection-info');
  });

  it('README 与行元数据同步说明编辑态选区信息能力', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    expect(readme).toContain('编辑态选中文本时，在顶部语言标签右侧显示字数和起止行列');

    const zhMeta = JSON.parse(
      readFileSync(new URL('../rows/sidebar-file-tools/locale/zh.json', import.meta.url), 'utf8'),
    ) as { readonly meta: { readonly description: string } };
    expect(zhMeta.meta.description).toContain('选中文本时展示字数与行列');

    const enMeta = JSON.parse(
      readFileSync(new URL('../rows/sidebar-file-tools/locale/en.json', import.meta.url), 'utf8'),
    ) as { readonly meta: { readonly description: string } };
    expect(enMeta.meta.description).toContain('selected text count and line/column range');
  });
});
