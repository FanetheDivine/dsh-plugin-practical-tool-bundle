// 「右侧文件栏增强」前端单元测试：覆盖隐藏项默认开启、手动关闭记忆、隐藏文件夹透明度标记与卸载。
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import type { Context } from '@deepseek-ai/cordis';
import { highlightTree } from '@lezer/highlight';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { zh } from '../src/client/locales.ts';
import {
  mapConfigErrorKey,
  SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
  SidebarFileToolsConfigView,
} from '../src/client/sidebar-file-tools/config-panel.tsx';
import { CONFLICT_TABS_CSS } from '../src/client/sidebar-file-tools/conflict-tabs.tsx';
import {
  parseDelimitedRows,
  splitMarkdownFrontmatter,
} from '../src/client/sidebar-file-tools/draft-preview.tsx';
import {
  isDiffDirty,
  isTextDirty,
  SidebarDraftStore,
  sidebarDraftStore,
} from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  CODE_BODY_ID,
  DRAFT_PREVIEW_ATTR,
  defaultRenderLabelForPath,
  EDITABLE_RICH_SOURCE_RENDERER_ID,
  EDITABLE_TEXT_RENDERER_ID,
  EDITOR_STYLE_CSS,
  errorKeyForCode,
  hasRichPreview,
  installViewerMenuCoordinator,
  NO_PREVIEW_ATTR,
  PLAIN_BODY_ID,
  parseFileResourceAddress,
  RENDER_ACTIVE_ATTR,
  RENDER_LABEL_ATTR,
  SHADOW_PRIORITY,
  syncViewerMenus,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  EDITOR_HIGHLIGHTERS,
  resolveEditorLanguage,
} from '../src/client/sidebar-file-tools/editor-engine.ts';
import {
  applyFontSizeStyle,
  buildFontSizeCss,
  FONT_SIZE_STYLE_ID,
  installFontSizeController,
  parseFontSizeDraft,
} from '../src/client/sidebar-file-tools/font-size.ts';
import {
  HIDDEN_DIR_ATTR,
  HIDDEN_DIR_STYLE_CSS,
  HIDDEN_DIR_STYLE_ID,
  HOST_SEARCH_PREFERENCES_KEY,
  installHiddenFilesEnhancement,
  isHiddenFolderPath,
  MANUAL_HIDDEN_OFF_KEY,
  readManualHiddenOff,
  recordManualHiddenToggle,
  resolveHostSearchPreferencesBridge,
  type StorageLike,
  seedWorkspaceShowHidden,
  syncHiddenDirMarks,
  workspaceKey,
} from '../src/client/sidebar-file-tools/hidden-files.ts';
import {
  DOCUMENT_BODY_SLOT,
  installSidebarFileTools,
  TAB_BODY_SLOT,
  TAB_TITLE_SLOT,
} from '../src/client/sidebar-file-tools/index.tsx';
import {
  applyLeftLineToRight,
  computeLineDiff,
} from '../src/client/sidebar-file-tools/line-diff.ts';
import {
  CONFLICT_DIFF_KIND,
  resolveDirtyCloseTarget,
  TEXT_PREVIEW_TAB_ID,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

/** 构造内存 Storage 实现，模拟 localStorage。 */
function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map),
  };
}

