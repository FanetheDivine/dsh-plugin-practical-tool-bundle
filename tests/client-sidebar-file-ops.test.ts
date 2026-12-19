/**
 * 右侧文件栏增强前端文件操作单测：覆盖右键菜单根目录过滤、草稿前缀迁移、
 * Tab 原地替换与关闭保护、多级新建、路径栏编辑、剪贴板仲裁与快捷键门禁。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zh } from '../src/client/locales.ts';
import {
  type ContextMenuActionLike,
  type ContextMenusLike,
  executeConfirmedDelete,
  installFileOpsContextMenu,
  isWorkspaceRootPath,
  parentDirectoryOf,
} from '../src/client/sidebar-file-tools/context-menu.tsx';
import { formatDeleteWarning } from '../src/client/sidebar-file-tools/delete-confirm.tsx';
import {
  clearDirBrowserStateCache,
  createDirBrowserTabComponents,
  DIR_BROWSER_CSS,
  DIR_BROWSER_KIND,
  dirBrowserCacheKey,
  getCachedExpandedDirs,
} from '../src/client/sidebar-file-tools/dir-browser-tab.tsx';
import {
  buildSessionFileAddress,
  remapPathPrefix,
  resolveAddressAbsolutePath,
  sidebarDraftStore,
} from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  clearFileClipboard,
  decidePasteSource,
  executePasteIntoDirectory,
  getFileClipboard,
  setFileClipboard,
} from '../src/client/sidebar-file-tools/file-clipboard.ts';
import { installFileShortcuts } from '../src/client/sidebar-file-tools/file-shortcuts.ts';
import {
  findExistingDirBrowserTab,
  installDirectoryRowMenuSourceTracking,
  isDirectoryRowContextMenuSource,
  openFolderInNewTab,
} from '../src/client/sidebar-file-tools/folder-open.ts';
import {
  computeRenameSelection,
  disposeInlineTreeInput,
  INLINE_INPUT_CSS,
} from '../src/client/sidebar-file-tools/inline-tree-input.tsx';
import {
  PATH_BAR_CSS,
  submitPathBarNavigation,
} from '../src/client/sidebar-file-tools/path-bar-edit.tsx';
import {
  readHostSessionDirectory,
  readSessionDirectory,
  selectSessionDirectory,
} from '../src/client/sidebar-file-tools/session-cwd.ts';
import { syncDeletedPath, syncRenamedPath } from '../src/client/sidebar-file-tools/tab-sync.ts';
import type {
  SidebarRightLike,
  SidebarTabRecordLike,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

afterEach(() => {
  disposeInlineTreeInput();
  clearFileClipboard();
  sidebarDraftStore.dispose();
  vi.restoreAllMocks();
});

const translate = (key: keyof typeof zh): string => zh[key];

describe('US1: 重命名菜单、草稿迁移与 Tab 同步', () => {
  it('工作区根目录隐藏重命名项，非根目录与文件行显示重命名项', () => {
    const contributions: Array<{
      id: string;
      target: 'file' | 'directory';
      resolve: (
        target: { sessionId: string; path: string },
        signal: AbortSignal,
      ) => readonly ContextMenuActionLike[];
    }> = [];
    const contextMenus: ContextMenusLike = {
      register(c) {
        contributions.push(c);
        return () => {};
      },
      notify: vi.fn(),
    };

    const dispose = installFileOpsContextMenu(contextMenus, undefined, {
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => undefined,
      getContextMenus: () => contextMenus,
      t: translate,
    });

    const dirContrib = contributions.find((c) => c.target === 'directory');
    const fileContrib = contributions.find((c) => c.target === 'file');
    const ac = new AbortController();

    const rootActions =
      dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj' }, ac.signal) ?? [];
    expect(rootActions.some((a) => a.id === 'rename')).toBe(false);

    const subActions =
      dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src' }, ac.signal) ?? [];
    expect(subActions.some((a) => a.id === 'rename')).toBe(true);

    const fileActions =
      fileContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src/a.ts' }, ac.signal) ?? [];
    expect(fileActions.some((a) => a.id === 'rename')).toBe(true);

    expect(isWorkspaceRootPath('d:\\work\\proj\\', 'D:/work/proj')).toBe(true);
    expect(parentDirectoryOf('D:/work/proj/src/a.ts')).toBe('D:/work/proj/src');

    dispose();
  });

  it('重命名默认选中规则：常规文件选中不含扩展名主干，目录与点文件全选', () => {
    expect(computeRenameSelection('index.test.ts', 'file')).toEqual({ start: 0, end: 10 });
    expect(computeRenameSelection('.env', 'file')).toEqual({ start: 0, end: 4 });
    expect(computeRenameSelection('components.v2', 'directory')).toEqual({ start: 0, end: 13 });
  });

  it('重命名文件夹后原子迁移未保存草稿并通过 replaceTab 原地替换受影响 Tab', () => {
    const cwd = 'D:/work/proj';
    const oldAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir/app.ts');
    const newAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir2/app.ts');

    expect(resolveAddressAbsolutePath(oldAddr, cwd)).toBe('D:/work/proj/src/dir/app.ts');
    expect(
      remapPathPrefix(
        'D:/work/proj/src/dir/app.ts',
        'D:/work/proj/src/dir',
        'D:/work/proj/src/dir2',
      ),
    ).toBe('D:/work/proj/src/dir2/app.ts');

    // 预置未保存草稿
    sidebarDraftStore.ensureDraft(oldAddr, 'initial');
    sidebarDraftStore.updateDraftText(oldAddr, 'unsaved draft body');
    expect(sidebarDraftStore.isAddressDirty(oldAddr)).toBe(true);

    const openResourceIn = vi.fn();
    const tabs: SidebarTabRecordLike[] = [
      { id: 'tab-1', kind: 'text', contentId: oldAddr, title: 'app.ts', paneId: 'pane-1' },
    ];
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => tabs,
      openResourceIn,
    };

    syncRenamedPath(sidebarRight, 's1', cwd, 'D:/work/proj/src/dir', 'D:/work/proj/src/dir2');

    // 旧地址草稿已迁走，新地址完整保留未保存内容
    expect(sidebarDraftStore.getDraft(oldAddr)).toBeUndefined();
    const migrated = sidebarDraftStore.getDraft(newAddr);
    expect(migrated?.draftText).toBe('unsaved draft body');
    expect(migrated?.path).toBe('src/dir2/app.ts');
    expect(openResourceIn).toHaveBeenCalledWith('s1', newAddr, {
      replaceTab: 'tab-1',
      paneId: 'pane-1',
    });
  });

  it('删除文件夹后直接关闭干净 Tab，并对存在未保存草稿的 Tab 调用 close 走保护流程', () => {
    const cwd = 'D:/work/proj';
    const cleanAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp/clean.ts');
    const dirtyAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp/dirty.ts');

    sidebarDraftStore.ensureDraft(dirtyAddr, 'initial');
    sidebarDraftStore.updateDraftText(dirtyAddr, 'dirty changes');

    const closeIn = vi.fn();
    const close = vi.fn();
    const tabs: SidebarTabRecordLike[] = [
      { id: 't-clean', kind: 'text', contentId: cleanAddr, title: 'clean.ts' },
      { id: 't-dirty', kind: 'text', contentId: dirtyAddr, title: 'dirty.ts' },
    ];
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => tabs,
      closeIn,
      close,
    };

    syncDeletedPath(sidebarRight, 's1', cwd, 'D:/work/proj/tmp');

    expect(closeIn).toHaveBeenCalledWith('s1', 't-clean');
    expect(close).toHaveBeenCalledWith('t-dirty');
  });
});

describe('US2: 新建单级与多级文件及文件夹菜单入口', () => {
  it('根目录、子目录与文件行均提供新建文件与新建文件夹，且文件行作用于父目录', () => {
    const contributions: Array<{
      id: string;
      target: 'file' | 'directory';
      resolve: (
        target: { sessionId: string; path: string },
        signal: AbortSignal,
      ) => readonly ContextMenuActionLike[];
    }> = [];
    const contextMenus: ContextMenusLike = {
      register(c) {
        contributions.push(c);
        return () => {};
      },
      notify: vi.fn(),
    };

    const dispose = installFileOpsContextMenu(contextMenus, undefined, {
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => undefined,
      getContextMenus: () => contextMenus,
      t: translate,
    });

    const dirContrib = contributions.find((c) => c.target === 'directory');
    const fileContrib = contributions.find((c) => c.target === 'file');
    const ac = new AbortController();

    const rootActions =
      dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj' }, ac.signal) ?? [];
    expect(rootActions.map((a) => a.id)).toContain('new-file');
    expect(rootActions.map((a) => a.id)).toContain('new-folder');

    const fileActions =
      fileContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src/index.ts' }, ac.signal) ?? [];
    expect(fileActions.map((a) => a.id)).toContain('new-file');
    expect(fileActions.map((a) => a.id)).toContain('new-folder');
    expect(parentDirectoryOf('D:/work/proj/src/index.ts')).toBe('D:/work/proj/src');

    dispose();
  });
});

describe('US3: 路径栏编辑与文件/外部目录跳转路由', () => {
  it('路径解析为文件时从预览页原地替换 Tab，解析为外部目录时切换目录浏览 Tab，回到 cwd 时切回原生 files Tab', async () => {
    const openResourceIn = vi.fn();
    const openTabIn = vi.fn();
    const notify = vi.fn();

    const cwd = 'D:/work/proj';
    const previewAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/a.ts');
    const tabs: SidebarTabRecordLike[] = [
      { id: 't-files', kind: 'files', contentId: 'files', title: 'Files', paneId: 'p1' },
      { id: 't-preview', kind: 'text', contentId: previewAddr, title: 'a.ts', paneId: 'p2' },
      {
        id: 't-ext',
        kind: DIR_BROWSER_KIND,
        contentId: 'ext',
        title: 'other',
        paneId: 'p1',
        params: { dir: 'C:/other-dir' },
      },
    ];
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => tabs,
      openResourceIn,
      openTabIn,
    };
    const bridge = {
      getSessionCwd: () => cwd,
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => ({ register: () => () => {}, notify }),
      t: translate,
    };

    // 1. 预览页输入文件路径 -> 打开新 Tab，不替换当前预览 Tab（I-014）
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: true,
              absolutePath: 'C:/Windows/win.ini',
              kind: 'file',
              insideWorkspace: false,
              workspaceRoot: cwd,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const res1 = await submitPathBarNavigation(
      bridge,
      's1',
      'preview',
      'D:/work/proj/src/a.ts',
      '/c/Windows/win.ini',
    );
    expect(res1.ok).toBe(true);
    expect(openResourceIn).toHaveBeenCalledWith(
      's1',
      buildSessionFileAddress('s1', cwd, 'C:/Windows/win.ini'),
      { paneId: 'p2' },
    );

    // 2. 文件页输入工作区外目录 -> 打开新的 DIR_BROWSER_KIND Tab，不替换 files Tab
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: true,
              absolutePath: 'C:/other-dir',
              kind: 'directory',
              insideWorkspace: false,
              workspaceRoot: cwd,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const res2 = await submitPathBarNavigation(bridge, 's1', 'files', cwd, '/c/other-dir');
    expect(res2.ok).toBe(true);
    expect(openTabIn).toHaveBeenCalledWith('s1', DIR_BROWSER_KIND, {
      params: { dir: 'C:/other-dir' },
      paneId: 'p1',
    });

    // 3. 外部目录浏览页输入原工作区根目录 -> 切回原生 files Tab（不覆盖其他 Tab）
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: true,
              absolutePath: cwd,
              kind: 'directory',
              insideWorkspace: true,
              workspaceRoot: cwd,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const res3 = await submitPathBarNavigation(bridge, 's1', 'files', 'C:/other-dir', cwd);
    expect(res3.ok).toBe(true);
    expect(openTabIn).toHaveBeenLastCalledWith('s1', 'files', {
      paneId: 'p1',
    });

    // 4. 路径不存在 -> 返回失败并弹出错误提示
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: false, error: 'not-found', message: 'ENOENT' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const res4 = await submitPathBarNavigation(bridge, 's1', 'files', cwd, 'missing.txt');
    expect(res4.ok).toBe(false);
    expect(notify).toHaveBeenCalledWith(zh['sidebarFileTools.ops.error.notFound'], false);
  });
});

describe('US1: 会话当前目录投影优先与路径栏新开 Tab', () => {
  it('按绑定投影、列表投影与初始 cwd 顺序解析会话当前目录', () => {
    expect(
      selectSessionDirectory(
        {
          projectionsBySession: {
            s1: { values: { workingDirectory: 'D:/repo/worktrees/feature' } },
          },
          byId: { s1: { cwd: 'D:/repo', projectionValues: { workingDirectory: 'D:/repo/row' } } },
        },
        's1',
      ),
    ).toBe('D:/repo/worktrees/feature');
    expect(
      selectSessionDirectory(
        {
          projectionsBySession: { s1: { values: { workingDirectory: '   ' } } },
          byId: { s1: { cwd: 'D:/repo', projectionValues: { workingDirectory: 'D:/repo/row' } } },
        },
        's1',
      ),
    ).toBe('D:/repo/row');
    expect(selectSessionDirectory({ byId: { s1: { cwd: 'D:/repo' } } }, 's1')).toBe('D:/repo');
    expect(selectSessionDirectory({ byId: { s1: { cwd: 'D:/repo' } } }, '')).toBeUndefined();

    const binding = {
      session: {
        projections: {
          faceOf: (name: string) => ({
            getSnapshot: () => (name === 'workingDirectory' ? 'D:/live' : undefined),
          }),
        },
      },
    };
    const sessions = {
      binding: () => binding,
      list: { getSnapshot: () => ({ byId: { s1: { cwd: 'D:/repo' } } }) },
    };
    expect(readSessionDirectory(sessions, 's1')).toBe('D:/live');
    expect(readSessionDirectory({ list: sessions.list }, 's1')).toBe('D:/repo');
    expect(
      readHostSessionDirectory(
        { get: (name) => (name === 'sessions' ? sessions : undefined) },
        's1',
      ),
    ).toBe('D:/live');
    expect(readHostSessionDirectory({ get: () => undefined }, 's1')).toBeUndefined();
  });

  it('会话初始目录为仓库根且当前目录为工作树目录时，路径栏提交仓库根打开新目录浏览 Tab', async () => {
    const openTabIn = vi.fn();
    const cwd = 'D:/work/repo/worktrees/064';
    const tabs: SidebarTabRecordLike[] = [
      { id: 't-files', kind: 'files', contentId: 'files', title: 'Files', paneId: 'p1' },
    ];
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => tabs,
      openTabIn,
    };
    const bridge = {
      getSessionCwd: () => cwd,
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
      t: translate,
    };
    const stubResolve = (absolutePath: string, insideWorkspace: boolean) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                ok: true,
                absolutePath,
                kind: 'directory',
                insideWorkspace,
                workspaceRoot: 'D:/work/repo',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
        ),
      );
    };

    stubResolve('D:/work/repo', false);
    const res = await submitPathBarNavigation(bridge, 's1', 'files', cwd, 'D:/work/repo');
    expect(res.ok).toBe(true);
    expect(openTabIn).toHaveBeenLastCalledWith('s1', DIR_BROWSER_KIND, {
      params: { dir: 'D:/work/repo' },
      paneId: 'p1',
    });

    stubResolve(cwd, true);
    const res2 = await submitPathBarNavigation(bridge, 's1', 'files', 'D:/work/repo', cwd);
    expect(res2.ok).toBe(true);
    expect(openTabIn).toHaveBeenLastCalledWith('s1', 'files', { paneId: 'p1' });
  });
});

describe('US4: 删除菜单危险标记、永久删除提示与确认执行', () => {
  it('根目录隐藏删除项，非根目录与文件行提供 danger 删除项且区分文件/目录/软链接提示文案', () => {
    const contributions: Array<{
      id: string;
      target: 'file' | 'directory';
      resolve: (
        target: { sessionId: string; path: string },
        signal: AbortSignal,
      ) => readonly ContextMenuActionLike[];
    }> = [];
    const contextMenus: ContextMenusLike = {
      register(c) {
        contributions.push(c);
        return () => {};
      },
      notify: vi.fn(),
    };
    const dispose = installFileOpsContextMenu(contextMenus, undefined, {
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => undefined,
      getContextMenus: () => contextMenus,
      t: translate,
    });
    const ac = new AbortController();
    const dirContrib = contributions.find((c) => c.target === 'directory');
    const fileContrib = contributions.find((c) => c.target === 'file');

    expect(
      dirContrib
        ?.resolve({ sessionId: 's1', path: 'D:/work/proj' }, ac.signal)
        .some((a) => a.id === 'delete'),
    ).toBe(false);
    const dirDel = dirContrib
      ?.resolve({ sessionId: 's1', path: 'D:/work/proj/sub' }, ac.signal)
      .find((a) => a.id === 'delete');
    expect(dirDel?.danger).toBe(true);
    const fileDel = fileContrib
      ?.resolve({ sessionId: 's1', path: 'D:/work/proj/a.ts' }, ac.signal)
      .find((a) => a.id === 'delete');
    expect(fileDel?.danger).toBe(true);

    expect(formatDeleteWarning('D:/work/proj/a.ts', 'file', translate)).toContain('永久删除文件');
    expect(formatDeleteWarning('D:/work/proj/sub', 'directory', translate)).toContain(
      '永久删除文件夹',
    );
    expect(formatDeleteWarning('D:/work/proj/link', 'symlink', translate)).toContain('软链接');

    dispose();
  });

  it('确认删除后调用 /ops/delete 并关闭受影响的已打开 Tab', async () => {
    const cwd = 'D:/work/proj';
    const addr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp/a.ts');
    const closeIn = vi.fn();
    const notify = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ ok: true, deletedPath: 'D:/work/proj/tmp/a.ts', kind: 'file' }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const res = await executeConfirmedDelete(
      {
        getSessionCwd: () => cwd,
        getSidebarRight: () => ({
          mounted: { getSnapshot: () => 's1' },
          tabsIn: () => [{ id: 't1', kind: 'text', contentId: addr, title: 'a.ts' }],
          closeIn,
        }),
        getContextMenus: () => ({ register: () => () => {}, notify }),
        t: translate,
      },
      's1',
      'D:/work/proj/tmp/a.ts',
    );
    expect(res.ok).toBe(true);
    expect(closeIn).toHaveBeenCalledWith('s1', 't1');
    expect(notify).toHaveBeenCalledWith('已删除 a.ts', true);
  });
});

describe('US5: 应用内复制与系统剪贴板仲裁及粘贴联动', () => {
  it('decidePasteSource 根据 osSnapshot 自动裁决应用内复制、系统剪贴板与上传降级', () => {
    const inApp = {
      mode: 'copy' as const,
      sessionId: 's1',
      paths: ['D:/work/proj/a.ts'],
      osSnapshot: ['C:/Users/old.png'],
      updatedAt: 1,
    };

    // 系统剪贴板未变化 -> 使用应用内剪贴板
    expect(decidePasteSource(inApp, ['C:/Users/old.png'])).toEqual({
      kind: 'in-app',
      mode: 'copy',
      paths: ['D:/work/proj/a.ts'],
    });

    // 系统剪贴板发生变化 -> 用户在外部复制了新文件 -> 优先系统剪贴板
    expect(decidePasteSource(inApp, ['C:/Users/new-folder'])).toEqual({
      kind: 'os-clipboard',
    });

    // 无应用内剪贴板时：优先系统剪贴板，否则浏览器上传降级，否则为空
    expect(decidePasteSource(undefined, ['C:/Users/doc.pdf'])).toEqual({ kind: 'os-clipboard' });
    expect(
      decidePasteSource(undefined, [], [{ relativePath: 'x.txt', contentBase64: 'QQ==' }]),
    ).toEqual({
      kind: 'upload',
      files: [{ relativePath: 'x.txt', contentBase64: 'QQ==' }],
    });
    expect(decidePasteSource(undefined, [], [])).toEqual({ kind: 'empty' });
  });

  it('应用内复制粘贴成功后保留剪贴板状态以便多次粘贴，且菜单不注册剪切项', async () => {
    const cwd = 'D:/work/proj';
    setFileClipboard('s1', ['D:/work/proj/src/a.ts'], async () => ({ paths: [] }));
    expect(getFileClipboard()?.mode).toBe('copy');

    const notify = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'copy',
            items: [
              {
                sourcePath: 'D:/work/proj/src/a.ts',
                destPath: 'D:/work/proj/pkg/a.ts',
                kind: 'file',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    const ok = await executePasteIntoDirectory(
      {
        getSessionCwd: () => cwd,
        getSidebarRight: () => ({
          mounted: { getSnapshot: () => 's1' },
          tabsIn: () => [],
        }),
        getContextMenus: () => ({ register: () => () => {}, notify }),
        t: translate,
      },
      's1',
      'D:/work/proj/pkg',
    );

    expect(ok).toBe(true);
    expect(getFileClipboard()?.paths).toEqual(['D:/work/proj/src/a.ts']);

    // 右键菜单不含剪切项（I-012）
    const contributions: Array<{
      id: string;
      target: 'file' | 'directory';
      resolve: (
        target: { sessionId: string; path: string },
        signal: AbortSignal,
      ) => readonly ContextMenuActionLike[];
    }> = [];
    const contextMenus: ContextMenusLike = {
      register(c) {
        contributions.push(c);
        return () => {};
      },
      notify: vi.fn(),
    };
    const dispose = installFileOpsContextMenu(contextMenus, undefined, {
      getSessionCwd: () => cwd,
      getSidebarRight: () => undefined,
      getContextMenus: () => contextMenus,
      t: translate,
    });
    const ac = new AbortController();
    const fileActions = contributions
      .find((c) => c.target === 'file')
      ?.resolve({ sessionId: 's1', path: 'D:/work/proj/src/a.ts' }, ac.signal);
    const dirActions = contributions
      .find((c) => c.target === 'directory')
      ?.resolve({ sessionId: 's1', path: 'D:/work/proj/src' }, ac.signal);
    expect(fileActions?.some((a) => a.id === 'cut')).toBe(false);
    expect(dirActions?.some((a) => a.id === 'cut')).toBe(false);
    expect(fileActions?.some((a) => a.id === 'copy')).toBe(true);
    dispose();
  });
});

describe('Phase 10–11 回归：实机验收修复（I-003..I-013）', () => {
  it('路径栏样式严格排除文件树行 [data-files-entry]，并保持未聚焦透明悬停、聚焦主色边框与全宽紧凑输入框', () => {
    expect(PATH_BAR_CSS).toContain('[data-files-path]:not([data-files-entry])');
    expect(PATH_BAR_CSS).toContain('[data-files-path]:not([data-files-entry]):hover');
    expect(PATH_BAR_CSS).not.toMatch(/\[data-files-path\](?!:not\(\[data-files-entry\]\))/);
    expect(PATH_BAR_CSS).toContain('padding: 4px 8px;');
    expect(PATH_BAR_CSS).toContain(
      '[data-dsh-sft-path-edit] + [data-files-path]:not([data-files-entry])',
    );
    expect(PATH_BAR_CSS).toContain('[data-dsh-sft-path-edit] + [data-textpreview-path]');
    expect(PATH_BAR_CSS).toContain('[data-dsh-sft-path-edit] > span');
    expect(PATH_BAR_CSS).toContain('background: transparent;');
    expect(PATH_BAR_CSS).toContain('border: 1px solid transparent;');
    expect(PATH_BAR_CSS).toContain('[data-dsh-sft-path-edit] > span:hover');
    expect(PATH_BAR_CSS).toContain('[data-dsh-sft-path-edit] > span:focus-within');
    expect(PATH_BAR_CSS).toContain('width: 100%;');
    expect(PATH_BAR_CSS).toContain('font-size: 12px;');
  });

  it('行内新建与重命名样式对齐宿主标准令牌且外层 Input 容器撑满行宽', () => {
    expect(INLINE_INPUT_CSS).toContain('[data-dsh-sft-inline-host] .dsh-sft-inline-field > span');
    expect(INLINE_INPUT_CSS).toContain('width: 100%;');
    expect(INLINE_INPUT_CSS).toContain('--dsw-alias-state-business-primary');
  });

  it('目录浏览展开缓存键忽略路径分隔符差异并支持清空（I-011）', () => {
    clearDirBrowserStateCache();
    expect(dirBrowserCacheKey('s1', 'C:\\Demo\\Ext')).toBe(dirBrowserCacheKey('s1', 'c:/Demo/Ext'));
    expect(getCachedExpandedDirs('s1', 'C:/Demo/Ext')).toEqual([]);
  });

  it('未打开或未点击文件夹时，可见文件栏焦点直接 Ctrl+V 粘贴到工作区根路径（I-002）', async () => {
    const { installFileShortcuts } = await import(
      '../src/client/sidebar-file-tools/file-shortcuts.ts'
    );
    const { setFileClipboard } = await import('../src/client/sidebar-file-tools/file-clipboard.ts');

    const listeners = new Map<string, Array<(e: unknown) => void>>();
    const makeEl = (attrs: Record<string, string>, children: unknown[] = []) => {
      const el = {
        tagName: 'DIV',
        attributes: attrs,
        getAttribute: (k: string) => attrs[k] ?? null,
        closest: (sel: string): unknown => {
          if (sel.includes('[data-sidebar-right-panel]') && 'data-sidebar-right-panel' in attrs) {
            return el;
          }
          if (sel.includes('[data-files-page]') && 'data-files-page' in attrs) return el;
          return null;
        },
        querySelector: (sel: string) =>
          sel === '[data-files-body]' ? (children[0] ?? null) : null,
        querySelectorAll: (sel: string) => (sel.includes('[data-files-body]') ? children : []),
        getClientRects: () => [{ width: 100, height: 100 }],
      };
      return el;
    };

    const filesBody = makeEl({ 'data-files-body': 'true' });
    const tabBtn = {
      tagName: 'BUTTON',
      isContentEditable: false,
      getAttribute: () => null,
      closest: (sel: string) => (sel === '[data-sidebar-right-panel]' ? sidebarPanel : null),
    };
    const sidebarPanel = makeEl({ 'data-sidebar-right-panel': 'true' }, [filesBody]);

    class FakeElement {}
    Object.setPrototypeOf(tabBtn, FakeElement.prototype);
    Object.setPrototypeOf(filesBody, FakeElement.prototype);
    Object.setPrototypeOf(sidebarPanel, FakeElement.prototype);

    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('document', {
      activeElement: tabBtn,
      body: {},
      documentElement: {},
      contains: () => true,
      getElementById: () => null,
      querySelectorAll: (sel: string) => (sel.includes('[data-files-body]') ? [filesBody] : []),
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      removeEventListener: () => undefined,
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/ops/clipboard')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, paths: [] }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          items: [{ path: '/repo/a.txt', kind: 'file', renamed: false }],
          body: init?.body,
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    setFileClipboard('s1', ['/tmp/a.txt'], async () => ({ paths: [] }));
    const dispose = installFileShortcuts({
      getSessionCwd: () => '/repo',
      getSidebarRight: () => ({ mounted: { getSnapshot: () => 's1' } }),
      getContextMenus: () => ({ register: () => () => undefined, notify: vi.fn() }),
      t: translate,
    });

    try {
      let prevented = false;
      for (const fn of listeners.get('paste') ?? []) {
        fn({
          target: tabBtn,
          clipboardData: null,
          preventDefault: () => {
            prevented = true;
          },
          stopPropagation: () => undefined,
        });
      }
      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining('/ops/paste'),
          expect.objectContaining({ method: 'POST' }),
        );
      });
      expect(prevented).toBe(true);
      const pasteCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/ops/paste'));
      expect(JSON.parse(String(pasteCall?.[1]?.body))).toMatchObject({ targetDir: '/repo' });
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  });
});

/** 伪 DOM 元素基类，供 `instanceof Element` 与 `instanceof HTMLElement` 判定。 */
class FakeDomElement {}

