/**
 * 右侧文件栏增强前端文件操作单测：覆盖右键菜单根目录过滤、草稿前缀迁移、
 * Tab 原地替换与关闭保护、多级新建、路径栏编辑、剪贴板仲裁与快捷键门禁。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zh } from '../src/client/locales.ts';
import {
  type ContextMenuActionLike,
  type ContextMenusLike,
  installFileOpsContextMenu,
  isWorkspaceRootPath,
  parentDirectoryOf,
} from '../src/client/sidebar-file-tools/context-menu.tsx';
import {
  buildSessionFileAddress,
  remapPathPrefix,
  resolveAddressAbsolutePath,
  sidebarDraftStore,
} from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  computeRenameSelection,
  disposeInlineTreeInput,
} from '../src/client/sidebar-file-tools/inline-tree-input.tsx';
import { syncDeletedPath, syncRenamedPath } from '../src/client/sidebar-file-tools/tab-sync.ts';
import type {
  SidebarRightLike,
  SidebarTabRecordLike,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

afterEach(() => {
  disposeInlineTreeInput();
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
