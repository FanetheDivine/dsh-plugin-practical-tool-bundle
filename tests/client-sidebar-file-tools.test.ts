// 「右侧文件栏增强」前端单元测试：覆盖隐藏项默认开启、手动关闭记忆、隐藏文件夹透明度标记与卸载。
import type { Context } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  mapConfigErrorKey,
  SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
  stepFontSizeDraft,
} from '../src/client/sidebar-file-tools/config-panel.tsx';
import {
  CODE_BODY_ID,
  defaultRenderLabelForPath,
  EDITOR_STYLE_CSS,
  errorKeyForCode,
  hasRichPreview,
  NO_PREVIEW_ATTR,
  PLAIN_BODY_ID,
  parseFileResourceAddress,
  RENDER_ACTIVE_ATTR,
  RENDER_LABEL_ATTR,
  SHADOW_PRIORITY,
  syncViewerMenus,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import { resolveEditorLanguage } from '../src/client/sidebar-file-tools/editor-engine.ts';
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
  type StorageLike,
  seedWorkspaceShowHidden,
  syncHiddenDirMarks,
  workspaceKey,
} from '../src/client/sidebar-file-tools/hidden-files.ts';
import {
  DOCUMENT_BODY_SLOT,
  installSidebarFileTools,
} from '../src/client/sidebar-file-tools/index.tsx';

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

  it('识别常见代码与文本语言并映射服务端错误码', () => {
    expect(resolveEditorLanguage('src/index.ts').label).toBe('typescript');
    expect(resolveEditorLanguage('config.yml').label).toBe('yaml');
    expect(resolveEditorLanguage('README.md').label).toBe('markdown');
    expect(resolveEditorLanguage('.env').label).toBe('text');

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
    ]);

    for (const dispose of effects) dispose();
    expect(removed).toBe(3);
  });
});

describe('sidebar-file-tools 配置页正文字号控制', () => {
  it('校验字号草稿输入与步进边界', () => {
    expect(parseFontSizeDraft('')).toBeNull();
    expect(parseFontSizeDraft('  ')).toBeNull();
    expect(parseFontSizeDraft('10')).toBe(10);
    expect(parseFontSizeDraft('28')).toBe(28);
    expect(parseFontSizeDraft('9')).toBeUndefined();
    expect(parseFontSizeDraft('29')).toBeUndefined();
    expect(parseFontSizeDraft('14.5')).toBeUndefined();

    expect(stepFontSizeDraft('', 1)).toBe('15');
    expect(stepFontSizeDraft('10', -1)).toBe('10');
    expect(stepFontSizeDraft('28', 1)).toBe('28');

    expect(mapConfigErrorKey('invalid-request')).toBe('sidebarFileTools.config.error.invalid');
    expect(mapConfigErrorKey('unavailable')).toBe('sidebarFileTools.config.error.unavailable');
    expect(mapConfigErrorKey('apply-failed')).toBe('sidebarFileTools.config.error.apply');
    expect(mapConfigErrorKey(undefined)).toBe('sidebarFileTools.config.error.unknown');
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
      reset: async () => ({ ok: true, config: { fontSize: null } }),
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(styleEl).not.toBeNull();
    expect(styleEl!.textContent).toContain('20px');

    dispose();
    expect(styleEl!.isRemoved()).toBe(true);
  });
});