/** 构造最小 DOM 元素桩，支持属性读写与简单查询。 */
function makeFakeElement(tag: string, attrs: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(attrs));
  let removed = false;
  return {
    tagName: tag.toUpperCase(),
    id: attrs.id ?? '',
    textContent: '',
    getAttribute: (name: string) => map.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      map.set(name, value);
    },
    hasAttribute: (name: string) => map.has(name),
    removeAttribute: (name: string) => {
      map.delete(name);
    },
    remove: () => {
      removed = true;
    },
    isRemoved: () => removed,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sidebar-file-tools 隐藏项与隐藏文件夹透明度', () => {
  it('规范化工作区根路径键与宿主保持一致', () => {
    expect(workspaceKey('/repo/app/')).toBe('/repo/app');
    expect(workspaceKey('/')).toBe('/');
    expect(workspaceKey('D:\\repo\\app\\')).toBe('D:\\repo\\app');
    expect(workspaceKey('C:\\')).toBe('C:\\');
  });

  it('仅识别末段以 . 开头的隐藏文件夹，不误伤嵌套常规子目录', () => {
    expect(isHiddenFolderPath('/repo/.git')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude/')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude/skills')).toBe(false);
    expect(isHiddenFolderPath('D:\\repo/src')).toBe(false);
    expect(isHiddenFolderPath('/repo/.')).toBe(false);
    expect(isHiddenFolderPath('/repo/..')).toBe(false);
  });

  it('为未手动关闭的工作区预置 showHidden 并保留已有规则，尊重单工作区手动关闭', () => {
    const storage = makeMemoryStorage({
      [HOST_SEARCH_PREFERENCES_KEY]: JSON.stringify({
        '/repo/a': { respectGitignore: false },
      }),
    });

    expect(seedWorkspaceShowHidden(storage, ['/repo/a/', '/repo/b'])).toBe(2);
    const prefsAfterSeed = JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}');
    expect(prefsAfterSeed['/repo/a']).toEqual({ respectGitignore: false, showHidden: true });
    expect(prefsAfterSeed['/repo/b']).toEqual({ showHidden: true });

    // 用户手动关闭 /repo/a 的隐藏项后，再次 seed 不再覆盖
    recordManualHiddenToggle(storage, '/repo/a', false);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(true);
    storage.setItem(
      HOST_SEARCH_PREFERENCES_KEY,
      JSON.stringify({ '/repo/a': { respectGitignore: false } }),
    );
    expect(seedWorkspaceShowHidden(storage, ['/repo/a'])).toBe(0);
    expect(JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}')['/repo/a']).toEqual({
      respectGitignore: false,
    });

    // 用户重新手动开启 /repo/a 后，移出手动关闭名单
    recordManualHiddenToggle(storage, '/repo/a', true);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(false);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual([]);
  });

  it('精确标记隐藏文件夹节点且样式仅作用于目录行自身与悬停恢复', () => {
    const hiddenDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.specify',
    });
    const nestedNormalDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.specify/memory',
    });
    const root = {
      querySelectorAll: () => [hiddenDir, nestedNormalDir],
    } as unknown as ParentNode;

    syncHiddenDirMarks(root);
    expect(hiddenDir.getAttribute(HIDDEN_DIR_ATTR)).toBe('true');
    expect(nestedNormalDir.hasAttribute(HIDDEN_DIR_ATTR)).toBe(false);

    expect(HIDDEN_DIR_STYLE_CSS).toContain('opacity: 0.55;');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('> div:hover');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('aria-current="true"');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('opacity: 1;');
  });

  it('安装时注入样式与预置存储，卸载时彻底移除样式与属性标记', () => {
    const storage = makeMemoryStorage();
    const hiddenDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.claude',
    });
    let injectedStyle: ReturnType<typeof makeFakeElement> | null = null;
    const listeners = new Map<string, (...args: unknown[]) => void>();

    vi.stubGlobal('document', {
      head: {
        appendChild: (node: ReturnType<typeof makeFakeElement>) => {
          injectedStyle = node;
        },
      },
      body: null,
      getElementById: (id: string) =>
        id === HIDDEN_DIR_STYLE_ID && injectedStyle && !injectedStyle.isRemoved()
          ? injectedStyle
          : null,
      createElement: (tag: string) => makeFakeElement(tag),
      querySelectorAll: (selector: string) => {
        if (selector.includes('data-files-entry="directory"')) return [hiddenDir];
        if (selector === `[${HIDDEN_DIR_ATTR}]`) {
          return hiddenDir.hasAttribute(HIDDEN_DIR_ATTR) ? [hiddenDir] : [];
        }
        return [];
      },
      addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
    });

    const dispose = installHiddenFilesEnhancement({
      storage,
      getKnownCwds: () => ['/repo'],
    });

    expect(injectedStyle).not.toBeNull();
    expect(hiddenDir.getAttribute(HIDDEN_DIR_ATTR)).toBe('true');
    expect(JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}')['/repo']).toEqual({
      showHidden: true,
    });
    expect(listeners.has('click')).toBe(true);

    dispose();
    expect(injectedStyle!.isRemoved()).toBe(true);
    expect(hiddenDir.hasAttribute(HIDDEN_DIR_ATTR)).toBe(false);
    expect(listeners.has('click')).toBe(false);
  });

  it('优先经 ctx.slots.entries 调用宿主 setSearchPreferences 同步新老工作区且不模拟点击搜索栏', () => {
    const storage = makeMemoryStorage();
    const memoryPrefs = new Map<string, boolean>();
    const setCalls: Array<{ cwd: string; showHidden: boolean }> = [];
    const slots = {
      entries: (slotName: string) => {
        if (slotName !== 'sidebar.right.pane.tab') return [];
        return [
          {
            key: '@deepseek-ai/dsh-client-ui-sidebar-files',
            store: { create: () => ({ actions: {} }) },
            inject: () => ({
              setSearchPreferences: (cwd: string, patch: { showHidden: boolean }) => {
                setCalls.push({ cwd, showHidden: patch.showHidden });
                memoryPrefs.set(cwd, patch.showHidden);
              },
              keyedHooks: {
                searchPreferences: (cwd: string) => ({
                  getSnapshot: () => ({ showHidden: memoryPrefs.get(cwd) ?? false }),
                }),
              },
            }),
          },
        ];
      },
    };

    const bridge = resolveHostSearchPreferencesBridge(slots);
    expect(bridge).toBeDefined();

    // 构造带搜索折叠按钮的文件页，验证不再触发任何搜索栏 toggle 点击
    const searchToggleClick = vi.fn();
    const fakePage = {
      querySelector: (selector: string) => {
        if (selector === '[data-files-path]') {
          return { getAttribute: () => '/repo/new-workspace', textContent: '/repo/new-workspace' };
        }
        if (selector === 'button[data-files-search-toggle]') {
          return { click: searchToggleClick };
        }
        return null;
      },
      querySelectorAll: () => [],
    };
    let onCwdsChange: (() => void) | undefined;
    let cwds = ['/repo/alpha'];

    vi.stubGlobal('document', {
      head: { appendChild: () => undefined },
      body: null,
      getElementById: () => null,
      createElement: (tag: string) => makeFakeElement(tag),
      querySelector: () => null,
      querySelectorAll: (selector: string) => (selector === '[data-files-page]' ? [fakePage] : []),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    const dispose = installHiddenFilesEnhancement({
      storage,
      slots,
      getKnownCwds: () => cwds,
      subscribeCwds: (cb) => {
        onCwdsChange = cb;
        return () => {
          onCwdsChange = undefined;
        };
      },
    });

    expect(setCalls).toEqual([
      { cwd: '/repo/alpha', showHidden: true },
      { cwd: '/repo/new-workspace', showHidden: true },
    ]);
    expect(searchToggleClick).not.toHaveBeenCalled();

    // 后续打开新工作区时通过订阅即时同步，且已开启的不重复写入
    cwds = ['/repo/alpha', '/repo/beta'];
    onCwdsChange?.();
    expect(setCalls).toEqual([
      { cwd: '/repo/alpha', showHidden: true },
      { cwd: '/repo/new-workspace', showHidden: true },
      { cwd: '/repo/beta', showHidden: true },
    ]);

    dispose();
  });

  it('右侧栏已存在时将隐藏目录观察器直接绑定至 [data-rightbar-col]，不监听 document.body', () => {
    const observedTargets: unknown[] = [];
    const rightbar = {
      querySelectorAll: () => [],
    };

    class SpyObserver {
      observe(target: unknown) {
        observedTargets.push(target);
      }
      disconnect() {}
    }

    vi.stubGlobal('MutationObserver', SpyObserver);
    vi.stubGlobal('document', {
      head: { appendChild: () => undefined },
      body: { tagName: 'BODY' },
      getElementById: () => null,
      createElement: (tag: string) => makeFakeElement(tag),
      querySelector: (selector: string) => (selector === '[data-rightbar-col]' ? rightbar : null),
      querySelectorAll: () => [],
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    const dispose = installHiddenFilesEnhancement({
      storage: makeMemoryStorage(),
      getKnownCwds: () => [],
    });

    expect(observedTargets).toEqual([rightbar]);
    dispose();
  });

  it('installViewerMenuCoordinator 将全子树观察收敛至 [data-rightbar-col]，body 仅浅层监听顶层弹层', () => {
    const calls: Array<{ target: unknown; options: Record<string, unknown> }> = [];
    const rightbar = { tagName: 'DIV' };
    const body = { tagName: 'BODY' };

    class SpyObserver {
      observe(target: unknown, options: Record<string, unknown>) {
        calls.push({ target, options });
      }
      disconnect() {}
    }

    vi.stubGlobal('MutationObserver', SpyObserver);
    vi.stubGlobal('document', {
      head: { appendChild: () => undefined },
      body,
      getElementById: () => null,
      createElement: (tag: string) => makeFakeElement(tag),
      querySelector: (selector: string) => (selector === '[data-rightbar-col]' ? rightbar : null),
      querySelectorAll: () => [],
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    const dispose = installViewerMenuCoordinator();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.target).toBe(rightbar);
    expect(calls[0]?.options.subtree).toBe(true);
    expect(calls[1]?.target).toBe(body);
    expect(calls[1]?.options.subtree).toBe(false);
    dispose();
  });
});

describe('sidebar-file-tools 文本二态编辑、地址解析与槽位覆盖', () => {
  it('区分带富预览态与无富预览态的文本后缀', () => {
    for (const file of [
      'README.md',
      'docs/a.MARKDOWN',
      'index.html',
      'icon.svg',
      'data.csv',
      'a.tsv',
    ]) {
      expect(hasRichPreview(file)).toBe(true);
    }
    for (const file of ['config.yaml', 'app.ts', 'package.json', '.env', 'notes.txt', 'Makefile']) {
      expect(hasRichPreview(file)).toBe(false);
    }
  });

  it('解析 session 与 absolute 两种宿主文件资源地址', () => {
    expect(parseFileResourceAddress('dsh-resource://file/session/sess-1/src/app.ts?v=1')).toEqual({
      sessionId: 'sess-1',
      path: 'src/app.ts',
    });
    expect(parseFileResourceAddress('dsh-resource://file/absolute/etc/hosts')).toEqual({
      path: '/etc/hosts',
    });
    expect(parseFileResourceAddress('dsh-resource://file/absolute/D%3A/notes/a.yaml')).toEqual({
      path: 'D:/notes/a.yaml',
    });
    expect(parseFileResourceAddress('dsh-resource://file/absolute//server/share/a.txt')).toEqual({
      path: '//server/share/a.txt',
    });
    expect(parseFileResourceAddress('https://example.com/file.txt')).toBeUndefined();
  });

  it('识别常见代码与文本语言并映射服务端错误码', async () => {
    expect((await resolveEditorLanguage('src/index.ts')).label).toBe('typescript');
    expect((await resolveEditorLanguage('config.yml')).label).toBe('yaml');
    expect((await resolveEditorLanguage('README.md')).label).toBe('markdown');
    expect((await resolveEditorLanguage('src/App.vue')).label).toBe('vue');
    expect((await resolveEditorLanguage('src/APP.VUE')).label).toBe('vue');
    expect((await resolveEditorLanguage('.env')).label).toBe('text');

    expect(errorKeyForCode('not-found')).toBe('sidebarFileTools.editor.error.notFound');
    expect(errorKeyForCode('permission-denied')).toBe(
      'sidebarFileTools.editor.error.permissionDenied',
    );
    expect(errorKeyForCode('too-large')).toBe('sidebarFileTools.editor.error.tooLarge');
    expect(errorKeyForCode('not-text')).toBe('sidebarFileTools.editor.error.notText');
    expect(errorKeyForCode('other')).toBe('sidebarFileTools.editor.error.unknown');
  });

  it('无富预览文件隐藏模式按钮，有富预览文件同步渲染名称直切与高亮状态，并包含原生语法高亮样式', () => {
    expect(defaultRenderLabelForPath('README.md')).toBe('Markdown');
    expect(defaultRenderLabelForPath('index.html')).toBe('HTML');
    expect(defaultRenderLabelForPath('icon.svg')).toBe('SVG');
    expect(defaultRenderLabelForPath('data.csv')).toBe('CSV');

    const yamlTrigger = Object.assign(makeFakeElement('button'), { textContent: '代码' });
    const yamlFrame = Object.assign(
      makeFakeElement('div', {
        'data-textpreview-url': 'dsh-resource://file/session/s1/config.yaml',
      }),
      {
        querySelector: (selector: string) =>
          selector === '[data-document-viewer-menu]' ? yamlTrigger : null,
      },
    );

    let mdInEditMode = false;
    const mdTrigger = Object.assign(makeFakeElement('button'), { textContent: 'Markdown' });
    const mdFrame = Object.assign(
      makeFakeElement('div', {
        'data-textpreview-url': 'dsh-resource://file/session/s1/README.md',
      }),
      {
        querySelector: (selector: string) => {
          if (selector === '[data-document-viewer-menu]') return mdTrigger;
          if (selector === '[data-dsh-sft-editor="true"]') return mdInEditMode ? {} : null;
          return null;
        },
      },
    );

    const root = {
      querySelectorAll: (selector: string) =>
        selector === '[data-textpreview-url]' ? [yamlFrame, mdFrame] : [],
    } as unknown as ParentNode;

    // 1. 渲染态：yaml 隐藏按钮；md 显示 Markdown 且加粗高亮激活
    syncViewerMenus(root);
    expect(yamlFrame.getAttribute(NO_PREVIEW_ATTR)).toBe('true');
    expect(mdFrame.hasAttribute(NO_PREVIEW_ATTR)).toBe(false);
    expect(mdTrigger.getAttribute(RENDER_LABEL_ATTR)).toBe('Markdown');
    expect(mdTrigger.getAttribute(RENDER_ACTIVE_ATTR)).toBe('true');

    // 2. 切到未渲染编辑态后：即使宿主按钮文字变为「代码」，依然保留 Markdown 标签并取消高亮
    mdInEditMode = true;
    mdTrigger.textContent = '代码';
    syncViewerMenus(root);
    expect(mdTrigger.getAttribute(RENDER_LABEL_ATTR)).toBe('Markdown');
    expect(mdTrigger.getAttribute(RENDER_ACTIVE_ATTR)).toBe('false');

    // 3. 确认对齐 DSH 原版 SourcePreview 样式与 --shiki-token-* 配色
    expect(EDITOR_STYLE_CSS).toContain('--shiki-token-keyword');
    expect(EDITOR_STYLE_CSS).toContain('--shiki-token-string');
    expect(EDITOR_STYLE_CSS).toContain('--shiki-token-comment');
    expect(EDITOR_STYLE_CSS).toContain('position: absolute');
    expect(EDITOR_STYLE_CSS).toContain('border: 0');
    expect(EDITOR_STYLE_CSS).toContain('font-weight: 600');
  });

  it('以 priority -2 同时覆盖宿主代码与纯文本正文槽位并注册配置页槽位，随卸载全部移除', () => {
    const registered: Array<{ name: string; key: string; priority?: number }> = [];
    let removed = 0;
    const effects: Array<() => void> = [];

    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({ ok: true, config: { fontSize: null } }),
    }));

    const registeredTabs: string[] = [];
    const registeredPreviews: Array<{ id: string; loading: string; priority?: string }> = [];
    let removedTabs = 0;
    let removedPreviews = 0;

    const ctx = {
      effect(fn: () => () => void) {
        effects.push(fn());
        return () => true;
      },
      slots: {
        inject(_slot: string, cb: () => () => void) {
          return cb();
        },
        register(opts: { name: string; key: string; priority?: number }) {
          registered.push(opts);
          return () => {
            removed += 1;
          };
        },
      },
      documentPreviews: {
        register(def: { id: string; loading: string; priority?: string }) {
          registeredPreviews.push({ id: def.id, loading: def.loading, priority: def.priority });
          return () => {
            removedPreviews += 1;
          };
        },
      },
      sidebarRightTabs: {
        register(def: { kind: string }) {
          registeredTabs.push(def.kind);
          return () => {
            removedTabs += 1;
          };
        },
      },
    } as unknown as Context;

    installSidebarFileTools(ctx);
    expect(registered).toEqual([
      {
        name: 'plugins.row.config',
        key: SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
        locale: expect.any(String),
      },
      {
        name: DOCUMENT_BODY_SLOT,
        key: CODE_BODY_ID,
        priority: SHADOW_PRIORITY,
        locale: expect.any(String),
      },
      {
        name: DOCUMENT_BODY_SLOT,
        key: PLAIN_BODY_ID,
        priority: SHADOW_PRIORITY,
        locale: expect.any(String),
      },
      {
        name: DOCUMENT_BODY_SLOT,
        key: EDITABLE_TEXT_RENDERER_ID,
        priority: SHADOW_PRIORITY,
        locale: expect.any(String),
      },
      {
        name: DOCUMENT_BODY_SLOT,
        key: EDITABLE_RICH_SOURCE_RENDERER_ID,
        priority: SHADOW_PRIORITY,
        locale: expect.any(String),
      },
      {
        name: TAB_TITLE_SLOT,
        key: TEXT_PREVIEW_TAB_ID,
        priority: SHADOW_PRIORITY,
        locale: expect.any(String),
      },
      {
        name: TAB_BODY_SLOT,
        key: CONFLICT_DIFF_KIND,
        locale: expect.any(String),
      },
      {
        name: TAB_TITLE_SLOT,
        key: CONFLICT_DIFF_KIND,
        locale: expect.any(String),
      },
      {
        name: TAB_BODY_SLOT,
        key: 'dsh-sft-dir-browser',
        locale: expect.any(String),
      },
      {
        name: TAB_TITLE_SLOT,
        key: 'dsh-sft-dir-browser',
        locale: expect.any(String),
      },
    ]);
    expect(registeredPreviews).toEqual([
      { id: EDITABLE_TEXT_RENDERER_ID, loading: 'renderer', priority: 'extension' },
      { id: EDITABLE_RICH_SOURCE_RENDERER_ID, loading: 'renderer', priority: 'builtin' },
    ]);
    expect(registeredTabs).toEqual([CONFLICT_DIFF_KIND, 'dsh-sft-dir-browser']);

    for (const dispose of effects) dispose();
    expect(removed).toBe(10);
    expect(removedPreviews).toBe(2);
    expect(removedTabs).toBe(2);
  });
});

