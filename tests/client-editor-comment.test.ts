// 编辑态注释切换单元测试：覆盖注释语法解析、行与块注释切换、多光标、只读与撤销。
import { history, undo } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { afterEach, describe, expect, it } from 'vitest';
import { clearChunkLoaderCacheForTests } from '../src/client/chunk-loader.ts';
import {
  COMMENT_KEY_BINDINGS,
  commentLanguageData,
  resolveCommentTokens,
  resolveCommentTokensAt,
  toggleComment,
} from '../src/client/sidebar-file-tools/comment-toggle.ts';
import {
  EDITABLE_TEXT_EXTENSIONS,
  RICH_PREVIEW_EXTENSIONS,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import { resolveEditorLanguage } from '../src/client/sidebar-file-tools/editor-engine.ts';

/** 不提供注释语法的文本后缀集合。 */
const NO_COMMENT_EXTENSIONS = new Set([
  'txt',
  'text',
  'log',
  'lock',
  'diff',
  'patch',
  'csv',
  'tsv',
]);

afterEach(() => {
  clearChunkLoaderCacheForTests();
});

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
    expect(resolveCommentTokens('Workspace\\Repo\\DOCKERFILE')).toEqual({ line: '#' });
  });

  it('纯文本、空路径、目录路径与未登记隐藏文件返回 undefined', () => {
    expect(resolveCommentTokens('notes.txt')).toBeUndefined();
    expect(resolveCommentTokens('app.log')).toBeUndefined();
    expect(resolveCommentTokens('data.csv')).toBeUndefined();
    expect(resolveCommentTokens('changes.diff')).toBeUndefined();
    expect(resolveCommentTokens('')).toBeUndefined();
    expect(resolveCommentTokens('dir/')).toBeUndefined();
    expect(resolveCommentTokens('.unknown')).toBeUndefined();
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
    extensions: [EditorState.allowMultipleSelections.of(true), commentLanguageData(path), ...extra],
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
  undo({
    state,
    dispatch: (transaction) => {
      next = transaction.state;
    },
  });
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

  it('多光标按各自选区独立切换方向，同行重叠多光标仅修改一次', () => {
    const doc = '// foo\nbar';
    const selection = EditorSelection.create([
      EditorSelection.cursor(0),
      EditorSelection.cursor(8),
    ]);
    const initial = makeState(doc, 'app.ts', selection);
    const changed = runToggle(initial).state;
    expect(changed.doc.toString()).toBe('foo\n// bar');

    const sameLine = makeState(
      'const a = 1;',
      'app.ts',
      EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(8)]),
    );
    expect(runToggle(sameLine).state.doc.toString()).toBe('// const a = 1;');
  });

  it('一次快捷键切换作为一个撤销步骤', () => {
    const doc = 'foo\nbar';
    const initial = makeState(doc, 'app.ts', EditorSelection.range(0, doc.length), [history()]);
    const changed = runToggle(initial).state;
    expect(changed.doc.toString()).toBe('// foo\n// bar');
    expect(runUndo(changed).doc.toString()).toBe(doc);
  });

  it('键位列表包含 Ctrl/Cmd 斜杠、问号与 Shift 斜杠组合并全部绑定到 toggleComment', () => {
    expect(COMMENT_KEY_BINDINGS.map((binding) => binding.key)).toEqual([
      'Mod-/',
      'Mod-?',
      'Mod-Shift-/',
    ]);
    expect(COMMENT_KEY_BINDINGS.every((binding) => binding.run === toggleComment)).toBe(true);
  });
});

