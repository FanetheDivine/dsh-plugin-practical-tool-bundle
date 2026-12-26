/**
 * 右侧文件树上下文菜单注册：直接接入宿主 `ctx.contextMenus.register` 与 `contextMenu.icon` 槽位，
 * 复用 `@deepseek-ai/dsh-client-ui-primitives` 图标组件与宿主原生 Toast (`ctx.contextMenus.notify`)。
 */
import {
  IconCopyOutlineRegular,
  IconEditOutlineRegular,
  IconFolderOpenOutlineRegular,
  IconPlusOutlineRegular,
  IconTrashOutlineRegular,
  IconWindowOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { NS, type PracticalToolKey } from '../locales.ts';
import { openDeleteConfirmModal } from './delete-confirm.tsx';
import { basenameOfPath, normalizePosixPath } from './draft-store.ts';
import { executePasteIntoDirectory, triggerEntryCopy } from './file-clipboard.ts';
import {
  apiCreateEntry,
  apiDeleteEntry,
  apiRenameEntry,
  formatOpsError,
  notifyFileTreeChanged,
} from './file-ops-api.ts';
import {
  type FileTreeMenuSource,
  getActiveFileTreeMenuSource,
  installFileTreeMenuSourceTracking,
  isDirectoryRowMenuSourceMatch,
  isFileTreeMenuSourceMatch,
  isWorkspaceRootPath,
  openFolderInNewTab,
} from './folder-open.ts';
import { startInlineCreate, startInlineRename } from './inline-tree-input.tsx';
import { syncDeletedPath, syncRenamedPath } from './tab-sync.ts';
import type { SidebarRightLike } from './tab-title-and-close.tsx';

/** 宿主 `ctx.contextMenus` 最小接口。 */
export interface ContextMenusLike {
  register(contribution: {
    readonly id: string;
    readonly target: 'file' | 'directory';
    readonly order: number;
    resolve(
      target: { readonly sessionId: string; readonly path: string; readonly hostId?: string },
      signal: AbortSignal,
    ): readonly ContextMenuActionLike[];
  }): () => void;
  notify?(text: string, success?: boolean): void;
}

/** 单条上下文菜单动作最小结构。 */
export interface ContextMenuActionLike {
  readonly id: string;
  readonly label: string;
  readonly icon?: { readonly key: string };
  readonly danger?: boolean;
  readonly separatorBefore?: boolean;
  readonly disabled?: boolean;
  readonly run?: () => void | Promise<void>;
}

/** 宿主动态槽位注册接口最小声明。 */
export interface ContextMenuSlotsLike {
  inject(slot: string, callback: () => () => void): () => void;
  register(
    options: { readonly name: string; readonly key: string; readonly locale: typeof NS },
    component: unknown,
  ): () => void;
}

/** 菜单贡献 ID。 */
export const FILE_OPS_DIR_MENU_ID = 'dsh-plugin-practical-tool-bundle.sidebar-file-ops.dir';
export const FILE_OPS_FILE_MENU_ID = 'dsh-plugin-practical-tool-bundle.sidebar-file-ops.file';

/** 注册到 `contextMenu.icon` 的图标键名。 */
export const OPS_ICON_KEYS = {
  newFile: 'dsh-sft-new-file',
  newFolder: 'dsh-sft-new-folder',
  openInNewTab: 'dsh-sft-open-in-new-tab',
  rename: 'dsh-sft-rename',
  copy: 'dsh-sft-copy',
  paste: 'dsh-sft-paste',
  delete: 'dsh-sft-delete',
} as const;

export { isWorkspaceRootPath };

/** 宿主菜单服务读取入口。 */
export interface FileOpsHostBridge {
  readonly getSessionCwd: (sessionId: string | undefined) => string | undefined;
  readonly getSidebarRight: () => SidebarRightLike | undefined;
  readonly getContextMenus: () => ContextMenusLike | undefined;
  readonly t: (key: PracticalToolKey) => string;
}

/** 计算给定文件路径的父目录绝对路径。 */
export function parentDirectoryOf(targetPath: string): string {
  const norm = normalizePosixPath(targetPath);
  const slash = norm.lastIndexOf('/');
  if (slash <= 0) return norm.startsWith('/') ? '/' : norm;
  const parent = norm.slice(0, slash);
  return /^[A-Za-z]:$/.test(parent) ? `${parent}/` : parent;
}

/** 触发单级或多级新建文件/文件夹，完成后刷新树且不自动打开或切换焦点。 */
export function triggerEntryCreate(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  parentPath: string,
  kind: 'file' | 'directory',
): void {
  startInlineCreate({
    parentPath,
    kind,
    t: bridge.t,
    onSubmit: async (relativePath) => {
      const res = await apiCreateEntry(sessionId, parentPath, relativePath, kind);
      if (!res.ok) {
        const msg = formatOpsError(res.error, bridge.t);
        bridge.getContextMenus()?.notify?.(msg, false);
        return { ok: false, errorMessage: msg };
      }
      notifyFileTreeChanged([parentPath, ...res.createdAncestors]);
      bridge
        .getContextMenus()
        ?.notify?.(
          bridge
            .t('sidebarFileTools.ops.notice.created')
            .replace('{name}', basenameOfPath(res.createdPath)),
          true,
        );
      return { ok: true };
    },
  });
}

/** 执行行内重命名并在成功后刷新文件树与迁移关联 Tab/草稿。 */
export function triggerEntryRename(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  entryPath: string,
  entryKind: 'file' | 'directory',
): void {
  const cwd = bridge.getSessionCwd(sessionId);
  if (isWorkspaceRootPath(entryPath, cwd)) {
    bridge
      .getContextMenus()
      ?.notify?.(bridge.t('sidebarFileTools.ops.error.workspaceRootProtected'), false);
    return;
  }

  startInlineRename({
    targetPath: entryPath,
    entryKind,
    t: bridge.t,
    onSubmit: async (newName) => {
      const res = await apiRenameEntry(sessionId, entryPath, newName);
      if (!res.ok) {
        const msg = formatOpsError(res.error, bridge.t);
        bridge.getContextMenus()?.notify?.(msg, false);
        return { ok: false, errorMessage: msg };
      }
      syncRenamedPath(bridge.getSidebarRight(), sessionId, cwd, res.oldPath, res.newPath);
      notifyFileTreeChanged([parentDirectoryOf(res.oldPath), parentDirectoryOf(res.newPath)]);
      bridge
        .getContextMenus()
        ?.notify?.(
          bridge
            .t('sidebarFileTools.ops.notice.renamed')
            .replace('{name}', basenameOfPath(res.newPath)),
          true,
        );
      return { ok: true };
    },
  });
}

/** 执行已确认的永久删除，完成后刷新文件树并联动关闭受影响的已打开 Tab。 */
export async function executeConfirmedDelete(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  entryPath: string,
): Promise<{ readonly ok: boolean; readonly errorMessage?: string }> {
  const cwd = bridge.getSessionCwd(sessionId);
  const res = await apiDeleteEntry(sessionId, entryPath);
  if (!res.ok) {
    const msg = formatOpsError(res.error, bridge.t);
    bridge.getContextMenus()?.notify?.(msg, false);
    return { ok: false, errorMessage: msg };
  }
  syncDeletedPath(bridge.getSidebarRight(), sessionId, cwd, res.deletedPath);
  notifyFileTreeChanged([parentDirectoryOf(res.deletedPath)]);
  bridge
    .getContextMenus()
    ?.notify?.(
      bridge
        .t('sidebarFileTools.ops.notice.deleted')
        .replace('{name}', basenameOfPath(res.deletedPath)),
      true,
    );
  return { ok: true };
}

/** 弹出危险确认对话框，确认后永久删除非根目录文件或文件夹。 */
export function triggerEntryDelete(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  entryPath: string,
  entryKind: 'file' | 'directory',
): void {
  const cwd = bridge.getSessionCwd(sessionId);
  if (isWorkspaceRootPath(entryPath, cwd)) {
    bridge
      .getContextMenus()
      ?.notify?.(bridge.t('sidebarFileTools.ops.error.workspaceRootProtected'), false);
    return;
  }

  openDeleteConfirmModal({
    targetPath: entryPath,
    entryKind,
    t: bridge.t,
    onConfirm: () => executeConfirmedDelete(bridge, sessionId, entryPath),
  });
}

/** 向宿主 `contextMenu.icon` 槽位注册复用的 DSH 线性图标。 */
function registerOpsMenuIcons(slots: ContextMenuSlotsLike | undefined): () => void {
  if (slots === undefined) return () => {};
  const icons: ReadonlyArray<readonly [string, () => unknown]> = [
    [OPS_ICON_KEYS.newFile, () => <IconPlusOutlineRegular />],
    [OPS_ICON_KEYS.newFolder, () => <IconFolderOpenOutlineRegular />],
    [OPS_ICON_KEYS.openInNewTab, () => <IconWindowOutlineRegular />],
    [OPS_ICON_KEYS.rename, () => <IconEditOutlineRegular />],
    [OPS_ICON_KEYS.copy, () => <IconCopyOutlineRegular />],
    [OPS_ICON_KEYS.paste, () => <IconCopyOutlineRegular />],
    [OPS_ICON_KEYS.delete, () => <IconTrashOutlineRegular />],
  ];
  const disposers: Array<() => void> = [];
  for (const [key, IconComp] of icons) {
    disposers.push(
      slots.inject('contextMenu.icon', () =>
        slots.register({ name: 'contextMenu.icon', key, locale: NS }, IconComp),
      ),
    );
  }
  return () => {
    for (let i = disposers.length - 1; i >= 0; i -= 1) disposers[i]?.();
  };
}

/** 安装右侧文件树上下文菜单的可选来源读取器（供单测显式注入纯数据来源）。 */
export interface InstallFileOpsContextMenuOptions {
  readonly getMenuSource?: () => FileTreeMenuSource | undefined;
}

/**
 * 安装右侧文件树上下文菜单项。
 * @param contextMenus - 宿主 `ctx.contextMenus` 实例。
 * @param slots - 宿主 `ctx.slots` 实例（用于注册原生菜单图标）。
 * @param bridge - 会话路径、右侧栏控制器与翻译桥接。
 * @param options - 可选菜单来源读取器，默认读取捕获阶段记录的文件树 DOM 来源。
 * @returns 清理函数。
 */
export function installFileOpsContextMenu(
  contextMenus: ContextMenusLike | undefined,
  slots: ContextMenuSlotsLike | undefined,
  bridge: FileOpsHostBridge,
  options?: InstallFileOpsContextMenuOptions,
): () => void {
  if (contextMenus === undefined) return () => {};
  const disposers: Array<() => void> = [];
  disposers.push(registerOpsMenuIcons(slots));
  disposers.push(installFileTreeMenuSourceTracking());
  const readMenuSource = options?.getMenuSource ?? getActiveFileTreeMenuSource;

  const buildActions = (
    target: { readonly sessionId: string; readonly path: string; readonly hostId?: string },
    entryKind: 'file' | 'directory',
  ): readonly ContextMenuActionLike[] => {
    if (typeof target.hostId === 'string' && target.hostId.trim() !== '') {
      return [];
    }
    const source = readMenuSource();
    if (!isFileTreeMenuSourceMatch(source, entryKind, target.path)) {
      return [];
    }
    const cwd = bridge.getSessionCwd(target.sessionId);
    const isRoot = entryKind === 'directory' && isWorkspaceRootPath(target.path, cwd);
    const targetDir = entryKind === 'directory' ? target.path : parentDirectoryOf(target.path);
    const actions: ContextMenuActionLike[] = [];

    if (
      entryKind === 'directory' &&
      !isRoot &&
      isDirectoryRowMenuSourceMatch(source, target.path)
    ) {
      actions.push({
        id: 'open-in-new-tab',
        label: bridge.t('sidebarFileTools.ops.menu.openInNewTab'),
        icon: { key: OPS_ICON_KEYS.openInNewTab },
        run: async () => {
          await openFolderInNewTab(bridge, target.sessionId, target.path);
        },
      });
    }

    actions.push(
      {
        id: 'new-file',
        label: bridge.t('sidebarFileTools.ops.menu.newFile'),
        icon: { key: OPS_ICON_KEYS.newFile },
        separatorBefore: true,
        run: () => {
          triggerEntryCreate(bridge, target.sessionId, targetDir, 'file');
        },
      },
      {
        id: 'new-folder',
        label: bridge.t('sidebarFileTools.ops.menu.newFolder'),
        icon: { key: OPS_ICON_KEYS.newFolder },
        run: () => {
          triggerEntryCreate(bridge, target.sessionId, targetDir, 'directory');
        },
      },
    );

    if (!isRoot) {
      actions.push({
        id: 'copy',
        label: bridge.t('sidebarFileTools.ops.menu.copy'),
        icon: { key: OPS_ICON_KEYS.copy },
        separatorBefore: true,
        run: () => {
          triggerEntryCopy(bridge, target.sessionId, target.path);
        },
      });
    }

    actions.push({
      id: 'paste',
      label: bridge.t('sidebarFileTools.ops.menu.paste'),
      icon: { key: OPS_ICON_KEYS.paste },
      separatorBefore: isRoot,
      run: () => {
        void executePasteIntoDirectory(bridge, target.sessionId, targetDir);
      },
    });

    if (!isRoot) {
      actions.push({
        id: 'rename',
        label: bridge.t('sidebarFileTools.ops.menu.rename'),
        icon: { key: OPS_ICON_KEYS.rename },
        separatorBefore: true,
        run: () => {
          triggerEntryRename(bridge, target.sessionId, target.path, entryKind);
        },
      });
      actions.push({
        id: 'delete',
        label: bridge.t('sidebarFileTools.ops.menu.delete'),
        icon: { key: OPS_ICON_KEYS.delete },
        danger: true,
        separatorBefore: true,
        run: () => {
          triggerEntryDelete(bridge, target.sessionId, target.path, entryKind);
        },
      });
    }

    return actions;
  };

  disposers.push(
    contextMenus.register({
      id: FILE_OPS_DIR_MENU_ID,
      target: 'directory',
      order: 20,
      resolve: (target) => buildActions(target, 'directory'),
    }),
  );

  disposers.push(
    contextMenus.register({
      id: FILE_OPS_FILE_MENU_ID,
      target: 'file',
      order: 20,
      resolve: (target) => buildActions(target, 'file'),
    }),
  );

  return () => {
    for (let i = disposers.length - 1; i >= 0; i -= 1) disposers[i]?.();
  };
}
