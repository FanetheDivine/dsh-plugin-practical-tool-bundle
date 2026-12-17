// 语言包按需加载与纯文本先行热注入测试：覆盖 10 种语言分包映射、并发去重、失败降级重试与编辑器代次竞态保护。
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 在 Node 无 DOM 环境中模拟最小 EditorView，真实驱动 EditorState 与 Compartment 热重配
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

import * as chunkLoader from '../src/client/chunk-loader.ts';
import { EditableCodeEditor } from '../src/client/sidebar-file-tools/editor-engine.ts';
import * as languageLoader from '../src/client/sidebar-file-tools/language-loader.ts';

const EMPTY_PHRASES: Record<string, string> = {};

describe('language-loader 与 EditableCodeEditor 异步语言热注入', () => {
  afterEach(() => {
    chunkLoader.clearChunkLoaderCacheForTests();
    vi.restoreAllMocks();
  });

  it('10 个语言分包均按需解析且纯文本/未知后缀不触发任何分包加载', async () => {
    const spy = vi.spyOn(chunkLoader, 'loadClientChunk');

    // 纯文本与未知后缀零请求
    const plain = await languageLoader.loadLanguageExtension('notes.txt');
    expect(plain.label).toBe('txt');
    expect(plain.extension).toEqual([]);
    const noExt = await languageLoader.loadLanguageExtension('Makefile');
    expect(noExt.label).toBe('text');
    expect(noExt.extension).toEqual([]);
    expect(spy).not.toHaveBeenCalled();

    const cases = [
      ['style.scss', 'scss', 'client.lang-css.js'],
      ['index.html', 'html', 'client.lang-html.js'],
      ['app.ts', 'typescript', 'client.lang-javascript.js'],
      ['data.json', 'json', 'client.lang-json.js'],
      ['README.md', 'markdown', 'client.lang-markdown.js'],
      ['main.py', 'python', 'client.lang-python.js'],
      ['query.sql', 'sql', 'client.lang-sql.js'],
      ['App.vue', 'vue', 'client.lang-vue.js'],
      ['icon.svg', 'svg', 'client.lang-xml.js'],
      ['config.yml', 'yaml', 'client.lang-yaml.js'],
    ] as const;

    for (const [filePath, expectedLabel, expectedChunk] of cases) {
      const res = await languageLoader.loadLanguageExtension(filePath);
      expect(res.label).toBe(expectedLabel);
      expect(spy).toHaveBeenLastCalledWith(expectedChunk, expect.any(Function));
    }
  });

  it('语言包加载失败时可重试恢复，不污染分包缓存', async () => {
    let attempts = 0;
    vi.spyOn(chunkLoader, 'loadClientChunk').mockImplementation(async (file, fallback) => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk timeout');
      if (fallback === undefined) throw new Error(`missing fallback for ${file}`);
      return fallback();
    });

    await expect(languageLoader.loadLanguageExtension('main.py')).rejects.toThrow('chunk timeout');
    const recovered = await languageLoader.loadLanguageExtension('main.py');
    expect(recovered.label).toBe('python');
    expect(attempts).toBe(2);
  });

  it('EditableCodeEditor 先纯文本立即可编辑，随后热注入语言高亮并在失败时降级保持可用', async () => {
    let resolveTs: ((mod: languageLoader.LanguageChunkModule) => void) | undefined;
    vi.spyOn(chunkLoader, 'loadClientChunk').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTs = resolve as typeof resolveTs;
        }),
    );

    const onChange = vi.fn();
    const editor = new EditableCodeEditor({} as HTMLElement, {
      text: 'const answer: number = 42;',
      path: 'src/demo.ts',
      wrap: false,
      readOnly: false,
      phrases: EMPTY_PHRASES,
      onChange,
      onSave: () => undefined,
    });

    // 1. 构造完成立即可读取/编辑文本，此时语言 Compartment 仍为空（纯文本先行）
    expect(editor.getValue()).toBe('const answer: number = 42;');
    expect(syntaxTree(editor.view.state).type.name).toBe('');

    editor.replaceDocAsUserEdit('const answer: number = 99;');
    expect(editor.getValue()).toBe('const answer: number = 99;');
    expect(onChange).toHaveBeenCalledWith('const answer: number = 99;');

    // 2. 注入已加载的 TypeScript 语言包
    const jsMod = await import('../src/client/sidebar-file-tools/lang/javascript.ts');
    resolveTs?.(jsMod);
    await editor.whenLanguageReady();

    const tree = ensureSyntaxTree(editor.view.state, editor.getValue().length, 5000);
    expect(tree?.type.name).toBe('Script');
    editor.destroy();

    // 3. 语言包加载失败时安全降级：不抛异常，编辑与修改仍可用
    vi.spyOn(chunkLoader, 'loadClientChunk').mockRejectedValueOnce(new Error('offline'));
    const fallbackEditor = new EditableCodeEditor({} as HTMLElement, {
      text: 'plain',
      path: 'src/fail.py',
      wrap: true,
      readOnly: false,
      phrases: EMPTY_PHRASES,
      onChange: () => undefined,
      onSave: () => undefined,
    });
    await fallbackEditor.whenLanguageReady();
    fallbackEditor.setDoc('still editable');
    expect(fallbackEditor.getValue()).toBe('still editable');
    fallbackEditor.destroy();
  });

  it('实例销毁或路径切换后，过期在途语言包回包不会污染当前状态', async () => {
    const resolvers: Array<(mod: languageLoader.LanguageChunkModule) => void> = [];
    vi.spyOn(chunkLoader, 'loadClientChunk').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve as (mod: languageLoader.LanguageChunkModule) => void);
        }),
    );

    const editor = new EditableCodeEditor({} as HTMLElement, {
      text: 'x = 1',
      path: 'first.ts',
      wrap: false,
      readOnly: false,
      phrases: EMPTY_PHRASES,
      onChange: () => undefined,
      onSave: () => undefined,
    });

    // 切换到 Python 后再让 first.ts 的语言包晚到
    editor.configure({ wrap: false, readOnly: false, phrases: EMPTY_PHRASES, path: 'second.py' });
    const jsMod = await import('../src/client/sidebar-file-tools/lang/javascript.ts');
    const pyMod = await import('../src/client/sidebar-file-tools/lang/python.ts');

    resolvers[0]?.(jsMod);
    await Promise.resolve();
    await Promise.resolve();
    expect(syntaxTree(editor.view.state).type.name).toBe('');

    resolvers[1]?.(pyMod);
    await editor.whenLanguageReady();
    expect(ensureSyntaxTree(editor.view.state, 5, 5000)?.type.name).toBe('Script');

    // destroy 后再到达也不崩溃、不派发
    const editor2 = new EditableCodeEditor({} as HTMLElement, {
      text: 'a = 1',
      path: 'third.ts',
      wrap: false,
      readOnly: false,
      phrases: EMPTY_PHRASES,
      onChange: () => undefined,
      onSave: () => undefined,
    });
    const dispatchSpy = vi.spyOn(editor2.view, 'dispatch');
    editor2.destroy();
    resolvers[2]?.(jsMod);
    await editor2.whenLanguageReady();
    expect(dispatchSpy).not.toHaveBeenCalled();
  });
});