describe('语言注释语法与块注释切换', () => {
  it('按语言使用对应行注释标记并往返恢复', () => {
    const cases: ReadonlyArray<readonly [string, string, string]> = [
      ['app.py', 'x = 1', '# x = 1'],
      ['.env', 'KEY=1', '# KEY=1'],
      ['Dockerfile', 'FROM node', '# FROM node'],
      ['query.sql', 'SELECT 1', '-- SELECT 1'],
      ['package.json', '{"a": 1}', '// {"a": 1}'],
      ['tsconfig.jsonc', '{"a": 1}', '// {"a": 1}'],
      ['main.go', 'package main', '// package main'],
      ['App.tsx', 'const x = 1;', '// const x = 1;'],
    ];
    for (const [path, doc, expected] of cases) {
      const initial = makeState(doc, path, EditorSelection.cursor(0));
      const commented = runToggle(initial).state;
      expect(commented.doc.toString(), path).toBe(expected);
      expect(runToggle(commented).state.doc.toString(), path).toBe(doc);
    }
  });

  it('HTML 无选区时包裹当前行并往返恢复', () => {
    const doc = '<div>hi</div>';
    const initial = makeState(doc, 'index.html', EditorSelection.cursor(2));
    const wrapped = runToggle(initial).state;
    expect(wrapped.doc.toString()).toBe('<!-- <div>hi</div> -->');
    expect(runToggle(wrapped).state.doc.toString()).toBe(doc);
  });

  it('HTML 有选区与反向选区时包裹实际选中文本并保持方向往返恢复', () => {
    const doc = '<div>hello world</div>';
    const initial = makeState(doc, 'index.html', EditorSelection.range(5, 16));
    const wrapped = runToggle(initial).state;
    expect(wrapped.doc.toString()).toBe('<div><!-- hello world --></div>');
    expect(runToggle(wrapped).state.doc.toString()).toBe(doc);

    const reversed = makeState(doc, 'index.html', EditorSelection.range(16, 5));
    const reversedWrapped = runToggle(reversed).state;
    expect(reversedWrapped.doc.toString()).toBe('<div><!-- hello world --></div>');
    expect(reversedWrapped.selection.main.anchor).toBeGreaterThan(
      reversedWrapped.selection.main.head,
    );
    expect(runToggle(reversedWrapped).state.doc.toString()).toBe(doc);
  });

  it('CSS、XML、Markdown 与空行块注释包裹并往返恢复', () => {
    const cssDoc = 'color: red;';
    const css = makeState(cssDoc, 'style.css', EditorSelection.cursor(0));
    const cssWrapped = runToggle(css).state;
    expect(cssWrapped.doc.toString()).toBe('/* color: red; */');
    expect(runToggle(cssWrapped).state.doc.toString()).toBe(cssDoc);

    const emptyCss = makeState('', 'style.css', EditorSelection.cursor(0));
    const emptyWrapped = runToggle(emptyCss).state;
    expect(emptyWrapped.doc.toString()).toBe('/*  */');

    const xmlDoc = '<a/>';
    const xml = makeState(xmlDoc, 'config.xml', EditorSelection.cursor(0));
    expect(runToggle(xml).state.doc.toString()).toBe('<!-- <a/> -->');

    const mdDoc = '# Title';
    const md = makeState(mdDoc, 'README.md', EditorSelection.cursor(0));
    expect(runToggle(md).state.doc.toString()).toBe('<!-- # Title -->');

    const multiLineDoc = 'a\nb\nc';
    const multiLine = makeState(multiLineDoc, 'style.css', EditorSelection.range(0, 3));
    const wrapped = runToggle(multiLine).state;
    expect(wrapped.doc.toString()).toBe('/* a\nb */\nc');
    expect(runToggle(wrapped).state.doc.toString()).toBe(multiLineDoc);
  });

  it('JSX 区域使用语言扩展提供的 {/* */} 块注释', async () => {
    const lang = await resolveEditorLanguage('App.tsx');
    const state = EditorState.create({
      doc: '<div>hello</div>',
      extensions: [
        EditorState.allowMultipleSelections.of(true),
        lang.extension,
        commentLanguageData('App.tsx'),
      ],
    });
    const initial = state.update({ selection: EditorSelection.range(5, 10) }).state;
    ensureSyntaxTree(initial, initial.doc.length, 5000);
    const wrapped = runToggle(initial).state;
    expect(wrapped.doc.toString()).toBe('<div>{/* hello */}</div>');
    expect(runToggle(wrapped).state.doc.toString()).toBe('<div>hello</div>');
  });

  it('多选区块注释各自独立切换方向，同行重复选区仅包裹一次', () => {
    const doc = '<!-- foo -->\n<div>bar</div>';
    const selection = EditorSelection.create([
      EditorSelection.cursor(6),
      EditorSelection.cursor(15),
    ]);
    const initial = makeState(doc, 'index.html', selection);
    const changed = runToggle(initial).state;
    expect(changed.doc.toString()).toBe('foo\n<!-- <div>bar</div> -->');

    const dup = makeState(
      'color: red;',
      'style.css',
      EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(5)]),
    );
    expect(runToggle(dup).state.doc.toString()).toBe('/* color: red; */');
  });
});

describe('只读保护', () => {
  it('只读编辑器中的行注释与块注释快捷键不派发事务且内容不变', () => {
    for (const [path, doc] of [
      ['app.ts', 'const a = 1;'],
      ['index.html', '<div>hi</div>'],
    ] as const) {
      const initial = makeState(doc, path, EditorSelection.cursor(0), [
        EditorState.readOnly.of(true),
      ]);
      const result = runToggle(initial);
      expect(result.handled, path).toBe(false);
      expect(result.dispatches, path).toBe(0);
      expect(result.state.doc.toString(), path).toBe(doc);
    }
  });
});
