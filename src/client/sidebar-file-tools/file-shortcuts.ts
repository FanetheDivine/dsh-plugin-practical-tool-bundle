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

/** 文件树搜索快捷键按键判定入参。 */
export interface FileSearchShortcutKeyInput {
  readonly key: string;
  readonly code?: string | undefined;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly isComposing?: boolean | undefined;
  readonly isMac: boolean;
}

/** 文件树搜索快捷键目标上下文特征标记。 */
export interface FileSearchTargetFlags {
  readonly inDialog: boolean;
  readonly inEditor: boolean;
  readonly inTerminal: boolean;
  readonly inInlineTreeInput: boolean;
  readonly inTextInput: boolean;
  readonly inFilePage: boolean;
  readonly inFilePagePathBar: boolean;
  readonly inFilePageSearchInput: boolean;
  readonly inRightSidebarPanel: boolean;
  readonly isDocumentRootFocus: boolean;
  readonly lastPointerInFilePage: boolean;
}

/** 文件树搜索快捷键处置动作。 */
export type FileSearchTargetDisposition =
  | 'ignore'
  | 'open-in-page'
  | 'blur-path-and-open'
  | 'focus-existing-search'
  | 'open-in-panel'
  | 'open-in-last-page';

/** 判断按键是否匹配当前平台的文件树搜索快捷键（macOS 为 Cmd+F，其他平台为 Ctrl+F）。 */
export function isFileSearchShortcut(input: FileSearchShortcutKeyInput): boolean {
  if (input.isComposing === true) return false;
  if (input.altKey || input.shiftKey) return false;
  const primaryMatch = input.isMac
    ? input.metaKey && !input.ctrlKey
    : input.ctrlKey && !input.metaKey;
  if (!primaryMatch) return false;
  return input.code === 'KeyF' || input.key.toLowerCase() === 'f';
}

/** 根据焦点与最近交互上下文决定是否由文件树接管 Ctrl/Cmd+F，隔离编辑器、终端、弹窗与对话区。 */
export function classifyFileSearchShortcutTarget(
  flags: FileSearchTargetFlags,
): FileSearchTargetDisposition {
  if (flags.inDialog || flags.inEditor || flags.inTerminal || flags.inInlineTreeInput) {
    return 'ignore';
  }
  if (flags.inFilePageSearchInput) return 'focus-existing-search';
  if (flags.inFilePagePathBar) return 'blur-path-and-open';
  if (flags.inTextInput) return 'ignore';
  if (flags.inFilePage) return 'open-in-page';
  if (flags.inRightSidebarPanel) return 'open-in-panel';
  if (flags.isDocumentRootFocus && flags.lastPointerInFilePage) return 'open-in-last-page';
  return 'ignore';
}

