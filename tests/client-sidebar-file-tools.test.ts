// 「右侧文件栏增强」前端纯逻辑测试：隐藏项偏好、地址解析、草稿状态、逐行 Diff、Vue 高亮与按需分包。
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import type { Context } from '@deepseek-ai/cordis';
import { highlightTree } from '@lezer/highlight';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  defaultRenderLabelForPath,
  EDITABLE_RICH_SOURCE_RENDERER_ID,
  EDITABLE_TEXT_RENDERER_ID,
  errorKeyForCode,
  hasRichPreview,
  PLAIN_BODY_ID,
  parseFileResourceAddress,
  SHADOW_PRIORITY,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  EDITOR_HIGHLIGHTERS,
  resolveEditorLanguage,
} from '../src/client/sidebar-file-tools/editor-engine.ts';
import {
  installHiddenFilesSync,
  MANUAL_HIDDEN_OFF_KEY,
  readManualHiddenOff,
  recordManualHiddenToggle,
  resolveHostSearchPreferencesBridge,
  type StorageLike,
  workspaceKey,
} from '../src/client/sidebar-file-tools/hidden-files.ts';
import {
  collectKnownCwds,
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
  DOCUMENT_ACTION_SLOT,
  MARKDOWN_BODY_ID,
} from '../src/client/sidebar-file-tools/markdown-line-highlight.tsx';
import {
  CONFLICT_DIFF_KIND,
  resolveDirtyCloseTarget,
  TEXT_PREVIEW_TAB_ID,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

/** 构造内存 Storage 实现。 */
function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sidebarDraftStore.dispose();
});

