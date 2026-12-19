// 语言元信息映射与按需分包加载器测试：覆盖 10 种语言分包映射、后缀大小写/无后缀/未知后缀/点文件识别、并发去重、失败重试与乱序竞态纯逻辑边界。
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as chunkLoader from '../src/client/chunk-loader.ts';
import * as languageLoader from '../src/client/sidebar-file-tools/language-loader.ts';
import {
  type EditorLanguageKey,
  resolveEditorLanguageMeta,
  resolveLanguageLabel,
} from '../src/client/sidebar-file-tools/language-meta.ts';

/** 构造外部可控决断的 Promise，确定性控制并发与乱序回包时序。 */
function createDeferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('resolveEditorLanguageMeta 与 resolveLanguageLabel', () => {
  it('覆盖全部 10 种语言分包键、已登记后缀及子方言映射', () => {
    const cases: ReadonlyArray<readonly [string, string, EditorLanguageKey, string]> = [
      ['app.ts', 'typescript', 'javascript', 'ts'],
      ['mod.mts', 'typescript', 'javascript', 'ts'],
      ['mod.cts', 'typescript', 'javascript', 'ts'],
      ['App.tsx', 'tsx', 'javascript', 'tsx'],
      ['index.js', 'javascript', 'javascript', 'js'],
      ['index.mjs', 'javascript', 'javascript', 'js'],
      ['index.cjs', 'javascript', 'javascript', 'js'],
      ['View.jsx', 'jsx', 'javascript', 'jsx'],
      ['package.json', 'json', 'json', 'json'],
      ['tsconfig.jsonc', 'json', 'json', 'json'],
      ['records.jsonl', 'json', 'json', 'json'],
      ['README.md', 'markdown', 'markdown', 'markdown'],
      ['guide.markdown', 'markdown', 'markdown', 'markdown'],
      ['doc.mdx', 'markdown', 'markdown', 'markdown'],
      ['config.yaml', 'yaml', 'yaml', 'yaml'],
      ['config.yml', 'yaml', 'yaml', 'yaml'],
      ['index.html', 'html', 'html', 'html'],
      ['page.htm', 'html', 'html', 'html'],
      ['page.xhtml', 'html', 'html', 'html'],
      ['App.vue', 'vue', 'vue', 'vue'],
      ['style.css', 'css', 'css', 'css'],
      ['style.scss', 'scss', 'css', 'scss'],
      ['style.less', 'less', 'css', 'less'],
      ['main.py', 'python', 'python', 'python'],
      ['gui.pyw', 'python', 'python', 'python'],
      ['types.pyi', 'python', 'python', 'python'],
      ['feed.xml', 'xml', 'xml', 'xml'],
      ['icon.svg', 'svg', 'xml', 'svg'],
      ['schema.xsd', 'xsd', 'xml', 'xsd'],
      ['transform.xsl', 'xsl', 'xml', 'xsl'],
      ['Info.plist', 'plist', 'xml', 'plist'],
      ['query.sql', 'sql', 'sql', 'sql'],
    ];

    for (const [filePath, label, languageKey, variant] of cases) {
      expect(resolveEditorLanguageMeta(filePath), filePath).toEqual({
        label,
        languageKey,
        variant,
      });
      expect(resolveLanguageLabel(filePath), filePath).toBe(label);
    }
  });

  it('正确处理后缀大小写、Windows 反斜杠路径与多段点号文件名', () => {
    expect(resolveEditorLanguageMeta('SRC\\Components\\App.TSX')).toEqual({
      label: 'tsx',
      languageKey: 'javascript',
      variant: 'tsx',
    });
    expect(resolveEditorLanguageMeta('dir/sub/CONFIG.YML')).toEqual({
      label: 'yaml',
      languageKey: 'yaml',
      variant: 'yaml',
    });
    expect(resolveEditorLanguageMeta('types/index.d.ts')).toEqual({
      label: 'typescript',
      languageKey: 'javascript',
      variant: 'ts',
    });
    expect(resolveEditorLanguageMeta('dir.with.dots/Makefile')).toEqual({
      label: 'text',
      languageKey: undefined,
      variant: 'text',
    });
  });

  it('无后缀、未知后缀、点文件与空路径返回无分包元信息', () => {
    const plainTextCases = [
      'Makefile',
      'Dockerfile',
      'path/to/LICENSE',
      '.env',
      '.gitignore',
      'dir/.bashrc',
      '.',
      'foo.',
      '',
      'dir/',
      'dir\\',
    ];
    for (const filePath of plainTextCases) {
      expect(resolveEditorLanguageMeta(filePath), filePath).toEqual({
        label: 'text',
        languageKey: undefined,
        variant: 'text',
      });
    }

    expect(resolveEditorLanguageMeta('notes.txt')).toEqual({
      label: 'txt',
      languageKey: undefined,
      variant: 'txt',
    });
    expect(resolveEditorLanguageMeta('main.rs')).toEqual({
      label: 'rs',
      languageKey: undefined,
      variant: 'rs',
    });
    expect(resolveEditorLanguageMeta('archive.tar.gz')).toEqual({
      label: 'gz',
      languageKey: undefined,
      variant: 'gz',
    });
    // 带扩展名的点文件仍按扩展名识别语言
    expect(resolveEditorLanguageMeta('.eslintrc.json')).toEqual({
      label: 'json',
      languageKey: 'json',
      variant: 'json',
    });
    expect(resolveEditorLanguageMeta('config/.env.yaml')).toEqual({
      label: 'yaml',
      languageKey: 'yaml',
      variant: 'yaml',
    });
  });
});