/** 判断当前浏览器运行平台是否为 macOS。 */
function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as { readonly userAgentData?: { readonly platform?: string } }).userAgentData
      ?.platform ??
    navigator.platform ??
    navigator.userAgent ??
    '';
  return /mac/i.test(platform);
}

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
  let lastInteractedFilePage: Element | null = null;

  const isVisibleElement = (el: Element): boolean =>
    el.getClientRects().length > 0 && el.closest('[hidden], [inert]') === null;

  const findVisibleFilesBody = (scope: ParentNode): Element | undefined => {
    for (const candidate of scope.querySelectorAll('[data-files-body]')) {
      if (isVisibleElement(candidate)) return candidate;
    }
    return undefined;
  };

  const findVisibleFilePage = (scope: ParentNode): Element | undefined => {
    for (const candidate of scope.querySelectorAll('[data-files-page], [data-dsh-sft-dir-page]')) {
      if (isVisibleElement(candidate)) return candidate;
    }
    return undefined;
  };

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
    if (event.target instanceof Element) {
      const page = event.target.closest('[data-files-page], [data-dsh-sft-dir-page]');
      if (page !== null && isVisibleElement(page)) {
        lastInteractedFilePage = page;
      }
    }
  };

  const onPointerDown = (event: MouseEvent): void => {
    rememberFocus(event.target, true);
    if (!(event.target instanceof Element)) {
      lastInteractedFilePage = null;
      return;
    }
    const directPage = event.target.closest('[data-files-page], [data-dsh-sft-dir-page]');
    if (directPage !== null) {
      lastInteractedFilePage = directPage;
      return;
    }
    const panel = event.target.closest('[data-sidebar-right-panel]');
    if (panel !== null) {
      lastInteractedFilePage = findVisibleFilePage(panel) ?? null;
      return;
    }
    // 指针交互落在主对话区、左侧栏等非文件页区域时清空记录，不抢占浏览器默认 Ctrl+F
    lastInteractedFilePage = null;
  };

  /** 聚焦并选中目标文件页的搜索输入框；若搜索栏处于收起态，先点击其搜索切换按钮展开。 */
  const openFilePageSearch = (page: Element): boolean => {
    const focusSearch = (): boolean => {
      const input = page.querySelector<HTMLInputElement>('input[data-files-search]');
      if (input === null || !isVisibleElement(input)) return false;
      input.focus();
      if (input.value !== '') input.select();
      return true;
    };

    if (focusSearch()) return true;

    const toggle = page.querySelector<HTMLButtonElement>('button[data-files-search-toggle]');
    if (toggle === null || !isVisibleElement(toggle)) return false;
    toggle.click();
    // 原生 FilesBody 与插件 DirBrowserTab 均在提交渲染后挂载搜索输入框，微任务与帧回调各补一次聚焦全选
    queueMicrotask(() => {
      if (!focusSearch() && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          focusSearch();
        });
      }
    });
    return true;
  };

  /** 从 DOM 元素采集文件树搜索快捷键作用域特征。 */
  const collectSearchTargetFlags = (el: Element | null): FileSearchTargetFlags => {
    const isDocumentRootFocus =
      el === null || el === document.body || el === document.documentElement;
    const lastPointerInFilePage =
      lastInteractedFilePage !== null &&
      document.contains(lastInteractedFilePage) &&
      isVisibleElement(lastInteractedFilePage);
    if (el === null || isDocumentRootFocus) {
      return {
        inDialog: false,
        inEditor: false,
        inTerminal: false,
        inInlineTreeInput: false,
        inTextInput: false,
        inFilePage: false,
        inFilePagePathBar: false,
        inFilePageSearchInput: false,
        inRightSidebarPanel: false,
        isDocumentRootFocus: true,
        lastPointerInFilePage,
      };
    }
    const page = el.closest('[data-files-page], [data-dsh-sft-dir-page]');
    const inFilePage = page !== null && isVisibleElement(page);
    const tag = el.tagName.toLowerCase();
    const isPlainInput =
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      (el instanceof HTMLElement && el.isContentEditable) ||
      el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !==
        null;
    return {
      inDialog: el.closest('[role="dialog"]') !== null,
      inEditor: el.closest('.cm-editor, [data-code-preview]') !== null,
      inTerminal: el.closest('[data-sidebar-terminal], .xterm') !== null,
      inInlineTreeInput: el.closest('[data-dsh-sft-inline-host]') !== null,
      inTextInput: isPlainInput,
      inFilePage,
      inFilePagePathBar: inFilePage && el.closest('[data-dsh-sft-path-edit]') !== null,
      inFilePageSearchInput: inFilePage && el.closest('input[data-files-search]') !== null,
      inRightSidebarPanel: el.closest('[data-sidebar-right-panel]') !== null,
      isDocumentRootFocus: false,
      lastPointerInFilePage,
    };
  };

  /** 尝试在原生文件 Tab 或插件文件夹 Tab 上下文内响应 Ctrl/Cmd+F 打开搜索。 */
  const tryHandleFileSearchShortcut = (event: KeyboardEvent): boolean => {
    if (
      !isFileSearchShortcut({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        isComposing: event.isComposing,
        isMac: isMacPlatform(),
      })
    ) {
      return false;
    }

    const activeEl =
      document.activeElement instanceof Element
        ? document.activeElement
        : event.target instanceof Element
          ? event.target
          : null;
    const disposition = classifyFileSearchShortcutTarget(collectSearchTargetFlags(activeEl));
    if (disposition === 'ignore') return false;

    let targetPage: Element | undefined;
    if (
      disposition === 'open-in-page' ||
      disposition === 'blur-path-and-open' ||
      disposition === 'focus-existing-search'
    ) {
      targetPage = activeEl?.closest('[data-files-page], [data-dsh-sft-dir-page]') ?? undefined;
    } else if (disposition === 'open-in-panel') {
      const panel = activeEl?.closest('[data-sidebar-right-panel]');
      targetPage = panel !== null && panel !== undefined ? findVisibleFilePage(panel) : undefined;
    } else if (disposition === 'open-in-last-page') {
      targetPage = lastInteractedFilePage ?? undefined;
    }

    if (targetPage === undefined || !isVisibleElement(targetPage)) return false;

    if (disposition === 'blur-path-and-open' && activeEl instanceof HTMLElement) {
      activeEl.blur();
    }

    const opened = openFilePageSearch(targetPage);
    if (!opened) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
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
    if (tryHandleFileSearchShortcut(event)) return;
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
    lastInteractedFilePage = null;
  };
}
