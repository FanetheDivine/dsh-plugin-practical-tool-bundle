/**
 * 右侧文件树键盘快捷键与粘贴事件控制器（US5 / D-006）：
 * 在文件树获得焦点且当前不在文本输入框、路径栏或代码编辑器内时，
 * 支持 `F2` 重命名、`Delete` 删除、`Ctrl/Cmd+C` 复制与 `Ctrl/Cmd+V` 粘贴。
 */
import {
  type FileOpsHostBridge,
  isWorkspaceRootPath,
  parentDirectoryOf,
  triggerEntryDelete,
  triggerEntryRename,
} from './context-menu.tsx';
import {
  executePasteIntoDirectory,
  extractUploadFilesFromDataTransfer,
  triggerEntryCopy,
} from './file-clipboard.ts';
import { openFolderInNewTab } from './folder-open.ts';

/** 判断元素是否处于文本输入、代码编辑器或行内编辑态（此时快捷键必须让位给原生编辑）。 */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (
    target.closest(
      'input, textarea, [contenteditable="true"], [contenteditable=""], .cm-editor, [data-dsh-sft-inline-host], [data-dsh-sft-path-edit], [data-sidebar-terminal], .xterm',
    ) !== null
  ) {
    return true;
  }
  return false;
}

/** 解析当前焦点所在的文件树条目行信息。 */
export interface FocusedTreeEntry {
  readonly path: string;
  readonly kind: 'file' | 'directory';
}

/** 从 DOM 元素向上查找所属文件树条目（文件或目录行）。 */
function resolveRowFromElement(element: Element | null): FocusedTreeEntry | undefined {
  if (element === null) return undefined;
  const row = element.closest<HTMLElement>('li[data-files-path][data-files-entry]');
  if (row === null) return undefined;
  const entryPath = row.getAttribute('data-files-path');
  const entryKind = row.getAttribute('data-files-entry');
  if (entryPath === null || entryPath.trim() === '') return undefined;
  if (entryKind !== 'file' && entryKind !== 'directory') return undefined;
  return { path: entryPath, kind: entryKind };
}

/** 从文件树容器读取当前显示的根目录路径（兼容原生文件页与外部目录浏览页）。 */
function resolveTreeRootPath(container: Element | null): string | undefined {
  if (container === null) return undefined;
  const page =
    container.closest('[data-files-page]') ?? container.closest('[data-dsh-sft-dir-page]');
  if (page === null) return undefined;
  const customRoot = page.getAttribute('data-dsh-sft-dir-root');
  if (customRoot !== null && customRoot.trim() !== '') return customRoot;
  const label = page.querySelector<HTMLElement>('[data-files-path]:not([data-files-entry])');
  const title = label?.getAttribute('title');
  if (title !== null && title !== undefined && title.trim() !== '') return title;
  return undefined;
}

/** 定位文件树容器所属页面的顶部根目录路径标签（用于转发空白处右键菜单）。 */
function findRootPathTrigger(container: Element | null): HTMLElement | undefined {
  if (container === null) return undefined;
  const page =
    container.closest('[data-files-page]') ?? container.closest('[data-dsh-sft-dir-page]');
  if (page === null) return undefined;
  return page.querySelector<HTMLElement>('[data-files-path]:not([data-files-entry])') ?? undefined;
}

/**
 * 安装聚焦右侧文件树时的快捷键与 `paste` 监听器。
 * @param bridge - 宿主服务与翻译桥接。
 * @returns 清理函数。
 */
