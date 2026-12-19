/**
 * 「右侧文件栏增强」前端文件操作纯逻辑单元测试：
 * 覆盖路径规范化与导航解析、重命名默认选区计算、粘贴来源决策、草稿路径迁移与 Tab 同步、
 * 删除警告格式化、目录缓存键及隐藏文件纯函数边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isWorkspaceRootPath,
  parentDirectoryOf,
} from '../src/client/sidebar-file-tools/context-menu.tsx';
import { formatDeleteWarning } from '../src/client/sidebar-file-tools/delete-confirm.tsx';
import {
  clearDirBrowserStateCache,
  DIR_BROWSER_KIND,
  dirBrowserCacheKey,
  getCachedExpandedDirs,
} from '../src/client/sidebar-file-tools/dir-browser-tab.tsx';
import {
  basenameOfPath,
  buildSessionFileAddress,
  isAbsolutePosixPath,
  normalizePosixPath,
  parseFileResourceAddress,
  pathCompareKey,
  remapPathPrefix,
  resolveAddressAbsolutePath,
  SidebarDraftStore,
  sidebarDraftStore,
} from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  clearFileClipboard,
  decidePasteSource,
  getFileClipboard,
  setFileClipboard,
} from '../src/client/sidebar-file-tools/file-clipboard.ts';
import { formatOpsError } from '../src/client/sidebar-file-tools/file-ops-api.ts';
import { findExistingDirBrowserTab } from '../src/client/sidebar-file-tools/folder-open.ts';
import {
  MANUAL_HIDDEN_OFF_KEY,
  readManualHiddenOff,
  recordManualHiddenToggle,
  resolveHostSearchPreferencesBridge,
  type StorageLike,
  workspaceKey,
  writeManualHiddenOff,
} from '../src/client/sidebar-file-tools/hidden-files.ts';
import { computeRenameSelection } from '../src/client/sidebar-file-tools/inline-tree-input.tsx';
import { findOriginTab } from '../src/client/sidebar-file-tools/path-bar-edit.tsx';
import {
  readHostSessionDirectory,
  readSessionDirectory,
  selectSessionDirectory,
} from '../src/client/sidebar-file-tools/session-cwd.ts';
import { syncDeletedPath, syncRenamedPath } from '../src/client/sidebar-file-tools/tab-sync.ts';
import {
  CONFLICT_DIFF_KIND,
  type SidebarRightLike,
  type SidebarTabRecordLike,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

/** 构造内存 Storage 实现，用于纯函数测试隐藏项记忆读写。 */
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

afterEach(() => {
  clearFileClipboard();
  clearDirBrowserStateCache();
  sidebarDraftStore.dispose();
  vi.restoreAllMocks();
});