describe('sidebar-file-tools 配置页正文字号控制', () => {
  it('校验字号草稿输入并验证精简后的配置面板不含重复标题说明、加减号与恢复默认', () => {
    expect(parseFontSizeDraft('')).toBeNull();
    expect(parseFontSizeDraft('  ')).toBeNull();
    expect(parseFontSizeDraft('10')).toBe(10);
    expect(parseFontSizeDraft('28')).toBe(28);
    expect(parseFontSizeDraft('9')).toBeUndefined();
    expect(parseFontSizeDraft('29')).toBeUndefined();
    expect(parseFontSizeDraft('14.5')).toBeUndefined();

    expect(mapConfigErrorKey('invalid-request')).toBe('sidebarFileTools.config.error.invalid');
    expect(mapConfigErrorKey('unavailable')).toBe('sidebarFileTools.config.error.unavailable');
    expect(mapConfigErrorKey('apply-failed')).toBe('sidebarFileTools.config.error.apply');
    expect(mapConfigErrorKey(undefined)).toBe('sidebarFileTools.config.error.unknown');

    expect('sidebarFileTools.config.title' in zh).toBe(false);
    expect('sidebarFileTools.config.hint' in zh).toBe(false);
    expect('sidebarFileTools.config.reset' in zh).toBe(false);

    const t = ((key: string) => (zh as Record<string, string>)[key] ?? key) as Parameters<
      typeof SidebarFileToolsConfigView
    >[0]['t'];
    const html = renderToStaticMarkup(
      createElement(SidebarFileToolsConfigView, {
        t,
        state: 'ready',
        available: true,
        writable: true,
        draft: '16',
        busy: false,
        saved: false,
        error: null,
        onDraftChange: () => undefined,
        onSave: () => undefined,
        onRetry: () => undefined,
      }),
    );
    expect(html).toContain('value="16"');
    expect(html).toContain('data-dsh-primitive="input"');
    expect(html).toContain('data-dsh-primitive="button"');
    expect(html).not.toContain('右侧文件栏增强');
    expect(html).not.toContain('修改当前 profile 中右侧文件栏增强');
    expect(html).not.toContain('恢复默认');
    expect(html).not.toContain('data-sft-font-dec');
    expect(html).not.toContain('data-sft-font-inc');
    expect(html).not.toContain('data-sft-font-reset');
  });

  it('生成的字号样式严格限定在右侧文档正文区域，并在恢复默认或卸载时彻底移除', async () => {
    const css = buildFontSizeCss(18);
    expect(css).toContain('[data-textpreview-body]');
    expect(css).toContain('font-size: 18px !important;');
    expect(css).not.toContain('data-files-page');
    expect(css).not.toContain('data-files-entry');

    let styleEl: ReturnType<typeof makeFakeElement> | null = null;
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      head: {
        appendChild: (node: ReturnType<typeof makeFakeElement>) => {
          styleEl = node;
        },
      },
      getElementById: (id: string) =>
        id === FONT_SIZE_STYLE_ID && styleEl && !styleEl.isRemoved() ? styleEl : null,
      createElement: (tag: string) => makeFakeElement(tag),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal('window', {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    applyFontSizeStyle(16);
    expect(styleEl).not.toBeNull();
    expect(styleEl!.textContent).toContain('16px');

    applyFontSizeStyle(null);
    expect(styleEl!.isRemoved()).toBe(true);

    styleEl = null;
    const dispose = installFontSizeController({
      read: async () => ({ ok: true, config: { fontSize: 20 } }),
      save: async (fontSize) => ({ ok: true, config: { fontSize } }),
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(styleEl).not.toBeNull();
    expect(styleEl!.textContent).toContain('20px');

    dispose();
    expect(styleEl!.isRemoved()).toBe(true);
  });
});

describe('sidebar-file-tools 草稿持久化、实时按内容脏判、关闭确认与冲突分离 Diff', () => {
  afterEach(() => {
    sidebarDraftStore.dispose();
  });

  it('跨组件重挂与首次加载完成时不丢失草稿，且严格按内容实时判定未保存状态', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/README.md';
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, text: 'hello\nworld', version: 'v1' }),
    }));

    // 1. 首次挂载并拉取全量磁盘文本
    store.ensureDraft(addr, 'hello\nworld');
    await store.verifyDiskNow(addr);
    expect(store.isAddressDirty(addr)).toBe(false);

    // 2. 用户键入修改 -> 立刻脏
    store.updateDraftText(addr, 'hello\nworld\nedit');
    expect(store.isAddressDirty(addr)).toBe(true);
    expect(store.hasAnyDirty()).toBe(true);

    // 3. 模拟宿主自动刷新短暂卸载再重挂（传入磁盘旧文本） -> 绝不覆盖用户草稿
    const remounted = store.ensureDraft(addr, 'hello\nworld');
    expect(remounted.draftText).toBe('hello\nworld\nedit');
    expect(store.isAddressDirty(addr)).toBe(true);

    // 4. 用户手动删回与磁盘一致的内容 -> 自动清除未保存态
    store.updateDraftText(addr, 'hello\nworld');
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.hasAnyDirty()).toBe(false);

    // 5. 首次拉取未返回前用户即开始输入 -> 拉取完成后保留用户已输入文本
    const addr2 = 'dsh-resource://file/session/s1/early.txt';
    store.ensureDraft(addr2, 'init');
    store.updateDraftText(addr2, 'init-typed-early');
    await store.verifyDiskNow(addr2);
    expect(store.getDraft(addr2)?.draftText).toBe('init-typed-early');
    expect(store.isAddressDirty(addr2)).toBe(true);
    store.dispose();
  });

  it('内容无变化时保存静默跳过；外部改写磁盘后保稿不动，保存时触发冲突并支持覆盖或打开 Diff 保存同步', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/README.md';
    let diskText = 'line1\nline2';
    let diskVersion = 'v1';
    let postCalls = 0;

    vi.stubGlobal('fetch', async (_url: string, init?: { method?: string }) => {
      if (init?.method === 'POST') {
        postCalls += 1;
        return { ok: true, status: 200, json: async () => ({ ok: true, version: 'v3' }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, text: diskText, version: diskVersion }),
      };
    });

    store.ensureDraft(addr, diskText);
    await store.verifyDiskNow(addr);

    // 干净态执行 Ctrl+S：静默 noop，零写盘请求
    const noopRes = await store.saveDraft(addr, false);
    expect(noopRes.ok).toBe(true);
    expect(noopRes.noop).toBe(true);
    expect(postCalls).toBe(0);

    // 用户编辑产生脏草稿
    store.updateDraftText(addr, 'line1\nmy-unsaved-edit');
    expect(store.isAddressDirty(addr)).toBe(true);

    // 外部进程修改了磁盘文件：保稿不动、不清除原草稿、记录新 diskVersion 但保留原 baseVersion
    diskText = 'line1\nexternal-agent-change';
    diskVersion = 'v2';
    const outcome = await store.verifyDiskNow(addr);
    expect(outcome).toBe('conflict');
    expect(store.getDraft(addr)?.draftText).toBe('line1\nmy-unsaved-edit');
    expect(store.getDraft(addr)?.diskText).toBe('line1\nexternal-agent-change');
    expect(store.getDraft(addr)?.baseVersion).toBe('v1');
    expect(store.getDraft(addr)?.diskVersion).toBe('v2');

    // 用户按 Ctrl+S 保存：检测到版本偏离直接返回 conflict: true 供统一弹窗处理，且不发盲目写盘
    const conflictSave = await store.saveDraft(addr, false);
    expect(conflictSave.ok).toBe(false);
    expect(conflictSave.conflict).toBe(true);
    expect(postCalls).toBe(0);

    // 选择「打开 Diff」准备独立 Diff 记录，并在右侧真实磁盘编辑区修改并保存
    const diff = store.prepareDiffForAddress(addr);
    expect(diff).toBeDefined();
    expect(diff!.draftText).toBe('line1\nmy-unsaved-edit');
    expect(diff!.diskText).toBe('line1\nexternal-agent-change');
    expect(isDiffDirty(diff)).toBe(false);

    store.updateDiffRightText(diff!.diffId, 'line1\nmerged-content');
    expect(isDiffDirty(store.getDiff(diff!.diffId))).toBe(true);
    const diffSave = await store.saveDiff(diff!.diffId, false);
    expect(diffSave.ok).toBe(true);
    expect(postCalls).toBe(1);
    expect(isDiffDirty(store.getDiff(diff!.diffId))).toBe(false);
    // 同步刷新了同地址原编辑 Tab 的最新磁盘基线
    expect(store.getDraft(addr)?.diskText).toBe('line1\nmerged-content');

    // 选择「覆盖」强制写盘可成功覆盖并清除脏态
    const forceRes = await store.saveDraft(addr, true);
    expect(forceRes.ok).toBe(true);
    expect(store.isAddressDirty(addr)).toBe(false);
    store.dispose();
  });

  it('外部修改恰好与当前草稿内容一致时自动消脏而不误报冲突，且高频防抖仅发起单次核验', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/note.txt';
    let fetchCount = 0;
    let diskText = 'a';

    vi.stubGlobal('fetch', async () => {
      fetchCount += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, text: diskText, version: `v${fetchCount}` }),
      };
    });

    store.ensureDraft(addr, 'a');
    await store.verifyDiskNow(addr);
    store.updateDraftText(addr, 'b');
    expect(store.isAddressDirty(addr)).toBe(true);

    // 磁盘内容也变成 'b' -> 自动恢复干净态
    diskText = 'b';
    const res = await store.verifyDiskNow(addr);
    expect(res).toBe('synced');
    expect(store.isAddressDirty(addr)).toBe(false);

    // 连续触发 5 次 30ms 防抖核验，最终只发起 1 次 HTTP 请求
    const before = fetchCount;
    for (let i = 0; i < 5; i += 1) {
      store.scheduleDiskCheck(addr, 30);
    }
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(fetchCount - before).toBe(1);
    store.dispose();
  });

  it('保存遇到 409 冲突时刷新磁盘基线并返回 conflict: true，保留草稿交由统一弹窗处理', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/cfg.yaml';

    vi.stubGlobal('fetch', async (_url: string, init?: { method?: string }) => {
      if (init?.method === 'POST') {
        return { ok: false, status: 409, json: async () => ({ ok: false, error: 'conflict' }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, text: 'disk-v2', version: 'v2' }),
      };
    });

    store.ensureDraft(addr, 'disk-v1');
    store.updateDraftText(addr, 'draft-v1-edited');
    const saveRes = await store.saveDraft(addr, false);
    expect(saveRes.ok).toBe(false);
    expect(saveRes.conflict).toBe(true);
    expect(store.getDraft(addr)?.draftText).toBe('draft-v1-edited');
    expect(store.getDraft(addr)?.diskText).toBe('disk-v2');
    store.dispose();
  });

  it('正确识别未保存 Tab 关闭目标并放行干净 Tab', () => {
    const addr = 'dsh-resource://file/session/s1/a.ts';
    const cleanAddr = 'dsh-resource://file/session/s1/b.ts';
    sidebarDraftStore.ensureDraft(addr, 'old');
    sidebarDraftStore.updateDraftText(addr, 'new');
    sidebarDraftStore.ensureDraft(cleanAddr, 'same');

    const diff = sidebarDraftStore.prepareDiffForAddress(addr)!;
    sidebarDraftStore.bindDiffTab(diff.diffId, 't-diff', 'sidebar://diff/1');

    const sidebarRight = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [
        { id: 't1', kind: 'text', contentId: addr, title: 'a.ts' },
        { id: 't2', kind: 'text', contentId: cleanAddr, title: 'b.ts' },
        {
          id: 't-diff',
          kind: CONFLICT_DIFF_KIND,
          contentId: 'sidebar://diff/1',
          title: 'a.ts',
        },
      ],
    };

    expect(resolveDirtyCloseTarget(sidebarRight, 't1')?.kind).toBe('text');
    expect(resolveDirtyCloseTarget(sidebarRight, 't2')).toBeUndefined();
    expect(resolveDirtyCloseTarget(sidebarRight, 't-diff')).toBeUndefined();
    sidebarDraftStore.updateDiffRightText(diff.diffId, 'edited-right');
    expect(resolveDirtyCloseTarget(sidebarRight, 't-diff')?.kind).toBe('conflict-diff');
  });

  it('逐行 Diff 支持向右箭头精确替换/插入整行，并在 3000 行大文档下保持毫秒级性能', () => {
    expect(isTextDirty('abc', 'abc')).toBe(false);
    expect(isTextDirty('abc', 'abd')).toBe(true);

    const empty = computeLineDiff('a\nb\nc', 'a\nb\nc');
    expect(empty.hasDiff).toBe(false);
    expect(empty.leftChanged.size).toBe(0);
    expect(empty.rightChanged.size).toBe(0);
    expect(empty.hunks).toEqual([]);

    const small = computeLineDiff('a\nold\nc\nremoved', 'a\nnew\nc\nadded1\nadded2');
    expect(small.hasDiff).toBe(true);
    expect([...small.leftChanged]).toEqual([2, 4]);
    expect([...small.rightChanged]).toEqual([2, 4, 5]);
    expect(small.hunks).toHaveLength(2);

    // 向右箭头替换修改行（第 2 行）
    const replaced = applyLeftLineToRight('a\nold\nc\nremoved', 'a\nnew\nc\nadded1\nadded2', 2);
    expect(replaced).toBe('a\nold\nc\nadded1\nadded2');

    // 向右箭头插入右侧缺失的整行（第 2 行）
    const inserted = applyLeftLineToRight('a\nextra\nb', 'a\nb', 2);
    expect(inserted).toBe('a\nextra\nb');

    // 保留 CRLF 换行风格
    const crlf = applyLeftLineToRight('a\nleft2\nc', 'a\r\nright2\r\nc', 2);
    expect(crlf).toBe('a\r\nleft2\r\nc');

    const lines = Array.from({ length: 3000 }, (_, i) => `const line_${i} = ${i};`);
    const edited = [...lines];
    edited[500] = 'const line_500 = 99999;';
    edited.splice(1800, 0, '// inserted line');
    const start = performance.now();
    const big = computeLineDiff(lines.join('\n'), edited.join('\n'));
    const elapsed = performance.now() - start;
    expect(big.hasDiff).toBe(true);
    expect(big.leftChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(1801)).toBe(true);
    expect(elapsed).toBeLessThan(100);
  });

  it('支持未保存临时草稿富预览解析、渲染激活态同步与 Diff 行右侧箭头定位样式', () => {
    const split = splitMarkdownFrontmatter('---\ntitle: Demo\n---\n# Heading\nBody');
    expect(split).toEqual({ source: 'title: Demo', body: '# Heading\nBody' });
    expect(splitMarkdownFrontmatter('# Plain')).toBeUndefined();

    expect(parseDelimitedRows('a,"b,c","d""e"\n1,2,3', ',')).toEqual([
      ['a', 'b,c', 'd"e'],
      ['1', '2', '3'],
    ]);
    expect(parseDelimitedRows('k\tv\nx\ty', '\t')).toEqual([
      ['k', 'v'],
      ['x', 'y'],
    ]);

    // 处于未保存临时草稿渲染态时，顶栏渲染按钮同样标记为激活高亮态
    const triggerAttrs = new Map<string, string>();
    const fakeTrigger = {
      textContent: '源码',
      getAttribute: (k: string) => triggerAttrs.get(k) ?? null,
      hasAttribute: (k: string) => triggerAttrs.has(k),
      setAttribute: (k: string, v: string) => {
        triggerAttrs.set(k, v);
      },
    };
    const fakeEditor = {
      getAttribute: (k: string) => (k === DRAFT_PREVIEW_ATTR ? 'true' : null),
    };
    const frameAttrs = new Map<string, string>([
      ['data-textpreview-url', 'dsh-resource://file/session/s1/README.md'],
    ]);
    const fakeFrame = {
      getAttribute: (k: string) => frameAttrs.get(k) ?? null,
      hasAttribute: (k: string) => frameAttrs.has(k),
      setAttribute: (k: string, v: string) => {
        frameAttrs.set(k, v);
      },
      removeAttribute: (k: string) => {
        frameAttrs.delete(k);
      },
      querySelector: (sel: string) => {
        if (sel === '[data-document-viewer-menu]') return fakeTrigger;
        if (sel === '[data-dsh-sft-editor="true"]') return fakeEditor;
        return null;
      },
    };
    syncViewerMenus({
      querySelectorAll: () => [fakeFrame],
    } as unknown as ParentNode);
    expect(triggerAttrs.get(RENDER_LABEL_ATTR)).toBe('Markdown');
    expect(triggerAttrs.get(RENDER_ACTIVE_ATTR)).toBe('true');

    // Diff 向右箭头作为红色块外侧的独立操作列，且字号继承正文
    expect(CONFLICT_TABS_CSS).toContain('.dsh-sft-diff-arrow-col');
    expect(CONFLICT_TABS_CSS).toContain('font-size: inherit');
    expect(CONFLICT_TABS_CSS).not.toContain('dsh-sft-diff-arrow-wrap');

    // 原编辑 Tab 继续修改草稿时，同地址已打开 Diff Tab 的左侧草稿实时联动更新
    const liveStore = new SidebarDraftStore();
    const liveAddr = 'dsh-resource://file/session/s1/live.txt';
    liveStore.ensureDraft(liveAddr, 'orig');
    liveStore.updateDraftText(liveAddr, 'draft-1');
    const liveDiff = liveStore.prepareDiffForAddress(liveAddr)!;
    expect(liveDiff.draftText).toBe('draft-1');
    liveStore.updateDraftText(liveAddr, 'draft-2-live-updated');
    expect(liveStore.getDiff(liveDiff.diffId)?.draftText).toBe('draft-2-live-updated');
    liveStore.dispose();
  });

  it('为 .vue 单文件组件的 template、script 与 style 区块生成完整高亮标记与主题 CSS', async () => {
    const collectTokens = async (filePath: string, doc: string) => {
      const lang = await resolveEditorLanguage(filePath);
      expect(lang.label).toBe('vue');
      const state = EditorState.create({ doc, extensions: [lang.extension] });
      const tree = ensureSyntaxTree(state, doc.length, 5000);
      expect(tree).not.toBeNull();
      const tokens: Array<{ readonly text: string; readonly classes: string }> = [];
      highlightTree(tree!, [...EDITOR_HIGHLIGHTERS], (from, to, classes) => {
        tokens.push({ text: doc.slice(from, to), classes });
      });
      return tokens;
    };

    const sfc = [
      '<template>',
      '  <div class="card" v-if="visible" :title="msg">',
      '    <button @click="handleClick()">{{ count + 1 }}</button>',
      '  </div>',
      '</template>',
      '',
      '<script setup lang="ts">',
      'interface Props { title: string }',
      'const count = ref<number>(0);',
      'function handleClick() {',
      '  return count;',
      '}',
      '</script>',
      '',
      '<style scoped lang="scss">',
      '.card {',
      '  color: #ffffff;',
      '  padding: 12px;',
      '}',
      '</style>',
    ].join('\n');

    const tokens = await collectTokens('src/components/CounterCard.vue', sfc);
    const hasToken = (text: string, className: string): boolean =>
      tokens.some((tok) => tok.text === text && tok.classes.split(' ').includes(className));

    // <template> 区块：标签名、属性名、Vue 指令、字符串与插值表达式
    expect(hasToken('template', 'tok-tagName')).toBe(true);
    expect(hasToken('div', 'tok-tagName')).toBe(true);
    expect(hasToken('class', 'tok-attributeName')).toBe(true);
    expect(hasToken('"card"', 'tok-string')).toBe(true);
    expect(hasToken('v-if', 'tok-keyword')).toBe(true);
    expect(hasToken('handleClick', 'tok-function')).toBe(true);
    expect(hasToken('1', 'tok-number')).toBe(true);

    // <script setup lang="ts"> 区块：TS 类型与关键字、函数调用
    expect(hasToken('lang', 'tok-attributeName')).toBe(true);
    expect(hasToken('interface', 'tok-keyword')).toBe(true);
    expect(hasToken('Props', 'tok-typeName')).toBe(true);
    expect(hasToken('const', 'tok-keyword')).toBe(true);
    expect(hasToken('number', 'tok-typeName')).toBe(true);
    expect(hasToken('handleClick', 'tok-function')).toBe(true);
    expect(hasToken('0', 'tok-number')).toBe(true);

    // <style scoped lang="scss"> 区块：类名、CSS 属性、颜色与数值单位
    expect(hasToken('scoped', 'tok-attributeName')).toBe(true);
    expect(hasToken('card', 'tok-className')).toBe(true);
    expect(hasToken('color', 'tok-propertyName')).toBe(true);
    expect(hasToken('#ffffff', 'tok-literal')).toBe(true);
    expect(hasToken('12', 'tok-number')).toBe(true);

    // 边界情况：空文件、单区块与 JSX/TSX 均不报错且保持高亮
    expect(await collectTokens('Empty.VUE', '')).toEqual([]);
    const scriptOnly = await collectTokens(
      'ScriptOnly.vue',
      '<script setup lang="tsx">\nconst el = <span />;\n</script>',
    );
    expect(
      scriptOnly.some((tok) => tok.text === 'const' && tok.classes.includes('tok-keyword')),
    ).toBe(true);
    expect(
      scriptOnly.some((tok) => tok.text === 'span' && tok.classes.includes('tok-tagName')),
    ).toBe(true);

    // 主题样式表包含补充 tok-* 到宿主 --shiki-token-* 变量的映射
    expect(EDITOR_STYLE_CSS).toContain('.tok-tagName');
    expect(EDITOR_STYLE_CSS).toContain('.tok-attributeName');
    expect(EDITOR_STYLE_CSS).toContain('.tok-propertyName');
    expect(EDITOR_STYLE_CSS).toContain('--shiki-token-parameter');
  });

  it('在 .vue 冲突 Diff 左右两栏与整行替换后均保持完整 Vue 语法高亮', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/src/views/HomeView.vue';
    const diskV1 = '<template>\n  <div class="old">{{ title }}</div>\n</template>\n';
    const draftText =
      '<template>\n  <section class="new" v-if="ready">{{ title }}</section>\n</template>\n';
    const diskV2 = '<template>\n  <div class="remote">{{ subtitle }}</div>\n</template>\n';
    let currentDisk = diskV1;
    let currentVer = 'v1';

    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, text: currentDisk, version: currentVer }),
    }));

    store.ensureDraft(addr, diskV1);
    await store.verifyDiskNow(addr);
    store.updateDraftText(addr, draftText);

    currentDisk = diskV2;
    currentVer = 'v2';
    await store.verifyDiskNow(addr);
    const diffRec = store.prepareDiffForAddress(addr)!;

    expect(diffRec.basename).toBe('HomeView.vue');
    const lang = await resolveEditorLanguage(diffRec.path);
    expect(lang.label).toBe('vue');

    const collectClasses = (doc: string): Set<string> => {
      const state = EditorState.create({ doc, extensions: [lang.extension] });
      const tree = ensureSyntaxTree(state, doc.length, 5000)!;
      const seen = new Set<string>();
      highlightTree(tree, [...EDITOR_HIGHLIGHTERS], (_from, _to, classes) => {
        for (const cls of classes.split(' ')) {
          if (cls) seen.add(cls);
        }
      });
      return seen;
    };

    const leftClasses = collectClasses(diffRec.draftText);
    const rightClasses = collectClasses(diffRec.diffRightText);
    expect(leftClasses.has('tok-tagName')).toBe(true);
    expect(leftClasses.has('tok-attributeName')).toBe(true);
    expect(leftClasses.has('tok-keyword')).toBe(true);
    expect(rightClasses.has('tok-tagName')).toBe(true);
    expect(rightClasses.has('tok-attributeName')).toBe(true);

    // 执行向左到右整行替换后，右侧更新文本仍可解析完整 Vue 语法高亮且差异收敛
    const diff = computeLineDiff(diffRec.draftText, diffRec.diffRightText);
    expect(diff.hasDiff).toBe(true);
    expect(diff.leftChanged.has(2)).toBe(true);
    const mergedRight = applyLeftLineToRight(diffRec.draftText, diffRec.diffRightText, 2);
    expect(mergedRight).toBe(diffRec.draftText);
    expect(collectClasses(mergedRight).has('tok-keyword')).toBe(true);
    expect(CONFLICT_TABS_CSS).toContain('.dsh-sft-diff-removed');
    expect(CONFLICT_TABS_CSS).toContain('.dsh-sft-diff-added');
    store.dispose();
  });

  it('编辑器与 Diff 分包按需入口导出完整符号，未打开文件时不触发加载且支持并发去重', async () => {
    const chunkLoader = await import('../src/client/chunk-loader.ts');
    const langMeta = await import('../src/client/sidebar-file-tools/language-meta.ts');
    chunkLoader.clearChunkLoaderCacheForTests();

    expect(langMeta.resolveLanguageLabel('src/app.tsx')).toBe('tsx');
    expect(langMeta.resolveLanguageLabel('notes.txt')).toBe('txt');
    expect(langMeta.resolveEditorLanguageMeta('Home.vue').languageKey).toBe('vue');
    expect(langMeta.resolveEditorLanguageMeta('README').languageKey).toBeUndefined();

    const loadSpy = vi.spyOn(chunkLoader, 'loadClientChunk');
    const [first, second] = await Promise.all([
      chunkLoader.loadClientChunk(
        'client.editor.js',
        () => import('../src/client/sidebar-file-tools/editor-entry.ts'),
      ),
      chunkLoader.loadClientChunk(
        'client.editor.js',
        () => import('../src/client/sidebar-file-tools/editor-entry.ts'),
      ),
    ]);
    expect(first).toBe(second);
    expect(typeof first.EditableCodeEditor).toBe('function');
    expect(typeof first.computeLineDiff).toBe('function');
    expect(typeof first.applyLeftLineToRight).toBe('function');
    expect(loadSpy).toHaveBeenCalledTimes(2);
    chunkLoader.clearChunkLoaderCacheForTests();
  });
});