export function installFileShortcuts(bridge: FileOpsHostBridge): () => void {
  if (typeof document === 'undefined') return () => {};

  let lastFocusedEntry: FocusedTreeEntry | undefined;
  let lastTreeContainer: Element | null = null;

  const rememberFocus = (target: EventTarget | null, clearWhenBlank: boolean): void => {
    if (!(target instanceof Element)) return;
    const body = target.closest('[data-files-body]');
    if (body === null) return;
    lastTreeContainer = body;
    const row = resolveRowFromElement(target);
    if (row !== undefined) {
      lastFocusedEntry = row;
    } else if (clearWhenBlank && target.closest('[data-dsh-sft-inline-host]') === null) {
      lastFocusedEntry = undefined;
      if (body instanceof HTMLElement && document.activeElement !== body) {
        body.focus({ preventScroll: true });
      }
    }
  };

  const onFocusIn = (event: FocusEvent): void => {
    rememberFocus(event.target, false);
  };

  const onPointerDown = (event: MouseEvent): void => {
    rememberFocus(event.target, true);
  };

  const onContextMenu = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const body = target.closest('[data-files-body]');
    if (body === null) return;
    if (resolveRowFromElement(target) !== undefined) return;
    if (target.closest('[data-dsh-sft-inline-host]') !== null) return;
    const rootTrigger = findRootPathTrigger(body);
    if (rootTrigger === undefined) return;
    lastTreeContainer = body;
    lastFocusedEntry = undefined;
    event.preventDefault();
    event.stopPropagation();
    rootTrigger.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: event.clientX,
        clientY: event.clientY,
      }),
    );
  };

  const isVisibleElement = (el: Element): boolean =>
    el.getClientRects().length > 0 && el.closest('[hidden], [inert]') === null;

  const findVisibleFilesBody = (scope: ParentNode): Element | undefined => {
    for (const candidate of scope.querySelectorAll('[data-files-body]')) {
      if (isVisibleElement(candidate)) return candidate;
    }
    return undefined;
  };

  const getActiveTreeContext = ():
    | {
        readonly container: Element;
        readonly entry?: FocusedTreeEntry;
      }
    | undefined => {
    const active = document.activeElement;
    if (active instanceof Element) {
      if (active.closest('[role="dialog"]') !== null) return undefined;
      const body = active.closest('[data-files-body]');
      if (body !== null) {
        const entry = resolveRowFromElement(active) ?? lastFocusedEntry;
        return entry === undefined ? { container: body } : { container: body, entry };
      }
      const page = active.closest('[data-files-page], [data-dsh-sft-dir-page]');
      if (page !== null) {
        const bodyInPage = page.querySelector('[data-files-body]');
        if (bodyInPage !== null) {
          return lastFocusedEntry === undefined
            ? { container: bodyInPage }
            : { container: bodyInPage, entry: lastFocusedEntry };
        }
      }
      const sidebarPanel = active.closest('[data-sidebar-right-panel]');
      if (sidebarPanel !== null) {
        const visibleBody = findVisibleFilesBody(sidebarPanel);
        if (visibleBody !== undefined) {
          return { container: visibleBody };
        }
      }
    }
    if (active === document.body || active === document.documentElement || active === null) {
      if (
        lastTreeContainer !== null &&
        document.contains(lastTreeContainer) &&
        isVisibleElement(lastTreeContainer)
      ) {
        return lastFocusedEntry === undefined
          ? { container: lastTreeContainer }
          : { container: lastTreeContainer, entry: lastFocusedEntry };
      }
      const visibleBody = findVisibleFilesBody(document);
      if (visibleBody !== undefined) {
        return { container: visibleBody };
      }
    }
    return undefined;
  };

  const onClick = (event: MouseEvent): void => {
    if (!event.ctrlKey && !event.metaKey) return;
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element) || isTextEditingTarget(target)) return;
    if (target.closest('[data-dsh-sft-inline-host]') !== null) return;
    const button = target.closest('button');
    if (button === null) return;
    const row = button.closest<HTMLElement>('li[data-files-entry="directory"][data-files-path]');
    if (row === null || button.closest('li[data-files-entry]') !== row) return;
    const folderPath = row.getAttribute('data-files-path');
    if (folderPath === null || folderPath.trim() === '') return;

    event.preventDefault();
    event.stopPropagation();
    const sessionFromDom = row
      .closest('[data-sidebar-right-session]')
      ?.getAttribute('data-sidebar-right-session')
      ?.trim();
    const sessionId =
      sessionFromDom !== undefined && sessionFromDom !== ''
        ? sessionFromDom
        : bridge.getSidebarRight()?.mounted?.getSnapshot?.();
    void openFolderInNewTab(bridge, sessionId, folderPath);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (isTextEditingTarget(event.target) || isTextEditingTarget(document.activeElement)) return;
    const treeCtx = getActiveTreeContext();
    if (treeCtx === undefined) return;

    const sessionId = bridge.getSidebarRight()?.mounted?.getSnapshot?.();
    const cwd = bridge.getSessionCwd(sessionId);
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (!mod && !event.altKey && !event.shiftKey && event.key === 'F2') {
      if (treeCtx.entry === undefined || isWorkspaceRootPath(treeCtx.entry.path, cwd)) return;
      event.preventDefault();
      event.stopPropagation();
      triggerEntryRename(bridge, sessionId, treeCtx.entry.path, treeCtx.entry.kind);
      return;
    }

    if (!mod && !event.altKey && !event.shiftKey && event.key === 'Delete') {
      if (treeCtx.entry === undefined || isWorkspaceRootPath(treeCtx.entry.path, cwd)) return;
      event.preventDefault();
      event.stopPropagation();
      triggerEntryDelete(bridge, sessionId, treeCtx.entry.path, treeCtx.entry.kind);
      return;
    }

    if (mod && !event.altKey && !event.shiftKey && key === 'c') {
      // 若用户选中了页面文本，不抢占文本复制
      const selected = window.getSelection?.()?.toString() ?? '';
      if (selected !== '') return;
      if (treeCtx.entry === undefined || isWorkspaceRootPath(treeCtx.entry.path, cwd)) return;
      event.preventDefault();
      event.stopPropagation();
      triggerEntryCopy(bridge, sessionId, treeCtx.entry.path);
    }
  };

  const onPaste = (event: ClipboardEvent): void => {
    if (isTextEditingTarget(event.target) || isTextEditingTarget(document.activeElement)) return;
    const treeCtx = getActiveTreeContext();
    if (treeCtx === undefined) return;

    const sessionId = bridge.getSidebarRight()?.mounted?.getSnapshot?.();
    const cwd = bridge.getSessionCwd(sessionId);
    const targetDir =
      treeCtx.entry !== undefined
        ? treeCtx.entry.kind === 'directory'
          ? treeCtx.entry.path
          : parentDirectoryOf(treeCtx.entry.path)
        : (resolveTreeRootPath(treeCtx.container) ?? cwd);
    if (targetDir === undefined || targetDir.trim() === '') return;

    event.preventDefault();
    event.stopPropagation();
    const dt = event.clipboardData;
    void (async () => {
      const uploaded = await extractUploadFilesFromDataTransfer(dt);
      await executePasteIntoDirectory(bridge, sessionId, targetDir, uploaded);
    })();
  };

  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('paste', onPaste, true);

  return () => {
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('paste', onPaste, true);
    lastFocusedEntry = undefined;
    lastTreeContainer = null;
  };
}
