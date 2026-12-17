// 编辑态注释切换单元测试：覆盖注释语法解析、行与块注释切换、多光标、只读与撤销。
import { history, undo } from '@codemirror/commands';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import {
  EDITABLE_TEXT_EXTENSIONS,
  RICH_PREVIEW_EXTENSIONS,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  COMMENT_KEY_BINDINGS,
  commentLanguageData,
  resolveCommentTokens,
  resolveCommentTokensAt,
  toggleComment,
} from '../src/client/sidebar-file-tools/comment-toggle.ts';

/** 不提供注释语法的文本后缀集合。 */
const NO_COMMENT_EXTENSIONS = new Set(['txt', 'text', 'log', 'lock', 'diff', 'patch', 'csv', 'tsv']);

describe('注释语法解析', () => {
  it('按后缀返回语言注释语法', () => {
    expect(resolveCommentTokens('src/app.ts')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('main.py')).toEqual({ line: '#' });
    expect(resolveCommentTokens('query.sql')).toEqual({
      line: '--',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('index.html')).toEqual({
      block: { open: '<!--', close: '-->' },
    });
    expect(resolveCommentTokens('style.css')).toEqual({
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('main.go')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
  });

  it('JSON、JSONC 与 JSONL 使用 // 行注释', () => {
    expect(resolveCommentTokens('package.json')).toEqual({ line: '//' });
    expect(resolveCommentTokens('tsconfig.jsonc')).toEqual({ line: '//' });
    expect(resolveCommentTokens('data.jsonl')).toEqual({ line: '//' });
  });

  it('识别 .env、隐藏配置与无通用后缀文件', () => {
    expect(resolveCommentTokens('.env')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.env.local')).toEqual({ line: '#' });
    expect(resolveCommentTokens('config/prod.env')).toEqual({ line: '#' });
    expect(resolveCommentTokens('Dockerfile')).toEqual({ line: '#' });
    expect(resolveCommentTokens('dockerfile.dev')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.gitignore')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.gitattributes')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.dockerignore')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.editorconfig')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.npmrc')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.nvmrc')).toEqual({ line: '#' });
    expect(resolveCommentTokens('CMakeLists.txt')).toEqual({ line: '#' });
    expect(resolveCommentTokens('Makefile')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.eslintrc')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
  });

  it('路径大小写与分隔符不影响解析', () => {
    expect(resolveCommentTokens('SRC\\App.TSX')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('C:\\repo\\DOCKERFILE')).toEqual({ line: '#' });
  });

  it('纯文本与无注释语法的后缀返回 undefined', () => {
    expect(resolveCommentTokens('notes.txt')).toBeUndefined();
    expect(resolveCommentTokens('app.log')).toBeUndefined();
    expect(resolveCommentTokens('data.csv')).toBeUndefined();
    expect(resolveCommentTokens('changes.diff')).toBeUndefined();
  });

  it('覆盖全部已知可编辑后缀', () => {
    const all = [...EDITABLE_TEXT_EXTENSIONS, ...RICH_PREVIEW_EXTENSIONS];
    for (const ext of all) {
      const resolved = resolveCommentTokens(`file.${ext}`);
      if (NO_COMMENT_EXTENSIONS.has(ext)) {
        expect(resolved, ext).toBeUndefined();
      } else {
        expect(resolved, ext).toBeDefined();
      }
    }
  });

  it('语言数据回退仅在缺少语言注释数据时生效', () => {
    const goState = EditorState.create({
      doc: 'package main',
      extensions: [commentLanguageData('main.go')],
    });
    expect(resolveCommentTokensAt(goState, 0)).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });

    const htmlState = EditorState.create({
      doc: '<div>hi</div>',
      extensions: [commentLanguageData('index.html')],
    });
    expect(resolveCommentTokensAt(htmlState, 0)).toEqual({
      block: { open: '<!--', close: '-->' },
    });

    const plainState = EditorState.create({
      doc: 'plain',
      extensions: [commentLanguageData('notes.txt')],
    });
    expect(resolveCommentTokensAt(plainState, 0)).toBeUndefined();
  });
});

/** 构造带路径注释语法的编辑器状态。 */
function makeState(
  doc: string,
  path: string,
  selection?: EditorSelection,
  extra: Extension[] = [],
): EditorState {
  const state = EditorState.create({
    doc,
    extensions: [
      EditorState.allowMultipleSelections.of(true),
      commentLanguageData(path),
      ...extra,
    ],
  });
  return selection === undefined ? state : state.update({ selection }).state;
}

