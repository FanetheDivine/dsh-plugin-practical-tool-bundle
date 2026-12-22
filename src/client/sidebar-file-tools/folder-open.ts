/**
 * 文件夹在新 Tab 打开：查找并聚焦已有目录浏览 Tab、校验目标后打开新 Tab，
 * 以及跟踪目录行右键菜单的 DOM 来源供菜单 `resolve` 过滤。
 */
import type { FileOpsHostBridge } from './context-menu.tsx';
import { normalizePosixPath, pathCompareKey } from './draft-store.ts';
import { apiResolvePath, formatOpsError } from './file-ops-api.ts';
import { DIR_BROWSER_KIND } from './sft-styles.ts';
import type { SidebarRightLike, SidebarTabRecordLike } from './tab-title-and-close.tsx';

/** 文件夹打开结果。 */
export interface OpenFolderInNewTabResult {
  readonly ok: boolean;
  readonly errorMessage?: string;
}

/** 右侧文件树上下文菜单的合法 DOM 来源分类。 */
export type FileTreeMenuSourceKind = 'file-row' | 'directory-row' | 'tree-root';

/** 右侧文件树上下文菜单来源快照。 */
export interface FileTreeMenuSource {
  readonly kind: FileTreeMenuSourceKind;
  readonly pathKey: string;
}

/** 最近一次打开右键菜单的右侧文件树 DOM 来源，非文件树触发时为 undefined。 */
let activeFileTreeMenuSource: FileTreeMenuSource | undefined;

/** 判断指定路径是否为当前会话的工作区根目录。 */
export function isWorkspaceRootPath(targetPath: string, cwd: string | undefined): boolean {
  if (cwd === undefined || cwd.trim() === '') return false;
  return pathCompareKey(targetPath) === pathCompareKey(cwd);
}

/** 从目录浏览 Tab 记录或其导航参数读取目标目录。 */
function readDirBrowserTabPath(
  sidebarRight: SidebarRightLike,
  sessionId: string,
  tab: SidebarTabRecordLike,
): string | undefined {
  const direct = tab.params?.dir;
  if (typeof direct === 'string' && direct.trim() !== '') return normalizePosixPath(direct);
  try {
    const occurrence = sidebarRight.tabDomain?.occurrence?.(sessionId, tab);
    const params = occurrence?.navigation?.getSnapshot?.()?.params;
    if (typeof params === 'object' && params !== null) {
      const dir = (params as Record<string, unknown>).dir;
      if (typeof dir === 'string' && dir.trim() !== '') return normalizePosixPath(dir);
    }
  } catch {
    // 宿主 Tab occurrence 尚未同步时跳过该条记录
  }
  return undefined;
}

/** 在当前会话已打开 Tab 中查找以指定目录为根的目录浏览 Tab。 */
export function findExistingDirBrowserTab(
  sidebarRight: SidebarRightLike | undefined,
  sessionId: string | undefined,
  targetDir: string,
): SidebarTabRecordLike | undefined {
  if (sidebarRight?.tabsIn === undefined || sessionId === undefined || sessionId === '') {
    return undefined;
  }
  const key = pathCompareKey(targetDir);
  let tabs: readonly SidebarTabRecordLike[];
  try {
    tabs = sidebarRight.tabsIn(sessionId);
  } catch {
    return undefined;
  }
  for (const tab of tabs) {
    if (tab.kind !== DIR_BROWSER_KIND) continue;
    const dir = readDirBrowserTabPath(sidebarRight, sessionId, tab);
    if (dir !== undefined && pathCompareKey(dir) === key) return tab;
  }
  return undefined;
}

/** 聚焦已有目录浏览 Tab，缺少聚焦接口时保持现状。 */
function focusExistingTab(sidebarRight: SidebarRightLike, tab: SidebarTabRecordLike): void {
  if (typeof sidebarRight.focus === 'function') sidebarRight.focus(tab.id);
}

/** 在当前会话打开或聚焦指定文件夹的目录浏览 Tab，目标无效时提示错误且不改动当前界面。 */
export async function openFolderInNewTab(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  folderPath: string,
): Promise<OpenFolderInNewTabResult> {
  const targetDir = normalizePosixPath(folderPath);
  if (targetDir === '' || isWorkspaceRootPath(targetDir, bridge.getSessionCwd(sessionId))) {
    return { ok: false };
  }
  const sidebarRight = bridge.getSidebarRight();
  if (sidebarRight === undefined || sessionId === undefined || sessionId === '') {
    return { ok: true };
  }

  const existing = findExistingDirBrowserTab(sidebarRight, sessionId, targetDir);
  if (existing !== undefined) {
    focusExistingTab(sidebarRight, existing);
    return { ok: true };
  }

  const resolved = await apiResolvePath(sessionId, targetDir);
  if (!resolved.ok) {
    const message = formatOpsError(resolved.error, bridge.t);
    bridge.getContextMenus()?.notify?.(message, false);
    return { ok: false, errorMessage: message };
  }
  if (resolved.kind !== 'directory') {
    const message = bridge.t('sidebarFileTools.ops.error.unsupportedKind');
    bridge.getContextMenus()?.notify?.(message, false);
    return { ok: false, errorMessage: message };
  }

  const resolvedDir = normalizePosixPath(resolved.absolutePath);
  const existingAfterResolve = findExistingDirBrowserTab(sidebarRight, sessionId, resolvedDir);
  if (existingAfterResolve !== undefined) {
    focusExistingTab(sidebarRight, existingAfterResolve);
    return { ok: true };
  }

  const options = { params: { dir: resolvedDir } };
  try {
    if (typeof sidebarRight.openTabIn === 'function') {
      sidebarRight.openTabIn(sessionId, DIR_BROWSER_KIND, options);
    } else {
      sidebarRight.openTab?.(DIR_BROWSER_KIND, options);
    }
  } catch {
    const message = bridge.t('sidebarFileTools.ops.error.unknown');
    bridge.getContextMenus()?.notify?.(message, false);
    return { ok: false, errorMessage: message };
  }
  return { ok: true };
}