/** 伪 DOM 元素节点，支持测试所需的 `closest` 选择器子集。 */
interface FakeDomNode {
  readonly tagName: string;
  readonly attrs: Record<string, string>;
  readonly parentElement: FakeDomNode | null;
  isContentEditable: boolean;
  getAttribute(name: string): string | null;
  closest(selector: string): FakeDomNode | null;
}

/** 判断单个简单选择器是否匹配节点。 */
function matchesSimpleSelector(el: FakeDomNode, selector: string): boolean {
  const withoutNot = selector.replace(/:not\(([^)]+)\)/g, (_, inner: string) =>
    matchesSimpleSelector(el, inner.trim()) ? ' [never]' : '',
  );
  if (withoutNot.includes('[never]')) return false;
  const tagMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(withoutNot);
  if (tagMatch !== null && el.tagName.toLowerCase() !== tagMatch[1]?.toLowerCase()) return false;
  if (/\.cm-editor(?![\w-])/.test(withoutNot)) return false;
  for (const match of withoutNot.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
    const name = match[1] ?? '';
    const expected = match[2];
    const actual = el.getAttribute(name);
    if (actual === null) return false;
    if (expected !== undefined && actual !== expected) return false;
  }
  return true;
}

/** 构造伪 DOM 节点并绑定父节点。 */
function makeDomNode(
  tag: string,
  attrs: Record<string, string> = {},
  parentElement: FakeDomNode | null = null,
): FakeDomNode {
  const node: FakeDomNode = {
    tagName: tag.toUpperCase(),
    attrs,
    parentElement,
    isContentEditable: false,
    getAttribute: (name: string) => attrs[name] ?? null,
    closest(selector: string) {
      for (
        let current: FakeDomNode | null = node;
        current !== null;
        current = current.parentElement
      ) {
        const parts = selector.split(',').map((part) => part.trim());
        if (parts.some((part) => matchesSimpleSelector(current as FakeDomNode, part)))
          return current;
      }
      return null;
    },
  };
  Object.setPrototypeOf(node, FakeDomElement.prototype);
  return node;
}