describe('路径规范化、资源地址编解码与导航解析', () => {
  it('规范化跨平台路径、生成比对键、提取文件名与父目录', () => {
    expect(normalizePosixPath('D:\\work\\proj\\')).toBe('D:/work/proj');
    expect(normalizePosixPath('D:\\work\\proj\\\\')).toBe('D:/work/proj');
    expect(normalizePosixPath('/')).toBe('/');
    expect(normalizePosixPath('C:\\')).toBe('C:/');
    expect(normalizePosixPath('C:/')).toBe('C:/');

    // Windows 盘符与 UNC 路径大小写不敏感；POSIX 路径保持大小写敏感
    expect(pathCompareKey('D:\\Work\\Proj\\')).toBe('d:/work/proj');
    expect(pathCompareKey('//Server/Share/Sub/')).toBe('//server/share/sub');
    expect(pathCompareKey('/Repo/App/')).toBe('/Repo/App');
    expect(pathCompareKey('/Repo/App')).not.toBe(pathCompareKey('/repo/app'));

    expect(isAbsolutePosixPath('/etc/hosts')).toBe(true);
    expect(isAbsolutePosixPath('C:/Windows')).toBe(true);
    expect(isAbsolutePosixPath('//server/share')).toBe(true);
    expect(isAbsolutePosixPath('src/app.ts')).toBe(false);
    expect(isAbsolutePosixPath('')).toBe(false);

    expect(basenameOfPath('D:\\work\\proj\\app.ts')).toBe('app.ts');
    expect(basenameOfPath('/a/b/中文.md')).toBe('中文.md');
    expect(basenameOfPath('plain.txt')).toBe('plain.txt');
    expect(basenameOfPath('/a/b/')).toBe('');

    expect(parentDirectoryOf('D:\\work\\proj\\src\\a.ts')).toBe('D:/work/proj/src');
    expect(parentDirectoryOf('C:/file.txt')).toBe('C:/');
    expect(parentDirectoryOf('/etc/hosts')).toBe('/etc');
    expect(parentDirectoryOf('/etc')).toBe('/');
    expect(parentDirectoryOf('/')).toBe('/');
    expect(parentDirectoryOf('bare.txt')).toBe('bare.txt');

    expect(isWorkspaceRootPath('d:\\work\\proj\\', 'D:/work/proj')).toBe(true);
    expect(isWorkspaceRootPath('D:/work/proj/src', 'D:/work/proj')).toBe(false);
    expect(isWorkspaceRootPath('/Repo', '/repo')).toBe(false);
    expect(isWorkspaceRootPath('D:/work/proj', undefined)).toBe(false);
    expect(isWorkspaceRootPath('D:/work/proj', '   ')).toBe(false);
  });

  it('编解码 session/absolute 资源地址并执行严格前缀重映射', () => {
    expect(
      parseFileResourceAddress('dsh-resource://file/session/sess-1/src/app.ts?v=1#L2'),
    ).toEqual({
      sessionId: 'sess-1',
      path: 'src/app.ts',
    });
    expect(
      parseFileResourceAddress('dsh-resource://file/session/s1/docs/%E4%B8%AD%E6%96%87%201.md'),
    ).toEqual({
      sessionId: 's1',
      path: 'docs/中文 1.md',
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
    // 非法前缀、缺段、未知 scope 与非法百分号编码均返回 undefined
    expect(parseFileResourceAddress('https://example.com/file.txt')).toBeUndefined();
    expect(parseFileResourceAddress('dsh-resource://file/session/s1')).toBeUndefined();
    expect(parseFileResourceAddress('dsh-resource://file/session//a.ts')).toBeUndefined();
    expect(parseFileResourceAddress('dsh-resource://file/unknown/a.ts')).toBeUndefined();
    expect(parseFileResourceAddress('dsh-resource://file/session/s1/%E0%A4%A')).toBeUndefined();

    // buildSessionFileAddress 与 resolveAddressAbsolutePath 互逆及工作区外路径保留
    const cwd = 'D:/work/proj';
    const insideAddr = buildSessionFileAddress('s1', cwd, 'D:\\work\\proj\\src\\my file.ts');
    expect(insideAddr).toBe('dsh-resource://file/session/s1/src/my%20file.ts');
    expect(resolveAddressAbsolutePath(insideAddr, cwd)).toBe('D:/work/proj/src/my file.ts');

    const outsideAddr = buildSessionFileAddress('s1', cwd, 'C:/Windows/win.ini');
    expect(resolveAddressAbsolutePath(outsideAddr, cwd)).toBe('C:/Windows/win.ini');
    expect(resolveAddressAbsolutePath('dsh-resource://file/session/s1/./a/b.ts', '/repo/')).toBe(
      '/repo/a/b.ts',
    );
    expect(resolveAddressAbsolutePath('dsh-resource://file/session/s1/a.ts', undefined)).toBe(
      'a.ts',
    );
    expect(resolveAddressAbsolutePath('invalid://addr', cwd)).toBeUndefined();

    // remapPathPrefix：精确命中、子树命中、大小写兼容与同前缀兄弟目录防误伤
    expect(remapPathPrefix('D:/work/src', 'D:/work/src', 'D:/work/lib')).toBe('D:/work/lib');
    expect(remapPathPrefix('d:\\work\\src\\sub\\a.ts', 'D:/work/src', 'D:/work/lib')).toBe(
      'D:/work/lib/sub/a.ts',
    );
    expect(remapPathPrefix('D:/work/src2/a.ts', 'D:/work/src', 'D:/work/lib')).toBeUndefined();
    expect(remapPathPrefix('/repo/other/a.ts', '/repo/src', '/repo/lib')).toBeUndefined();
  });

  it('按绑定投影、列表投影与初始 cwd 优先级解析会话目录，并查找导航来源与目录 Tab', () => {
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
    expect(selectSessionDirectory(null, 's1')).toBeUndefined();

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
    expect(
      readSessionDirectory(
        {
          binding: () => {
            throw new Error('detached');
          },
          list: sessions.list,
        },
        's1',
      ),
    ).toBe('D:/repo');
    expect(
      readHostSessionDirectory(
        { get: (name) => (name === 'sessions' ? sessions : undefined) },
        's1',
      ),
    ).toBe('D:/live');
    expect(readHostSessionDirectory({ get: () => undefined }, 's1')).toBeUndefined();
    expect(readHostSessionDirectory(undefined, 's1')).toBeUndefined();

    // findOriginTab 与 findExistingDirBrowserTab
    const cwd = 'D:/work/proj';
    const previewAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/a.ts');
    const tabs: SidebarTabRecordLike[] = [
      { id: 't-files', kind: 'files', contentId: 'files', title: 'Files', paneId: 'p1' },
      { id: 't-preview', kind: 'text', contentId: previewAddr, title: 'a.ts', paneId: 'p2' },
      {
        id: 't-dir-param',
        kind: DIR_BROWSER_KIND,
        contentId: 'ext-1',
        title: 'other',
        paneId: 'p3',
        params: { dir: 'C:/other-dir' },
      },
      { id: 't-dir-occ', kind: DIR_BROWSER_KIND, contentId: 'ext-2', title: 'docs', paneId: 'p4' },
    ];
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => tabs,
      tabDomain: {
        occurrence: (_sid, tab) => ({
          navigation: {
            getSnapshot: () =>
              tab.id === 't-dir-occ' ? { params: { dir: 'D:/work/proj/docs' } } : {},
          },
        }),
      },
    };

    expect(findOriginTab(sidebarRight, 's1', 'preview', 'd:\\work\\proj\\src\\a.ts', cwd)?.id).toBe(
      't-preview',
    );
    expect(
      findOriginTab(sidebarRight, 's1', 'preview', 'D:/work/proj/src/missing.ts', cwd),
    ).toBeUndefined();
    expect(findOriginTab(sidebarRight, 's1', 'files', 'c:\\other-dir\\', cwd)?.id).toBe(
      't-dir-param',
    );
    expect(findOriginTab(sidebarRight, 's1', 'files', cwd, cwd)?.id).toBe('t-files');

    expect(findExistingDirBrowserTab(sidebarRight, 's1', 'c:\\other-dir')?.id).toBe('t-dir-param');
    expect(findExistingDirBrowserTab(sidebarRight, 's1', 'D:/work/proj/docs')?.id).toBe(
      't-dir-occ',
    );
    expect(findExistingDirBrowserTab(sidebarRight, 's1', 'D:/work/proj/nope')).toBeUndefined();
    expect(findExistingDirBrowserTab(sidebarRight, '', 'D:/work/proj/docs')).toBeUndefined();

    // formatOpsError 映射全部结构化错误码与兜底未知码
    const echoKey = (key: string) => key;
    expect(formatOpsError('invalid-name', echoKey)).toBe('sidebarFileTools.ops.error.invalidName');
    expect(formatOpsError('invalid-path', echoKey)).toBe('sidebarFileTools.ops.error.invalidPath');
    expect(formatOpsError('already-exists', echoKey)).toBe(
      'sidebarFileTools.ops.error.alreadyExists',
    );
    expect(formatOpsError('not-found', echoKey)).toBe('sidebarFileTools.ops.error.notFound');
    expect(formatOpsError('not-directory', echoKey)).toBe(
      'sidebarFileTools.ops.error.notDirectory',
    );
    expect(formatOpsError('permission-denied', echoKey)).toBe(
      'sidebarFileTools.ops.error.permissionDenied',
    );
    expect(formatOpsError('workspace-root-protected', echoKey)).toBe(
      'sidebarFileTools.ops.error.workspaceRootProtected',
    );
    expect(formatOpsError('empty-clipboard', echoKey)).toBe(
      'sidebarFileTools.ops.error.emptyClipboard',
    );
    expect(formatOpsError('self-descendant-cycle', echoKey)).toBe(
      'sidebarFileTools.ops.error.selfDescendantCycle',
    );
    expect(formatOpsError('unsupported-kind', echoKey)).toBe(
      'sidebarFileTools.ops.error.unsupportedKind',
    );
    expect(formatOpsError('too-large', echoKey)).toBe('sidebarFileTools.ops.error.tooLarge');
    expect(formatOpsError('other-code', echoKey)).toBe('sidebarFileTools.ops.error.unknown');
    expect(formatOpsError(undefined, echoKey)).toBe('sidebarFileTools.ops.error.unknown');
  });
});

describe('computeRenameSelection 重命名默认选区计算', () => {
  it('覆盖普通文件、多点扩展名、隐藏点文件、无扩展名、目录、中文名与空串边界', () => {
    // 普通文件：选主干不含扩展名
    expect(computeRenameSelection('app.ts', 'file')).toEqual({ start: 0, end: 3 });

    // 多点扩展名：仅剥离最后一个扩展名
    expect(computeRenameSelection('index.test.ts', 'file')).toEqual({ start: 0, end: 10 });
    expect(computeRenameSelection('archive.tar.gz', 'file')).toEqual({ start: 0, end: 11 });

    // 隐藏点文件：单点前导全选；带二次后缀仅选到最后一点之前
    expect(computeRenameSelection('.env', 'file')).toEqual({ start: 0, end: 4 });
    expect(computeRenameSelection('.gitignore', 'file')).toEqual({ start: 0, end: 10 });
    expect(computeRenameSelection('.eslintrc.json', 'file')).toEqual({ start: 0, end: 9 });

    // 无扩展名文件：全选
    expect(computeRenameSelection('Makefile', 'file')).toEqual({ start: 0, end: 8 });
    expect(computeRenameSelection('LICENSE', 'file')).toEqual({ start: 0, end: 7 });

    // 目录：无论是否含点均全选
    expect(computeRenameSelection('components.v2', 'directory')).toEqual({ start: 0, end: 13 });
    expect(computeRenameSelection('.git', 'directory')).toEqual({ start: 0, end: 4 });

    // 中文文件名与目录名
    expect(computeRenameSelection('需求文档.md', 'file')).toEqual({ start: 0, end: 4 });
    expect(computeRenameSelection('设计稿.v1.png', 'file')).toEqual({ start: 0, end: 6 });
    expect(computeRenameSelection('中文目录.备份', 'directory')).toEqual({ start: 0, end: 7 });

    // 极端边界：空串与末尾点
    expect(computeRenameSelection('', 'file')).toEqual({ start: 0, end: 0 });
    expect(computeRenameSelection('trailing.', 'file')).toEqual({ start: 0, end: 8 });
  });
});

describe('decidePasteSource 粘贴来源决策与剪贴板状态', () => {
  it('按应用内快照、系统剪贴板变更与浏览器上传降级仲裁粘贴来源', () => {
    const inApp = {
      mode: 'copy' as const,
      sessionId: 's1',
      paths: ['D:/work/proj/a.ts'],
      osSnapshot: ['C:/Users/old.png'],
      updatedAt: 1,
    };

    // 系统剪贴板未变化（含斜杠与盘符大小写等价）-> 命中应用内复制
    expect(decidePasteSource(inApp, ['c:\\Users\\old.png'])).toEqual({
      kind: 'in-app',
      mode: 'copy',
      paths: ['D:/work/proj/a.ts'],
    });
    // 系统剪贴板为空 -> 命中应用内复制
    expect(decidePasteSource(inApp, ['', ''])).toEqual({
      kind: 'in-app',
      mode: 'copy',
      paths: ['D:/work/proj/a.ts'],
    });

    // 系统剪贴板内容变化（新路径或数量变化）-> 优先系统剪贴板
    expect(decidePasteSource(inApp, ['C:/Users/new-folder'])).toEqual({ kind: 'os-clipboard' });
    expect(decidePasteSource(inApp, ['C:/Users/old.png', 'C:/Users/extra.png'])).toEqual({
      kind: 'os-clipboard',
    });

    // 无应用内剪贴板或空 paths：优先系统剪贴板 -> 上传文件 -> empty
    expect(decidePasteSource({ ...inApp, paths: [] }, ['C:/Users/doc.pdf'])).toEqual({
      kind: 'os-clipboard',
    });
    expect(decidePasteSource(undefined, ['C:/Users/doc.pdf'])).toEqual({ kind: 'os-clipboard' });
    expect(
      decidePasteSource(undefined, [], [{ relativePath: 'x.txt', contentBase64: 'QQ==' }]),
    ).toEqual({
      kind: 'upload',
      files: [{ relativePath: 'x.txt', contentBase64: 'QQ==' }],
    });
    expect(decidePasteSource(undefined, [], [])).toEqual({ kind: 'empty' });
  });

  it('setFileClipboard 规范化路径、忽略空列表并防止过期快照回写覆盖新复制', async () => {
    setFileClipboard('s1', ['', ''], async () => ({ paths: ['C:/ignored'] }));
    expect(getFileClipboard()).toBeUndefined();

    let resolveFirst: ((value: { readonly paths: readonly string[] }) => void) | undefined;
    const firstPromise = new Promise<{ readonly paths: readonly string[] }>((resolve) => {
      resolveFirst = resolve;
    });
    setFileClipboard('s1', ['D:\\work\\a.ts'], () => firstPromise);
    expect(getFileClipboard()?.paths).toEqual(['D:/work/a.ts']);

    // 第二次复制先完成，随后第一次慢返回的快照不得覆盖最新状态
    setFileClipboard('s1', ['D:\\work\\b.ts'], async () => ({ paths: ['C:\\latest.txt'] }));
    await Promise.resolve();
    await Promise.resolve();
    expect(getFileClipboard()?.paths).toEqual(['D:/work/b.ts']);
    expect(getFileClipboard()?.osSnapshot).toEqual(['C:/latest.txt']);

    resolveFirst?.({ paths: ['C:\\stale.txt'] });
    await Promise.resolve();
    await Promise.resolve();
    expect(getFileClipboard()?.osSnapshot).toEqual(['C:/latest.txt']);

    clearFileClipboard();
    expect(getFileClipboard()).toBeUndefined();
  });
});

describe('草稿路径迁移与重命名/删除 Tab 同步', () => {
  it('migratePathPrefix 原子迁移草稿与 Diff、隔离不同会话与兄弟前缀并支持绝对路径', () => {
    const store = new SidebarDraftStore();
    const cwd = 'D:/work/proj';
    const targetAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir/app.ts');
    const siblingAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir2/keep.ts');
    const otherSessionAddr = buildSessionFileAddress('s2', cwd, 'D:/work/proj/src/dir/app.ts');
    const absAddr = 'dsh-resource://file/absolute/D%3A/work/proj/src/dir/abs.ts';

    store.ensureDraft(targetAddr, 'old');
    store.updateDraftText(targetAddr, 'unsaved-body');
    const diff = store.prepareDiffForAddress(targetAddr);
    expect(diff).toBeDefined();
    if (diff === undefined) return;

    store.ensureDraft(siblingAddr, 'sibling');
    store.ensureDraft(otherSessionAddr, 'other-s2');
    store.ensureDraft(absAddr, 'abs-old');
    store.updateDraftText(absAddr, 'abs-unsaved');

    const mapped = store.migratePathPrefix(
      's1',
      cwd,
      'D:/work/proj/src/dir',
      'D:/work/proj/src/renamed',
    );
    const expectedNewAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/renamed/app.ts');
    const expectedNewAbs = 'dsh-resource://file/absolute/D%3A/work/proj/src/renamed/abs.ts';

    expect(mapped.get(targetAddr)).toBe(expectedNewAddr);
    expect(mapped.get(absAddr)).toBe(expectedNewAbs);
    expect(mapped.size).toBe(2);

    // 迁移后旧地址移除，新地址保留未保存草稿与联动 Diff 元数据
    expect(store.getDraft(targetAddr)).toBeUndefined();
    const migratedDraft = store.getDraft(expectedNewAddr);
    expect(migratedDraft?.draftText).toBe('unsaved-body');
    expect(migratedDraft?.path).toBe('src/renamed/app.ts');
    expect(store.getDiff(diff.diffId)?.address).toBe(expectedNewAddr);
    expect(store.getDiff(diff.diffId)?.path).toBe('src/renamed/app.ts');

    // 绝对地址草稿一并迁移
    expect(store.getDraft(expectedNewAbs)?.draftText).toBe('abs-unsaved');

    // 兄弟目录与另一会话保持不动
    expect(store.getDraft(siblingAddr)?.draftText).toBe('sibling');
    expect(store.getDraft(otherSessionAddr)?.draftText).toBe('other-s2');

    // 无命中时不触发 revision 增长
    const revBefore = store.getRevision();
    const emptyMap = store.migratePathPrefix('s1', cwd, 'D:/work/proj/none', 'D:/work/proj/none2');
    expect(emptyMap.size).toBe(0);
    expect(store.getRevision()).toBe(revBefore);
    store.dispose();
  });

  it('syncRenamedPath 迁移草稿并原地替换受影响 text Tab，跳过同路径与无关 Tab', () => {
    const cwd = 'D:/work/proj';
    const draftedAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir/a.ts');
    const undraftedAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir/b.ts');
    const unrelatedAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir2/c.ts');

    sidebarDraftStore.ensureDraft(draftedAddr, 'init');
    sidebarDraftStore.updateDraftText(draftedAddr, 'unsaved-a');

    const openResourceIn = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [
        { id: 't-a', kind: 'text', contentId: draftedAddr, title: 'a.ts', paneId: 'pane-1' },
        { id: 't-b', kind: 'text', contentId: undraftedAddr, title: 'b.ts' },
        { id: 't-c', kind: 'text', contentId: unrelatedAddr, title: 'c.ts', paneId: 'pane-2' },
        { id: 't-files', kind: 'files', contentId: 'files', title: 'Files' },
      ],
      openResourceIn,
    };

    // 同路径重命名直接忽略
    syncRenamedPath(sidebarRight, 's1', cwd, 'D:\\work\\proj\\src\\dir\\', 'D:/work/proj/src/dir');
    expect(openResourceIn).not.toHaveBeenCalled();

    syncRenamedPath(sidebarRight, 's1', cwd, 'D:/work/proj/src/dir', 'D:/work/proj/src/dir-new');

    const newA = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir-new/a.ts');
    const newB = buildSessionFileAddress('s1', cwd, 'D:/work/proj/src/dir-new/b.ts');
    expect(sidebarDraftStore.getDraft(newA)?.draftText).toBe('unsaved-a');
    expect(openResourceIn).toHaveBeenCalledTimes(2);
    expect(openResourceIn).toHaveBeenCalledWith('s1', newA, {
      replaceTab: 't-a',
      paneId: 'pane-1',
    });
    expect(openResourceIn).toHaveBeenCalledWith('s1', newB, {
      replaceTab: 't-b',
    });
  });

  it('syncDeletedPath 区分干净与脏 Tab（含 Diff Tab）并隔离同前缀兄弟目录', () => {
    const cwd = 'D:/work/proj';
    const cleanAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp/clean.ts');
    const dirtyAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp/dirty.ts');
    const siblingAddr = buildSessionFileAddress('s1', cwd, 'D:/work/proj/tmp2/keep.ts');

    sidebarDraftStore.ensureDraft(dirtyAddr, 'init');
    sidebarDraftStore.updateDraftText(dirtyAddr, 'dirty-text');
    const diff = sidebarDraftStore.prepareDiffForAddress(dirtyAddr);
    expect(diff).toBeDefined();
    if (diff === undefined) return;
    sidebarDraftStore.bindDiffTab(diff.diffId, 't-diff', 'sidebar://diff/1');
    sidebarDraftStore.updateDiffRightText(diff.diffId, 'dirty-diff-right');

    const closeIn = vi.fn();
    const close = vi.fn();
    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [
        { id: 't-clean', kind: 'text', contentId: cleanAddr, title: 'clean.ts' },
        { id: 't-dirty', kind: 'text', contentId: dirtyAddr, title: 'dirty.ts' },
        {
          id: 't-diff',
          kind: CONFLICT_DIFF_KIND,
          contentId: 'sidebar://diff/1',
          title: 'dirty.ts',
        },
        { id: 't-sibling', kind: 'text', contentId: siblingAddr, title: 'keep.ts' },
      ],
      closeIn,
      close,
    };

    syncDeletedPath(sidebarRight, 's1', cwd, 'D:/work/proj/tmp');

    expect(closeIn).toHaveBeenCalledTimes(1);
    expect(closeIn).toHaveBeenCalledWith('s1', 't-clean');
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith('t-dirty');
    expect(close).toHaveBeenCalledWith('t-diff');
  });
});