describe('sidebar-file-tools 隐藏项偏好与桥接解析', () => {
  it('规范化工作区根路径键与宿主保持一致', () => {
    expect(workspaceKey('/repo/app/')).toBe('/repo/app');
    expect(workspaceKey('/')).toBe('/');
    expect(workspaceKey('D:\\repo\\app\\')).toBe('D:\\repo\\app');
    expect(workspaceKey('C:\\')).toBe('C:\\');
  });

  it('维护单工作区手动关闭记忆并允许手动恢复自动开启', () => {
    const storage = makeMemoryStorage();
    recordManualHiddenToggle(storage, '/repo/a/', false);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(true);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual(['/repo/a']);

    recordManualHiddenToggle(storage, '/repo/a', true);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(false);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual([]);
  });

  it('从宿主 sidebar.right.pane.tab 槽位解析搜索偏好桥接', () => {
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
    bridge?.setShowHidden('/repo/alpha', true);
    expect(setCalls).toEqual([{ cwd: '/repo/alpha', showHidden: true }]);
    expect(bridge?.getShowHidden?.('/repo/alpha')).toBe(true);
    expect(resolveHostSearchPreferencesBridge({ entries: () => [] })).toBeUndefined();
  });

  it('收集已知目录时覆盖 workspaces、初始 cwd、workingDirectory 投影并去重', () => {
    expect(collectKnownCwds({} as Context)).toEqual([]);

    const mockCtx = {
      workspaces: {
        list: {
          getSnapshot: () => ({
            items: [{ path: '/repo/ws-1/' }, { root: '   ' }],
            workspaces: [{ directory: '/repo/ws-2' }],
          }),
        },
      },
      get: (name: string) => {
        if (name !== 'sessions') return undefined;
        return {
          list: {
            getSnapshot: () => ({
              ids: ['s1', 's2', 's3'],
              byId: {
                s1: {
                  cwd: '/repo/ws-1',
                  projectionValues: { workingDirectory: '/repo/ws-1/worktrees/a' },
                },
                s2: {
                  cwd: '/repo/s2-root',
                  projectionValues: { workingDirectory: '   ' },
                },
              },
              projectionsBySession: {
                s1: { values: { workingDirectory: '/repo/ws-1/worktrees/a/' } },
                s2: { values: { workingDirectory: '/repo/s2-root/packages/app' } },
              },
            }),
          },
          binding: (sessionId: string) =>
            sessionId === 's3'
              ? {
                  session: {
                    projections: {
                      faceOf: (key: string) =>
                        key === 'workingDirectory'
                          ? { getSnapshot: () => '/repo/s3-live/sub' }
                          : undefined,
                    },
                  },
                }
              : undefined,
        };
      },
    } as unknown as Context;

    expect(collectKnownCwds(mockCtx)).toEqual([
      '/repo/ws-1/',
      '/repo/ws-2',
      '/repo/ws-1/worktrees/a',
      '/repo/s2-root',
      '/repo/s2-root/packages/app',
      '/repo/s3-live/sub',
    ]);
  });

  it('会话订阅触发 workingDirectory 变更后为新增子目录开启 showHidden', () => {
    let sessionSnapshot: Record<string, unknown> = {
      ids: ['s1'],
      byId: { s1: { cwd: '/repo/alpha' } },
      projectionsBySession: {},
    };
    const listeners = new Set<() => void>();
    const memoryPrefs = new Map<string, boolean>();
    const setCalls: Array<{ cwd: string; showHidden: boolean }> = [];
    const storage = makeMemoryStorage();

    const mockCtx = {
      get: (name: string) =>
        name === 'sessions'
          ? {
              list: {
                getSnapshot: () => sessionSnapshot,
                subscribe: (listener: () => void) => {
                  listeners.add(listener);
                  return () => listeners.delete(listener);
                },
              },
            }
          : undefined,
    } as unknown as Context;

    const slots = {
      entries: (slotName: string) =>
        slotName === 'sidebar.right.pane.tab'
          ? [
              {
                key: '@deepseek-ai/dsh-client-ui-sidebar-files',
                store: { create: () => ({ actions: {} }) },
                inject: () => ({
                  setSearchPreferences: (cwd: string, patch: { showHidden: boolean }) => {
                    setCalls.push({ cwd, showHidden: patch.showHidden });
                    memoryPrefs.set(workspaceKey(cwd), patch.showHidden);
                  },
                  keyedHooks: {
                    searchPreferences: (cwd: string) => ({
                      getSnapshot: () => ({
                        showHidden: memoryPrefs.get(workspaceKey(cwd)) ?? false,
                      }),
                    }),
                  },
                }),
              },
            ]
          : [],
    };

    const dispose = installHiddenFilesSync({
      getKnownCwds: () => collectKnownCwds(mockCtx),
      subscribeCwds: (onChange) => {
        const sub = mockCtx.get('sessions' as never) as {
          list: { subscribe: (fn: () => void) => () => void };
        };
        return sub.list.subscribe(onChange);
      },
      slots,
      storage,
    });

    expect(setCalls).toEqual([{ cwd: '/repo/alpha', showHidden: true }]);
    expect(memoryPrefs.get('/repo/alpha')).toBe(true);

    sessionSnapshot = {
      ids: ['s1'],
      byId: {
        s1: {
          cwd: '/repo/alpha',
          projectionValues: { workingDirectory: '/repo/alpha/worktrees/094' },
        },
      },
      projectionsBySession: {
        s1: { values: { workingDirectory: '/repo/alpha/worktrees/094' } },
      },
    };
    for (const listener of listeners) listener();

    expect(setCalls).toEqual([
      { cwd: '/repo/alpha', showHidden: true },
      { cwd: '/repo/alpha/worktrees/094', showHidden: true },
    ]);
    expect(memoryPrefs.get('/repo/alpha/worktrees/094')).toBe(true);

    dispose();
    expect(listeners.size).toBe(0);
  });

  it('保留单个工作目录的手动关闭记录且不阻断其他未关闭目录同步', () => {
    const subDir = '/repo/alpha/worktrees/094';
    const rootDir = '/repo/alpha';
    const storage = makeMemoryStorage();
    recordManualHiddenToggle(storage, `${subDir}/`, false);

    let sessionSnapshot: Record<string, unknown> = {
      ids: ['s1'],
      byId: {
        s1: {
          cwd: rootDir,
          projectionValues: { workingDirectory: subDir },
        },
      },
      projectionsBySession: {
        s1: { values: { workingDirectory: subDir } },
      },
    };
    const listeners = new Set<() => void>();
    const memoryPrefs = new Map<string, boolean>();
    const setCalls: Array<{ cwd: string; showHidden: boolean }> = [];

    const mockCtx = {
      get: (name: string) =>
        name === 'sessions'
          ? {
              list: {
                getSnapshot: () => sessionSnapshot,
                subscribe: (listener: () => void) => {
                  listeners.add(listener);
                  return () => listeners.delete(listener);
                },
              },
            }
          : undefined,
    } as unknown as Context;

    const dispose = installHiddenFilesSync({
      getKnownCwds: () => collectKnownCwds(mockCtx),
      subscribeCwds: (onChange) => {
        const sub = mockCtx.get('sessions' as never) as {
          list: { subscribe: (fn: () => void) => () => void };
        };
        return sub.list.subscribe(onChange);
      },
      preferencesBridge: {
        setShowHidden: (cwd, showHidden) => {
          setCalls.push({ cwd, showHidden });
          memoryPrefs.set(workspaceKey(cwd), showHidden);
          return true;
        },
        getShowHidden: (cwd) => memoryPrefs.get(workspaceKey(cwd)) ?? false,
      },
      storage,
    });

    expect(setCalls).toEqual([{ cwd: rootDir, showHidden: true }]);
    expect(memoryPrefs.get(subDir)).toBeUndefined();

    // 再次触发订阅时已开启的根目录不再重复写入，已手动关闭的子目录保持跳过
    sessionSnapshot = { ...sessionSnapshot };
    for (const listener of listeners) listener();
    expect(setCalls).toEqual([{ cwd: rootDir, showHidden: true }]);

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

  it('识别常见代码与文本语言、渲染标签并映射服务端错误码', async () => {
    expect((await resolveEditorLanguage('src/index.ts')).label).toBe('typescript');
    expect((await resolveEditorLanguage('config.yml')).label).toBe('yaml');
    expect((await resolveEditorLanguage('README.md')).label).toBe('markdown');
    expect((await resolveEditorLanguage('src/App.vue')).label).toBe('vue');
    expect((await resolveEditorLanguage('src/APP.VUE')).label).toBe('vue');
    expect((await resolveEditorLanguage('.env')).label).toBe('text');

    expect(defaultRenderLabelForPath('README.md')).toBe('Markdown');
    expect(defaultRenderLabelForPath('index.html')).toBe('HTML');
    expect(defaultRenderLabelForPath('icon.svg')).toBe('SVG');
    expect(defaultRenderLabelForPath('data.csv')).toBe('CSV');

    expect(errorKeyForCode('not-found')).toBe('sidebarFileTools.editor.error.notFound');
    expect(errorKeyForCode('permission-denied')).toBe(
      'sidebarFileTools.editor.error.permissionDenied',
    );
    expect(errorKeyForCode('too-large')).toBe('sidebarFileTools.editor.error.tooLarge');
    expect(errorKeyForCode('not-text')).toBe('sidebarFileTools.editor.error.notText');
    expect(errorKeyForCode('other')).toBe('sidebarFileTools.editor.error.unknown');
  });

  it('以 priority -2 覆盖宿主代码与纯文本正文槽位且不注册配置页槽位，随卸载全部移除', () => {
    const registered: Array<{ name: string; key: string; priority?: number }> = [];
    let removed = 0;
    const effects: Array<() => void> = [];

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
        name: DOCUMENT_ACTION_SLOT,
        key: MARKDOWN_BODY_ID,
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
    expect(registered.some((item) => item.name === 'plugins.row.config')).toBe(false);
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

describe('sidebar-file-tools 草稿持久化、实时按内容脏判、关闭确认与冲突分离 Diff', () => {
  it('跨组件重挂与首次加载完成时不丢失草稿，且严格按内容实时判定未保存状态', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/README.md';
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, text: 'hello\nworld', version: 'v1' }),
    }));

    store.ensureDraft(addr, 'hello\nworld');
    await store.verifyDiskNow(addr);
    expect(store.isAddressDirty(addr)).toBe(false);

    store.updateDraftText(addr, 'hello\nworld\nedit');
    expect(store.isAddressDirty(addr)).toBe(true);
    expect(store.hasAnyDirty()).toBe(true);

    const remounted = store.ensureDraft(addr, 'hello\nworld');
    expect(remounted.draftText).toBe('hello\nworld\nedit');
    expect(store.isAddressDirty(addr)).toBe(true);

    store.updateDraftText(addr, 'hello\nworld');
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.hasAnyDirty()).toBe(false);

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

    const noopRes = await store.saveDraft(addr, false);
    expect(noopRes.ok).toBe(true);
    expect(noopRes.noop).toBe(true);
    expect(postCalls).toBe(0);

    store.updateDraftText(addr, 'line1\nmy-unsaved-edit');
    expect(store.isAddressDirty(addr)).toBe(true);

    diskText = 'line1\nexternal-agent-change';
    diskVersion = 'v2';
    const outcome = await store.verifyDiskNow(addr);
    expect(outcome).toBe('conflict');
    expect(store.getDraft(addr)?.draftText).toBe('line1\nmy-unsaved-edit');
    expect(store.getDraft(addr)?.diskText).toBe('line1\nexternal-agent-change');
    expect(store.getDraft(addr)?.baseVersion).toBe('v1');
    expect(store.getDraft(addr)?.diskVersion).toBe('v2');

    const conflictSave = await store.saveDraft(addr, false);
    expect(conflictSave.ok).toBe(false);
    expect(conflictSave.conflict).toBe(true);
    expect(postCalls).toBe(0);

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
    expect(store.getDraft(addr)?.diskText).toBe('line1\nmerged-content');

    const forceRes = await store.saveDraft(addr, true);
    expect(forceRes.ok).toBe(true);
    expect(store.isAddressDirty(addr)).toBe(false);
    store.dispose();
  });

  it('外部修改恰好与当前草稿内容一致时自动消脏而不误报冲突，且高频防抖仅发起单次核验', async () => {
    vi.useFakeTimers();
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

    diskText = 'b';
    const res = await store.verifyDiskNow(addr);
    expect(res).toBe('synced');
    expect(store.isAddressDirty(addr)).toBe(false);

    const before = fetchCount;
    for (let i = 0; i < 5; i += 1) {
      store.scheduleDiskCheck(addr, 30);
    }
    await vi.advanceTimersByTimeAsync(70);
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

  it('逐行 Diff 支持向右箭头精确替换/插入整行，并保留 CRLF 与大文档正确性', () => {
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

    const replaced = applyLeftLineToRight('a\nold\nc\nremoved', 'a\nnew\nc\nadded1\nadded2', 2);
    expect(replaced).toBe('a\nold\nc\nadded1\nadded2');

    const inserted = applyLeftLineToRight('a\nextra\nb', 'a\nb', 2);
    expect(inserted).toBe('a\nextra\nb');

    const crlf = applyLeftLineToRight('a\nleft2\nc', 'a\r\nright2\r\nc', 2);
    expect(crlf).toBe('a\r\nleft2\r\nc');

    const lines = Array.from({ length: 3000 }, (_, i) => `const line_${i} = ${i};`);
    const edited = [...lines];
    edited[500] = 'const line_500 = 99999;';
    edited.splice(1800, 0, '// inserted line');
    const big = computeLineDiff(lines.join('\n'), edited.join('\n'));
    expect(big.hasDiff).toBe(true);
    expect(big.leftChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(1801)).toBe(true);
  });

  it('支持未保存临时草稿富预览解析与 Diff 左侧草稿实时联动更新', () => {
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

  it('为 .vue 单文件组件的 template、script 与 style 区块生成完整高亮标记', async () => {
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

    expect(hasToken('template', 'tok-tagName')).toBe(true);
    expect(hasToken('div', 'tok-tagName')).toBe(true);
    expect(hasToken('class', 'tok-attributeName')).toBe(true);
    expect(hasToken('"card"', 'tok-string')).toBe(true);
    expect(hasToken('v-if', 'tok-keyword')).toBe(true);
    expect(hasToken('handleClick', 'tok-function')).toBe(true);
    expect(hasToken('1', 'tok-number')).toBe(true);

    expect(hasToken('lang', 'tok-attributeName')).toBe(true);
    expect(hasToken('interface', 'tok-keyword')).toBe(true);
    expect(hasToken('Props', 'tok-typeName')).toBe(true);
    expect(hasToken('const', 'tok-keyword')).toBe(true);
    expect(hasToken('number', 'tok-typeName')).toBe(true);
    expect(hasToken('handleClick', 'tok-function')).toBe(true);
    expect(hasToken('0', 'tok-number')).toBe(true);

    expect(hasToken('scoped', 'tok-attributeName')).toBe(true);
    expect(hasToken('card', 'tok-className')).toBe(true);
    expect(hasToken('color', 'tok-propertyName')).toBe(true);
    expect(hasToken('#ffffff', 'tok-literal')).toBe(true);
    expect(hasToken('12', 'tok-number')).toBe(true);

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

    const diff = computeLineDiff(diffRec.draftText, diffRec.diffRightText);
    expect(diff.hasDiff).toBe(true);
    expect(diff.leftChanged.has(2)).toBe(true);
    const mergedRight = applyLeftLineToRight(diffRec.draftText, diffRec.diffRightText, 2);
    expect(mergedRight).toBe(diffRec.draftText);
    expect(collectClasses(mergedRight).has('tok-keyword')).toBe(true);
    store.dispose();
  });

  it('编辑器与 Diff 分包按需入口导出完整符号，支持并发去重', async () => {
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