/** 伪文档对象，记录事件监听并在测试中手动派发。 */
function makeFakeDocument(activeElement: FakeDomNode | null = null) {
  const listeners = new Map<string, Array<{ fn: (event: unknown) => void; capture: boolean }>>();
  return {
    activeElement,
    body: {},
    documentElement: {},
    contains: () => true,
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener(type: string, fn: (event: unknown) => void, capture = false) {
      const list = listeners.get(type) ?? [];
      list.push({ fn, capture });
      listeners.set(type, list);
    },
    removeEventListener(type: string, fn: (event: unknown) => void, capture = false) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((item) => item.fn !== fn || item.capture !== capture),
      );
    },
    dispatch(type: string, event: unknown) {
      for (const item of [...(listeners.get(type) ?? [])]) item.fn(event);
    },
    listenerCount(type: string) {
      return listeners.get(type)?.length ?? 0;
    },
  };
}

/** 安装伪 DOM 全局并返回文档实例。 */
function stubDom(activeElement: FakeDomNode | null = null) {
  const doc = makeFakeDocument(activeElement);
  vi.stubGlobal('Element', FakeDomElement);
  vi.stubGlobal('HTMLElement', FakeDomElement);
  vi.stubGlobal('document', doc);
  return doc;
}

/** 构造右击菜单测试用的目录行点击目标（span > button > li > holder）。 */
function makeFolderRowTarget(options: {
  readonly kind?: 'file' | 'directory';
  readonly path: string;
  readonly sessionId?: string;
  readonly inlineHost?: boolean;
}): { readonly target: FakeDomNode; readonly row: FakeDomNode } {
  const holder = makeDomNode(
    'DIV',
    options.sessionId === undefined ? {} : { 'data-sidebar-right-session': options.sessionId },
  );
  const inlineHost =
    options.inlineHost === true
      ? makeDomNode('DIV', { 'data-dsh-sft-inline-host': '' }, holder)
      : holder;
  const row = makeDomNode(
    'LI',
    {
      'data-files-entry': options.kind ?? 'directory',
      'data-files-path': options.path,
    },
    inlineHost,
  );
  const button = makeDomNode('BUTTON', {}, row);
  const target = makeDomNode('SPAN', {}, button);
  return { target, row };
}