/** 读取元素上的非空属性值。 */
function readNonEmptyAttr(element: Element | null, name: string): string | undefined {
  const value = element?.getAttribute(name);
  if (value === null || value === undefined || value.trim() === '') return undefined;
  return value;
}

/** 从事件目标向上解析右侧文件树菜单来源；非文件树区域、行内编辑宿主或路径输入框返回 undefined。 */
export function resolveFileTreeMenuSource(
  target: EventTarget | null,
): FileTreeMenuSource | undefined {
  if (typeof Element === 'undefined') return undefined;
  const element =
    target instanceof Element
      ? target
      : typeof Node !== 'undefined' && target instanceof Node
        ? target.parentElement
        : null;
  if (element === null) return undefined;
  if (
    element.closest('[data-dsh-sft-inline-host]') !== null ||
    element.closest('[data-dsh-sft-path-edit]') !== null
  ) {
    return undefined;
  }

  const row = element.closest<HTMLElement>('li[data-files-entry][data-files-path]');
  if (row !== null) {
    const kind = row.getAttribute('data-files-entry');
    const path = readNonEmptyAttr(row, 'data-files-path');
    if ((kind === 'file' || kind === 'directory') && path !== undefined) {
      return {
        kind: kind === 'file' ? 'file-row' : 'directory-row',
        pathKey: pathCompareKey(normalizePosixPath(path)),
      };
    }
    return undefined;
  }

  const rootLabel = element.closest<HTMLElement>('[data-files-path]:not([data-files-entry])');
  if (rootLabel !== null) {
    const page = rootLabel.closest('[data-files-page], [data-dsh-sft-dir-page]');
    if (page === null) return undefined;
    const rootPath =
      readNonEmptyAttr(rootLabel, 'title') ??
      readNonEmptyAttr(page, 'data-dsh-sft-dir-root') ??
      readNonEmptyAttr(rootLabel, 'data-files-path');
    if (rootPath !== undefined) {
      return {
        kind: 'tree-root',
        pathKey: pathCompareKey(normalizePosixPath(rootPath)),
      };
    }
  }

  return undefined;
}

/**
 * 安装右侧文件树右键菜单来源跟踪：捕获阶段记录 `contextmenu` 与键盘菜单键触发的 DOM 来源。
 * @param doc - 目标文档，默认使用全局 `document`。
 * @returns 清理函数。
 */
export function installFileTreeMenuSourceTracking(
  doc:
    | Pick<Document, 'addEventListener' | 'removeEventListener' | 'activeElement'>
    | undefined = typeof document === 'undefined' ? undefined : document,
): () => void {
  if (doc === undefined) return () => {};
  const onContextMenu = (event: Event): void => {
    activeFileTreeMenuSource = resolveFileTreeMenuSource(event.target);
  };
  const onKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    const isMenuKey =
      keyEvent.key === 'ContextMenu' || (keyEvent.key === 'F10' && keyEvent.shiftKey);
    if (!isMenuKey) return;
    activeFileTreeMenuSource = resolveFileTreeMenuSource(doc.activeElement);
  };
  doc.addEventListener('contextmenu', onContextMenu, true);
  doc.addEventListener('keydown', onKeyDown, true);
  return () => {
    doc.removeEventListener('contextmenu', onContextMenu, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    activeFileTreeMenuSource = undefined;
  };
}

/** 兼容导出：安装目录行与文件树菜单来源跟踪。 */
export const installDirectoryRowMenuSourceTracking = installFileTreeMenuSourceTracking;

/** 读取最近一次捕获到的右侧文件树菜单来源快照。 */
export function getActiveFileTreeMenuSource(): FileTreeMenuSource | undefined {
  return activeFileTreeMenuSource;
}

/** 判断菜单来源是否匹配指定类型的文件树目标路径。 */
export function isFileTreeMenuSourceMatch(
  source: FileTreeMenuSource | undefined,
  entryKind: 'file' | 'directory',
  targetPath: string,
): boolean {
  if (source === undefined) return false;
  const targetKey = pathCompareKey(targetPath);
  if (source.pathKey !== targetKey) return false;
  if (entryKind === 'file') return source.kind === 'file-row';
  return source.kind === 'directory-row' || source.kind === 'tree-root';
}

/** 判断菜单来源是否为匹配路径的文件树子目录行（用于过滤「在新tab打开」）。 */
export function isDirectoryRowMenuSourceMatch(
  source: FileTreeMenuSource | undefined,
  targetPath: string,
): boolean {
  if (source === undefined || source.kind !== 'directory-row') return false;
  return pathCompareKey(targetPath) === source.pathKey;
}

/** 判断当前打开的目录右键菜单是否由匹配路径的目录行触发，供菜单动作过滤。 */
export function isDirectoryRowContextMenuSource(targetPath: string): boolean {
  return isDirectoryRowMenuSourceMatch(activeFileTreeMenuSource, targetPath);
}