describe('chunkFileForLanguageKey 与 loadLanguageExtension', () => {
  afterEach(() => {
    chunkLoader.clearChunkLoaderCacheForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('chunkFileForLanguageKey 将全部 10 个语言键映射为对应分包文件名', () => {
    const keys: readonly EditorLanguageKey[] = [
      'css',
      'html',
      'javascript',
      'json',
      'markdown',
      'python',
      'sql',
      'vue',
      'xml',
      'yaml',
    ];
    for (const key of keys) {
      expect(languageLoader.chunkFileForLanguageKey(key)).toBe(`client.lang-${key}.js`);
    }
  });

  it('10 个语言分包均按需解析且可驱动真实语法树，纯文本/未知后缀/点文件零请求', async () => {
    const spy = vi.spyOn(chunkLoader, 'loadClientChunk');

    for (const [filePath, expectedLabel] of [
      ['notes.txt', 'txt'],
      ['Makefile', 'text'],
      ['.env', 'text'],
      ['', 'text'],
      ['main.unknown', 'unknown'],
    ] as const) {
      const res = await languageLoader.loadLanguageExtension(filePath);
      expect(res.label, filePath).toBe(expectedLabel);
      expect(res.extension, filePath).toEqual([]);
    }
    expect(spy).not.toHaveBeenCalled();

    const cases = [
      ['style.scss', 'scss', 'client.lang-css.js', 'body { color: red; }'],
      ['index.html', 'html', 'client.lang-html.js', '<div>hi</div>'],
      ['app.ts', 'typescript', 'client.lang-javascript.js', 'const answer: number = 42;'],
      ['data.json', 'json', 'client.lang-json.js', '{"ok": true}'],
      ['README.md', 'markdown', 'client.lang-markdown.js', '# Title'],
      ['main.py', 'python', 'client.lang-python.js', 'x = 1'],
      ['query.sql', 'sql', 'client.lang-sql.js', 'SELECT 1;'],
      ['App.vue', 'vue', 'client.lang-vue.js', '<template><div/></template>'],
      ['icon.svg', 'svg', 'client.lang-xml.js', '<svg/>'],
      ['config.yml', 'yaml', 'client.lang-yaml.js', 'key: value'],
    ] as const;

    for (const [filePath, expectedLabel, expectedChunk, sampleDoc] of cases) {
      const res = await languageLoader.loadLanguageExtension(filePath);
      expect(res.label, filePath).toBe(expectedLabel);
      expect(spy).toHaveBeenLastCalledWith(expectedChunk, expect.any(Function));

      const state = EditorState.create({ doc: sampleDoc, extensions: [res.extension] });
      const tree = ensureSyntaxTree(state, sampleDoc.length, 5000);
      expect(tree?.type.name, filePath).not.toBe('');
    }
  });

  it('同分包并发请求不同子方言只触发一次分包加载并分别透传 variant', async () => {
    const jsMod = await import('../src/client/sidebar-file-tools/lang/javascript.ts');
    const createSpy = vi.spyOn(jsMod, 'createLanguageExtension');
    const deferred = createDeferred<languageLoader.LanguageChunkModule>();
    const asyncRequire = vi.fn(() => deferred.promise);
    vi.stubGlobal(
      '__dshRequire',
      Object.assign(() => undefined, { async: asyncRequire }),
    );

    const pTs = languageLoader.loadLanguageExtension('src/a.ts');
    const pTsx = languageLoader.loadLanguageExtension('src/B.TSX');
    const pJs = languageLoader.loadLanguageExtension('src/c.mjs');
    const pJsx = languageLoader.loadLanguageExtension('src/d.jsx');

    expect(asyncRequire).toHaveBeenCalledTimes(1);
    expect(asyncRequire).toHaveBeenCalledWith('./client.lang-javascript.js');

    deferred.resolve(jsMod);
    const [ts, tsx, js, jsx] = await Promise.all([pTs, pTsx, pJs, pJsx]);

    expect(ts.label).toBe('typescript');
    expect(tsx.label).toBe('tsx');
    expect(js.label).toBe('javascript');
    expect(jsx.label).toBe('jsx');
    expect(createSpy.mock.calls.map(([variant]) => variant)).toEqual(['ts', 'tsx', 'js', 'jsx']);
  });

  it('语言包加载失败时可重试恢复且并发失败不污染分包缓存', async () => {
    const pyMod = await import('../src/client/sidebar-file-tools/lang/python.ts');
    const firstBatch = createDeferred<languageLoader.LanguageChunkModule>();
    let attempts = 0;
    const asyncRequire = vi.fn(() => {
      attempts += 1;
      if (attempts === 1) return firstBatch.promise;
      return Promise.resolve(pyMod);
    });
    vi.stubGlobal(
      '__dshRequire',
      Object.assign(() => undefined, { async: asyncRequire }),
    );

    const p1 = languageLoader.loadLanguageExtension('a.py');
    const p2 = languageLoader.loadLanguageExtension('b.pyi');
    expect(attempts).toBe(1);

    firstBatch.reject(new Error('chunk timeout'));
    await expect(p1).rejects.toThrow('chunk timeout');
    await expect(p2).rejects.toThrow('chunk timeout');

    const recovered = await languageLoader.loadLanguageExtension('main.py');
    expect(recovered.label).toBe('python');
    expect(attempts).toBe(2);
    const state = EditorState.create({
      doc: 'def f():\n  return 1',
      extensions: [recovered.extension],
    });
    expect(ensureSyntaxTree(state, state.doc.length, 5000)?.type.name).toBe('Script');
  });

  it('跨语言并发乱序回包互不串扰，且可通过 Compartment 在纯 EditorState 上热重配', async () => {
    const jsMod = await import('../src/client/sidebar-file-tools/lang/javascript.ts');
    const pyMod = await import('../src/client/sidebar-file-tools/lang/python.ts');
    const tsDeferred = createDeferred<languageLoader.LanguageChunkModule>();
    const pyDeferred = createDeferred<languageLoader.LanguageChunkModule>();

    const asyncRequire = vi.fn((spec: string) => {
      if (spec === './client.lang-javascript.js') return tsDeferred.promise;
      if (spec === './client.lang-python.js') return pyDeferred.promise;
      return Promise.reject(new Error(`unexpected chunk: ${spec}`));
    });
    vi.stubGlobal(
      '__dshRequire',
      Object.assign(() => undefined, { async: asyncRequire }),
    );

    const languageCompartment = new Compartment();
    let state = EditorState.create({
      doc: 'def greet():\n  return 1',
      extensions: [languageCompartment.of([])],
    });
    expect(syntaxTree(state).type.name).toBe('');

    const pFirst = languageLoader.loadLanguageExtension('first.ts');
    const pSecond = languageLoader.loadLanguageExtension('second.py');

    // 后发起的 Python 分包先到达，热注入后语法树生效
    pyDeferred.resolve(pyMod);
    const pyResult = await pSecond;
    expect(pyResult.label).toBe('python');
    state = state.update({ effects: languageCompartment.reconfigure(pyResult.extension) }).state;
    expect(ensureSyntaxTree(state, state.doc.length, 5000)?.type.name).toBe('Script');

    // 先发起的 TypeScript 分包晚到达，仍返回自身正确结果且不污染已缓存的 Python 分包
    tsDeferred.resolve(jsMod);
    const tsResult = await pFirst;
    expect(tsResult.label).toBe('typescript');

    // 切回纯文本扩展时热重配恢复空语法树
    const plainResult = await languageLoader.loadLanguageExtension('notes.txt');
    expect(plainResult.extension).toEqual([]);
    state = state.update({ effects: languageCompartment.reconfigure(plainResult.extension) }).state;
    expect(syntaxTree(state).type.name).toBe('');
  });
});