/** 执行注释切换命令并返回结果状态与派发次数。 */
function runToggle(state: EditorState): {
  readonly state: EditorState;
  readonly handled: boolean;
  readonly dispatches: number;
} {
  let next = state;
  let dispatches = 0;
  const handled = toggleComment({
    state,
    dispatch: (transaction) => {
      dispatches++;
      next = transaction.state;
    },
  } as unknown as Parameters<typeof toggleComment>[0]);
  return { state: next, handled, dispatches };
}

/** 执行一次撤销并返回结果状态。 */
function runUndo(state: EditorState): EditorState {
  let next = state;
  undo({ state, dispatch: (transaction) => {
    next = transaction.state;
  } });
  return next;
}

describe('编辑态行注释切换', () => {
  it('单行添加与取消注释并保留缩进', () => {
    const doc = '  const a = 1;\n  const b = 2;';
    const initial = makeState(doc, 'src/app.ts', EditorSelection.cursor(4));
    const commented = runToggle(initial);
    expect(commented.handled).toBe(true);
    expect(commented.state.doc.toString()).toBe('  // const a = 1;\n  const b = 2;');

    const restored = runToggle(commented.state);
    expect(restored.handled).toBe(true);
    expect(restored.state.doc.toString()).toBe(doc);
  });

  it('多行选区按各自缩进注释并跳过空行', () => {
    const doc = '  foo\n    bar\n\n  baz';
    const initial = makeState(doc, 'app.ts', EditorSelection.range(0, doc.length));
    const commented = runToggle(initial).state;
    expect(commented.doc.toString()).toBe('  // foo\n    // bar\n\n  // baz');

    const restored = runToggle(commented).state;
    expect(restored.doc.toString()).toBe(doc);
  });

  it('部分选中行覆盖整行，选区终点在下一行行首时不计入下一行', () => {
    const partialDoc = 'const a = 1;\nconst b = 2;';
    const partial = makeState(partialDoc, 'app.ts', EditorSelection.range(6, 10));
    expect(runToggle(partial).state.doc.toString()).toBe('// const a = 1;\nconst b = 2;');

    const lineEndDoc = 'foo\nbar';
    const lineEnd = makeState(lineEndDoc, 'app.ts', EditorSelection.range(0, 4));
    expect(runToggle(lineEnd).state.doc.toString()).toBe('// foo\nbar');
  });

  it('混合注释状态统一添加注释，再次切换统一取消注释', () => {
    const doc = '// foo\nbar';
    const initial = makeState(doc, 'app.ts', EditorSelection.range(0, doc.length));
    const commented = runToggle(initial).state;
    expect(commented.doc.toString()).toBe('// // foo\n// bar');

    const restored = runToggle(commented).state;
    expect(restored.doc.toString()).toBe(doc);
  });

  it('取消注释时移除标记及其后的一个空格', () => {
    const spaced = makeState('  // foo', 'app.ts', EditorSelection.cursor(0));
    expect(runToggle(spaced).state.doc.toString()).toBe('  foo');

    const tight = makeState('  //foo', 'app.ts', EditorSelection.cursor(0));
    expect(runToggle(tight).state.doc.toString()).toBe('  foo');
  });

  it('全空选区不修改文档且不派发事务', () => {
    const initial = makeState('   \n\t', 'app.ts', EditorSelection.range(0, 5));
    const result = runToggle(initial);
    expect(result.handled).toBe(false);
    expect(result.dispatches).toBe(0);
    expect(result.state.doc.toString()).toBe('   \n\t');
  });

  it('无注释语法的纯文本不修改文档且不派发事务', () => {
    const initial = makeState('plain text', 'notes.txt', EditorSelection.cursor(0));
    const result = runToggle(initial);
    expect(result.handled).toBe(false);
    expect(result.dispatches).toBe(0);
    expect(result.state.doc.toString()).toBe('plain text');
  });

  it('多光标按各自选区独立切换方向', () => {
    const doc = '// foo\nbar';
    const selection = EditorSelection.create([
      EditorSelection.cursor(0),
      EditorSelection.cursor(8),
    ]);
    const initial = makeState(doc, 'app.ts', selection);
    const changed = runToggle(initial).state;
    expect(changed.doc.toString()).toBe('foo\n// bar');
  });

  it('一次快捷键切换作为一个撤销步骤', () => {
    const doc = 'foo\nbar';
    const initial = makeState(doc, 'app.ts', EditorSelection.range(0, doc.length), [history()]);
    const changed = runToggle(initial).state;
    expect(changed.doc.toString()).toBe('// foo\n// bar');
    expect(runUndo(changed).doc.toString()).toBe(doc);
  });

  it('键位列表包含 Ctrl/Cmd 斜杠、问号与 Shift 斜杠组合', () => {
    expect(COMMENT_KEY_BINDINGS.map((binding) => binding.key)).toEqual([
      'Mod-/',
      'Mod-?',
      'Mod-Shift-/',
    ]);
  });
});