/** 构造菜单来源跟踪测试用的事件目标。 */
function makeFolderRowMenuTarget(path: string): FakeDomNode {
  const row = makeDomNode('LI', {
    'data-files-entry': 'directory',
    'data-files-path': path,
  });
  return makeDomNode('SPAN', {}, row);
}

describe('US1/US2: 文件夹在新 Tab 打开共享逻辑与来源跟踪', () => {
  it('已有目录浏览 Tab 时通过 tabDomain 导航参数识别并聚焦，不发校验请求', async () => {
    const focus = vi.fn();
    const openTabIn = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabDomain: {
        occurrence: () => ({
          navigation: {
            getSnapshot: () => ({ params: { dir: 'D:/work/proj/src' } }),
          },
        }),
      },
      tabsIn: () => [{ id: 't-src', kind: DIR_BROWSER_KIND, contentId: 'ext-1', title: 'src' }],
      focus,
      openTabIn,
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await openFolderInNewTab(
      {
        getSessionCwd: () => 'D:/work/proj',
        getSidebarRight: () => sidebarRight,
        getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
        t: translate,
      },
      's1',
      'D:/work/proj/src',
    );

    expect(result.ok).toBe(true);
    expect(focus).toHaveBeenCalledWith('t-src');
    expect(openTabIn).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      findExistingDirBrowserTab(
        {
          mounted: { getSnapshot: () => 's1' },
          tabsIn: () => [
            {
              id: 't-params',
              kind: DIR_BROWSER_KIND,
              contentId: 'ext-2',
              title: 'src',
              params: { dir: 'D:/work/proj/src' },
            },
          ],
        },
        's1',
        'D:/work/proj/src',
      )?.id,
    ).toBe('t-params');
  });

  it('未命中已有 Tab 时校验目标目录并打开新的目录浏览 Tab', async () => {
    const focus = vi.fn();
    const openTabIn = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [],
      focus,
      openTabIn,
    };
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          absolutePath: 'D:/work/proj/new-dir',
          kind: 'directory',
          insideWorkspace: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await openFolderInNewTab(
      {
        getSessionCwd: () => 'D:/work/proj',
        getSidebarRight: () => sidebarRight,
        getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
        t: translate,
      },
      's1',
      'D:/work/proj/new-dir',
    );

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/ops/resolve'),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(openTabIn).toHaveBeenCalledWith('s1', DIR_BROWSER_KIND, {
      params: { dir: 'D:/work/proj/new-dir' },
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it('目标无效、不是目录或为工作区根目录时提示错误且不打开新 Tab', async () => {
    const notify = vi.fn();
    const openTabIn = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [],
      openTabIn,
    };
    const bridge = {
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => ({ register: () => () => {}, notify }),
      t: translate,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: 'not-found', message: 'ENOENT' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            absolutePath: 'D:/work/proj/src/a.txt',
            kind: 'file',
            insideWorkspace: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const missing = await openFolderInNewTab(bridge, 's1', 'D:/work/proj/missing');
    expect(missing.ok).toBe(false);
    expect(notify).toHaveBeenCalledWith(zh['sidebarFileTools.ops.error.notFound'], false);

    const file = await openFolderInNewTab(bridge, 's1', 'D:/work/proj/src/a.txt');
    expect(file.ok).toBe(false);
    expect(notify).toHaveBeenCalledWith(zh['sidebarFileTools.ops.error.unsupportedKind'], false);

    const root = await openFolderInNewTab(bridge, 's1', 'D:/work/proj');
    expect(root.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(openTabIn).not.toHaveBeenCalled();
  });

  it('菜单来源跟踪只识别目录行，清理时移除监听并清空状态', () => {
    const doc = stubDom();
    const dispose = installDirectoryRowMenuSourceTracking(doc as unknown as Document);
    try {
      doc.dispatch('contextmenu', { target: makeFolderRowMenuTarget('D:/work/proj/src') });
      expect(isDirectoryRowContextMenuSource('D:/work/proj/src')).toBe(true);
      expect(isDirectoryRowContextMenuSource('D:/work/proj/docs')).toBe(false);

      doc.dispatch('contextmenu', {
        target: makeDomNode('DIV', { 'data-files-path': 'D:/work/proj/src' }),
      });
      expect(isDirectoryRowContextMenuSource('D:/work/proj/src')).toBe(false);

      const row = makeDomNode('LI', {
        'data-files-entry': 'directory',
        'data-files-path': 'D:/work/proj/docs',
      });
      const button = makeDomNode('BUTTON', {}, row);
      const active = makeDomNode('SPAN', {}, button);
      const keyDoc = makeFakeDocument(active);
      const keyDispose = installDirectoryRowMenuSourceTracking(keyDoc as unknown as Document);
      keyDoc.dispatch('keydown', { key: 'F10', shiftKey: true });
      expect(isDirectoryRowContextMenuSource('D:/work/proj/docs')).toBe(true);
      keyDispose();
      expect(isDirectoryRowContextMenuSource('D:/work/proj/docs')).toBe(false);
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
    expect(doc.listenerCount('contextmenu')).toBe(0);
    expect(doc.listenerCount('keydown')).toBe(0);
  });
});

describe('US1: 右键菜单「在新tab打开」与清理', () => {
  it('目录行显示菜单项并触发打开，文件行、根目录与路径标签不显示', async () => {
    const doc = stubDom();
    const openTabIn = vi.fn();
    const notify = vi.fn();
    const contributions: Array<{
      id: string;
      target: 'file' | 'directory';
      resolve: (
        target: { sessionId: string; path: string },
        signal: AbortSignal,
      ) => readonly ContextMenuActionLike[];
    }> = [];
    const contextMenus: ContextMenusLike = {
      register(c) {
        contributions.push(c);
        return () => {};
      },
      notify,
    };
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [],
      openTabIn,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { input: string };
        return new Response(
          JSON.stringify({
            ok: true,
            absolutePath: body.input,
            kind: 'directory',
            insideWorkspace: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    const dispose = installFileOpsContextMenu(contextMenus, undefined, {
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => contextMenus,
      t: translate,
    });
    const ac = new AbortController();
    const dirContrib = contributions.find((c) => c.target === 'directory');
    const fileContrib = contributions.find((c) => c.target === 'file');
    try {
      doc.dispatch('contextmenu', {
        target: makeFolderRowMenuTarget('D:/work/proj/src'),
      });
      const rowActions =
        dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src' }, ac.signal) ?? [];
      const openAction = rowActions.find((a) => a.id === 'open-in-new-tab');
      expect(openAction?.label).toBe(zh['sidebarFileTools.ops.menu.openInNewTab']);
      expect(openAction).toBeDefined();

      const fileActions =
        fileContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src/a.ts' }, ac.signal) ?? [];
      expect(fileActions.some((a) => a.id === 'open-in-new-tab')).toBe(false);

      const rootRowActions =
        dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj' }, ac.signal) ?? [];
      doc.dispatch('contextmenu', {
        target: makeFolderRowMenuTarget('D:/work/proj'),
      });
      const rootRowSourceActions =
        dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj' }, ac.signal) ?? [];
      expect(rootRowActions.some((a) => a.id === 'open-in-new-tab')).toBe(false);
      expect(rootRowSourceActions.some((a) => a.id === 'open-in-new-tab')).toBe(false);

      doc.dispatch('contextmenu', {
        target: makeDomNode('DIV', { 'data-files-path': 'D:/work/proj/src' }),
      });
      const headerActions =
        dirContrib?.resolve({ sessionId: 's1', path: 'D:/work/proj/src' }, ac.signal) ?? [];
      expect(headerActions.some((a) => a.id === 'open-in-new-tab')).toBe(false);

      doc.dispatch('contextmenu', {
        target: makeFolderRowMenuTarget('D:/work/proj/src'),
      });
      const action =
        dirContrib
          ?.resolve({ sessionId: 's1', path: 'D:/work/proj/src' }, ac.signal)
          .find((a) => a.id === 'open-in-new-tab') ?? openAction;
      await action?.run?.();
      expect(openTabIn).toHaveBeenCalledWith('s1', DIR_BROWSER_KIND, {
        params: { dir: 'D:/work/proj/src' },
      });
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
    expect(doc.listenerCount('contextmenu')).toBe(0);
    expect(doc.listenerCount('keydown')).toBe(0);
    expect(isDirectoryRowContextMenuSource('D:/work/proj/src')).toBe(false);
  });
});

describe('US2/US3: Ctrl/Cmd+左键打开文件夹与任意文件树视图', () => {
  it('Ctrl 或 Cmd 点击目录行主按钮打开或聚焦目录 Tab 并阻止展开切换，普通点击与文件行保持宿主默认', async () => {
    const doc = stubDom();
    const openTabIn = vi.fn();
    const notify = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [],
      openTabIn,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { input: string };
        return new Response(
          JSON.stringify({
            ok: true,
            absolutePath: body.input,
            kind: 'directory',
            insideWorkspace: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    const dispose = installFileShortcuts({
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => ({ register: () => () => {}, notify }),
      t: translate,
    });
    try {
      let prevented = false;
      let stopped = false;
      const ctrlTarget = makeFolderRowTarget({
        path: 'D:/work/proj/docs',
        sessionId: 's1',
      });
      doc.dispatch('click', {
        target: ctrlTarget.target,
        ctrlKey: true,
        metaKey: false,
        button: 0,
        preventDefault: () => {
          prevented = true;
        },
        stopPropagation: () => {
          stopped = true;
        },
      });
      await vi.waitFor(() => {
        expect(openTabIn).toHaveBeenCalledWith('s1', DIR_BROWSER_KIND, {
          params: { dir: 'D:/work/proj/docs' },
        });
      });
      expect(prevented).toBe(true);
      expect(stopped).toBe(true);

      const cmdTarget = makeFolderRowTarget({
        path: 'D:/work/proj/src',
        sessionId: 's1',
      });
      doc.dispatch('click', {
        target: cmdTarget.target,
        ctrlKey: false,
        metaKey: true,
        button: 0,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      });
      await vi.waitFor(() => {
        expect(openTabIn).toHaveBeenCalledWith('s1', DIR_BROWSER_KIND, {
          params: { dir: 'D:/work/proj/src' },
        });
      });

      const plainPrevented = vi.fn();
      doc.dispatch('click', {
        target: makeFolderRowTarget({ path: 'D:/work/proj/docs', sessionId: 's1' }).target,
        ctrlKey: false,
        metaKey: false,
        button: 0,
        preventDefault: plainPrevented,
        stopPropagation: vi.fn(),
      });
      const filePrevented = vi.fn();
      doc.dispatch('click', {
        target: makeFolderRowTarget({
          kind: 'file',
          path: 'D:/work/proj/src/a.ts',
          sessionId: 's1',
        }).target,
        ctrlKey: true,
        metaKey: false,
        button: 0,
        preventDefault: filePrevented,
        stopPropagation: vi.fn(),
      });
      const inlinePrevented = vi.fn();
      doc.dispatch('click', {
        target: makeFolderRowTarget({
          path: 'D:/work/proj/inline',
          sessionId: 's1',
          inlineHost: true,
        }).target,
        ctrlKey: true,
        metaKey: false,
        button: 0,
        preventDefault: inlinePrevented,
        stopPropagation: vi.fn(),
      });
      expect(plainPrevented).not.toHaveBeenCalled();
      expect(filePrevented).not.toHaveBeenCalled();
      expect(inlinePrevented).not.toHaveBeenCalled();
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
    expect(doc.listenerCount('click')).toBe(0);
  });

  it('已存在同名目录浏览 Tab 时点击聚焦已有 Tab 不新建', async () => {
    const doc = stubDom();
    const focus = vi.fn();
    const openTabIn = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabDomain: {
        occurrence: () => ({
          navigation: { getSnapshot: () => ({ params: { dir: 'D:/work/proj/docs' } }) },
        }),
      },
      tabsIn: () => [
        { id: 't-docs', kind: DIR_BROWSER_KIND, contentId: 'ext-docs', title: 'docs' },
      ],
      focus,
      openTabIn,
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const dispose = installFileShortcuts({
      getSessionCwd: () => 'D:/work/proj',
      getSidebarRight: () => sidebarRight,
      getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
      t: translate,
    });
    try {
      doc.dispatch('click', {
        target: makeFolderRowTarget({ path: 'D:/work/proj/docs', sessionId: 's1' }).target,
        ctrlKey: true,
        metaKey: false,
        button: 0,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      });
      await vi.waitFor(() => {
        expect(focus).toHaveBeenCalledWith('t-docs');
      });
      expect(openTabIn).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  });
});

describe('066: 自定义文件 Tab UI 对齐官方文件 Tab', () => {
  it('DIR_BROWSER_CSS 对齐官方 FilesBody 与 FileNavigator 的排版、按钮与文件树滚动区样式', () => {
    expect(DIR_BROWSER_CSS).toContain('font-size: var(--dsh-content-font-size-secondary, 13px);');
    expect(DIR_BROWSER_CSS).toContain('line-height: 1.5;');
    expect(DIR_BROWSER_CSS).toContain('height: 38px;');
    expect(DIR_BROWSER_CSS).toContain('padding: 0 6px 0 16px;');
    expect(DIR_BROWSER_CSS).toContain('width: 28px;');
    expect(DIR_BROWSER_CSS).toContain('height: 28px;');
    expect(DIR_BROWSER_CSS).toContain('padding: 6px;');
    expect(DIR_BROWSER_CSS).toContain('width: 15px;');
    expect(DIR_BROWSER_CSS).toContain('height: 15px;');
    expect(DIR_BROWSER_CSS).toContain('@media (hover: hover)');
    expect(DIR_BROWSER_CSS).toContain('.dsh-sft-dir-content');
    expect(DIR_BROWSER_CSS).toContain('.dsh-sft-dir-navigator');
    expect(DIR_BROWSER_CSS).toContain('background: var(--dsw-alias-bg-base');
    expect(DIR_BROWSER_CSS).toContain('margin-right: 2px;');
    expect(DIR_BROWSER_CSS).toContain('padding: 8px 0 8px 8px;');
    expect(DIR_BROWSER_CSS).toContain('scrollbar-gutter: stable;');
    expect(DIR_BROWSER_CSS).toContain('.dsh-sft-dir-body::-webkit-scrollbar-track');
  });

  it('DirBrowserTabTitle 与 DirBrowserTabBody 渲染官方折叠图标与文件树外层结构且不增设搜索栏', () => {
    const { DirBrowserTabTitle, DirBrowserTabBody } = createDirBrowserTabComponents(
      { mounted: { getSnapshot: () => 's1' } },
      translate,
    );
    const useTabInfo = () => ({
      tab: {
        id: 'tab-ext',
        kind: DIR_BROWSER_KIND,
        contentId: 'ext-src',
        title: 'src',
        params: { dir: 'D:/work/proj/src' },
      },
      panel: { id: 'pane-1', isFloating: false },
      navigation: { params: { dir: 'D:/work/proj/src' } },
    });

    const titleHtml = renderToStaticMarkup(
      createElement(DirBrowserTabTitle, { sessionId: 's1', useTabInfo }),
    );
    expect(titleHtml).toContain('data-dsh-primitive="file-type-icon"');
    expect(titleHtml).toContain('data-kind="folder"');
    expect(titleHtml).toContain('data-size="16"');
    expect(titleHtml).toContain('src');
    expect(titleHtml).not.toContain('inline-flex');

    let capturedTreeInput: Record<string, unknown> | undefined;
    const bodyHtml = renderToStaticMarkup(
      createElement(DirBrowserTabBody, {
        sessionId: 's1',
        useTabInfo,
        useSessions: (selector) => selector({ byId: { s1: { cwd: 'D:/work/proj' } } } as never),
        renderFactorySlot: (name, input) => {
          if (name === 'sidebar.files.tree') capturedTreeInput = input;
          return createElement('ul', { 'data-mock-tree': name });
        },
      }),
    );

    expect(bodyHtml).toContain('data-files-page=""');
    expect(bodyHtml).toContain('data-dsh-sft-dir-page="true"');
    expect(bodyHtml).toContain('data-dsh-sft-dir-home="true"');
    expect(bodyHtml).toContain('data-dsh-sft-dir-reload="true"');
    expect(bodyHtml).toContain('data-files-content=""');
    expect(bodyHtml).toContain('class="dsh-sft-dir-navigator"');
    expect(bodyHtml).toContain('data-files-state="tree"');
    expect(bodyHtml).toContain('data-files-root="D:/work/proj/src"');
    expect(bodyHtml).toContain('data-files-body=""');
    expect(bodyHtml).not.toContain('data-files-search');
    expect(bodyHtml).not.toContain('data-files-show-hidden');
    expect(capturedTreeInput?.directories).toEqual({
      'D:/work/proj/src': { loading: true },
    });
  });
});