describe('formatDeleteWarning 删除警告格式化', () => {
  it('按文件/目录/软链接选择对应字典键并正确替换文件名与空末段兜底', () => {
    const t = (key: string) => `${key}::{name}`;

    expect(formatDeleteWarning('D:\\work\\proj\\a.ts', 'file', t)).toBe(
      'sidebarFileTools.ops.delete.descriptionFile::a.ts',
    );
    expect(formatDeleteWarning('/work/proj/中文目录', 'directory', t)).toBe(
      'sidebarFileTools.ops.delete.descriptionFolder::中文目录',
    );
    expect(formatDeleteWarning('/work/proj/link', 'symlink', t)).toBe(
      'sidebarFileTools.ops.delete.descriptionSymlink::link',
    );
    // 末段为空时回退原路径字符串
    expect(formatDeleteWarning('/work/proj/', 'directory', t)).toBe(
      'sidebarFileTools.ops.delete.descriptionFolder::/work/proj/',
    );
  });
});

describe('目录缓存键与隐藏文件纯函数边界', () => {
  it('dirBrowserCacheKey 归一化 Windows 分隔符与大小写、隔离会话与 POSIX 大小写', () => {
    expect(dirBrowserCacheKey('s1', 'C:\\Demo\\Ext\\')).toBe(
      dirBrowserCacheKey('s1', 'c:/Demo/Ext'),
    );
    expect(dirBrowserCacheKey('s1', 'C:/Demo/Ext')).not.toBe(
      dirBrowserCacheKey('s2', 'C:/Demo/Ext'),
    );
    expect(dirBrowserCacheKey('s1', '/Repo/Src')).not.toBe(dirBrowserCacheKey('s1', '/repo/src'));
    expect(getCachedExpandedDirs('s1', 'C:/Demo/Ext')).toEqual([]);
  });

  it('workspaceKey 与手动关闭隐藏项存储读写处理非法 JSON、排序、空路径与配额异常', () => {
    expect(workspaceKey('/repo/app/')).toBe('/repo/app');
    expect(workspaceKey('/repo/app///')).toBe('/repo/app');
    expect(workspaceKey('/')).toBe('/');
    expect(workspaceKey('D:\\repo\\app\\')).toBe('D:\\repo\\app');
    expect(workspaceKey('C:\\')).toBe('C:\\');
    expect(workspaceKey('C:/')).toBe('C:/');
    expect(workspaceKey('')).toBe('');

    // undefined、损坏 JSON、非数组与脏元素过滤
    expect(readManualHiddenOff(undefined)).toEqual(new Set());
    expect(readManualHiddenOff(makeMemoryStorage({ [MANUAL_HIDDEN_OFF_KEY]: '{broken' }))).toEqual(
      new Set(),
    );
    expect(readManualHiddenOff(makeMemoryStorage({ [MANUAL_HIDDEN_OFF_KEY]: '{"a":1}' }))).toEqual(
      new Set(),
    );
    expect(
      readManualHiddenOff(
        makeMemoryStorage({ [MANUAL_HIDDEN_OFF_KEY]: JSON.stringify(['/a', '', 123, null, '/b']) }),
      ),
    ).toEqual(new Set(['/a', '/b']));

    // 记录手动关闭与恢复，保持稳定字典序且忽略空路径
    const storage = makeMemoryStorage();
    recordManualHiddenToggle(storage, '', false);
    expect(storage.getItem(MANUAL_HIDDEN_OFF_KEY)).toBeNull();

    recordManualHiddenToggle(storage, '/repo/b/', false);
    recordManualHiddenToggle(storage, '/repo/a/', false);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual([
      '/repo/a',
      '/repo/b',
    ]);

    recordManualHiddenToggle(storage, '/repo/a', true);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual(['/repo/b']);

    // 写入异常静默兜底不抛错
    const throwingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => writeManualHiddenOff(throwingStorage, new Set(['/repo/a']))).not.toThrow();
  });

  it('resolveHostSearchPreferencesBridge 优先匹配官方文件栏注册项并隔离异常桥接', () => {
    expect(resolveHostSearchPreferencesBridge(undefined)).toBeUndefined();
    expect(resolveHostSearchPreferencesBridge({})).toBeUndefined();
    expect(resolveHostSearchPreferencesBridge({ entries: () => [] })).toBeUndefined();
    expect(
      resolveHostSearchPreferencesBridge({
        entries: () => {
          throw new Error('slot failure');
        },
      }),
    ).toBeUndefined();

    const calls: Array<{ source: string; cwd: string; showHidden: boolean }> = [];
    const bridge = resolveHostSearchPreferencesBridge({
      entries: (slotName) => {
        if (slotName !== 'sidebar.right.pane.tab') return [];
        return [
          {
            key: 'other-plugin',
            store: { create: () => ({ actions: {} }) },
            inject: () => ({
              setSearchPreferences: (cwd: string, patch: { showHidden: boolean }) => {
                calls.push({ source: 'other', cwd, showHidden: patch.showHidden });
              },
            }),
          },
          {
            key: '@deepseek-ai/dsh-client-ui-sidebar-files',
            store: { create: () => ({ actions: {} }) },
            inject: () => ({
              setSearchPreferences: (cwd: string, patch: { showHidden: boolean }) => {
                if (cwd === '/boom') throw new Error('write failed');
                calls.push({ source: 'host', cwd, showHidden: patch.showHidden });
              },
              keyedHooks: {
                searchPreferences: (cwd: string) => ({
                  getSnapshot: () => {
                    if (cwd === '/boom') throw new Error('read failed');
                    if (cwd === '/invalid') return { showHidden: 'yes' };
                    return { showHidden: cwd === '/on' };
                  },
                }),
              },
            }),
          },
        ];
      },
    });

    expect(bridge).toBeDefined();
    expect(bridge?.setShowHidden('/repo/a', true)).toBe(true);
    expect(bridge?.setShowHidden('/boom', true)).toBe(false);
    expect(calls).toEqual([{ source: 'host', cwd: '/repo/a', showHidden: true }]);
    expect(bridge?.getShowHidden?.('/on')).toBe(true);
    expect(bridge?.getShowHidden?.('/off')).toBe(false);
    expect(bridge?.getShowHidden?.('/invalid')).toBeUndefined();
    expect(bridge?.getShowHidden?.('/boom')).toBeUndefined();
  });
});
