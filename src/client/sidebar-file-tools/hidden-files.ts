/**
 * 隐藏项默认显示与隐藏文件夹透明度控制：
 * 优先通过宿主 `sidebar.right.pane.tab` 注册项调用 `setSearchPreferences` 无闪烁开启 `showHidden`，
 * 宿主内部结构不匹配时安全降级为写入 `localStorage` 与可见开关同步，并仅对隐藏文件夹自身应用 `0.55` 透明度。
 */

/** 宿主文件页工作区搜索偏好的 localStorage 键。 */
export const HOST_SEARCH_PREFERENCES_KEY = 'dsh.sidebar-files.workspace-search.v1';

/** 本插件记录用户手动关闭隐藏项工作区的 localStorage 键。 */
export const MANUAL_HIDDEN_OFF_KEY = 'dsh.practical-tools.sft.manual-hidden-off.v1';

/** 注入隐藏文件夹透明度样式的 `<style>` 元素 id。 */
export const HIDDEN_DIR_STYLE_ID = 'dsh-sft-hidden-dir-style';

/** 标记隐藏文件夹 `<li>` 的 DOM 属性名。 */
export const HIDDEN_DIR_ATTR = 'data-dsh-sft-hidden-dir';

/** 宿主右侧栏容器选择器。 */
const RIGHTBAR_SELECTOR = '[data-rightbar-col]';

/** 宿主文件页在 `sidebar.right.pane.tab` 槽位中的注册键。 */
const HOST_FILES_TAB_KEY = '@deepseek-ai/dsh-client-ui-sidebar-files';

/** 隐藏文件夹默认透明度样式规则，仅作用于目录行自身 `> div`，不波及嵌套子目录。 */
export const HIDDEN_DIR_STYLE_CSS = [
  `li[data-files-entry="directory"][${HIDDEN_DIR_ATTR}="true"] > div {`,
  '  opacity: 0.55;',
  '  transition: opacity 120ms ease;',
  '}',
  `li[data-files-entry="directory"][${HIDDEN_DIR_ATTR}="true"] > div:hover,`,
  `li[data-files-entry="directory"][${HIDDEN_DIR_ATTR}="true"] > div:focus-within,`,
  `li[data-files-entry="directory"][${HIDDEN_DIR_ATTR}="true"] > div:has(> button[aria-current="true"]) {`,
  '  opacity: 1;',
  '}',
].join('\n');

/** 最小 Storage 读取接口，便于单测注入内存实现。 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 宿主 `ctx.slots.entries` 最小接口，用于探测 `ui-sidebar-files` 偏好桥接。 */
export interface SlotsEntriesLike {
  entries?(slotName: string): readonly unknown[];
}

/** 宿主内存搜索偏好桥接接口。 */
export interface HostSearchPreferencesBridge {
  setShowHidden(cwd: string, showHidden: boolean): boolean;
  getShowHidden?(cwd: string): boolean | undefined;
}

/** 规范化工作区根路径键，与宿主 `dsh-client-ui-sidebar-files` 保持一致。 */
export function workspaceKey(cwd: string): string {
  const trimmed = cwd.replace(/[/\\]+$/, '');
  if (trimmed === '') return cwd.slice(0, 1);
  if (/^[A-Za-z]:$/.test(trimmed) && cwd.length > trimmed.length) return cwd.slice(0, 3);
  return trimmed;
}

/** 判断文件树目录路径末段是否为以 `.` 开头的隐藏文件夹。 */
export function isHiddenFolderPath(entryPath: string): boolean {
  const trimmed = entryPath.replace(/[/\\]+$/, '');
  if (trimmed === '') return false;
  const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const name = slash === -1 ? trimmed : trimmed.slice(slash + 1);
  return name.startsWith('.') && name !== '.' && name !== '..';
}

/** 从存储读取用户手动关闭过隐藏项的工作区键集合。 */
export function readManualHiddenOff(storage: StorageLike | undefined): Set<string> {
  if (storage === undefined) return new Set();
  try {
    const raw = storage.getItem(MANUAL_HIDDEN_OFF_KEY);
    if (raw === null) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((item): item is string => typeof item === 'string' && item !== ''),
    );
  } catch {
    return new Set();
  }
}

/** 将用户手动关闭隐藏项的工作区键集合写回存储。 */
export function writeManualHiddenOff(
  storage: StorageLike | undefined,
  keys: ReadonlySet<string>,
): void {
  if (storage === undefined) return;
  try {
    storage.setItem(MANUAL_HIDDEN_OFF_KEY, JSON.stringify([...keys].sort()));
  } catch {
    // 忽略浏览器隐私模式等存储配额错误
  }
}

/** 把单个工作区标记为手动关闭或恢复自动开启。 */
export function recordManualHiddenToggle(
  storage: StorageLike | undefined,
  cwd: string,
  nextShowHidden: boolean,
): void {
  const key = workspaceKey(cwd);
  if (key === '') return;
  const manualOff = readManualHiddenOff(storage);
  if (nextShowHidden) manualOff.delete(key);
  else manualOff.add(key);
  writeManualHiddenOff(storage, manualOff);
}

/** 读取宿主偏好对象，格式异常时安全回落为空对象。 */
function readHostSearchPreferences(storage: StorageLike): Record<string, Record<string, unknown>> {
  try {
    const raw = storage.getItem(HOST_SEARCH_PREFERENCES_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
        result[k] = { ...(v as Record<string, unknown>) };
      }
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * 为尚未手动关闭的工作区预置宿主 `showHidden: true` 偏好到 `localStorage`。
 * 保留已存在于存储中的其他搜索规则与 `.gitignore` 偏好。
 */
export function seedWorkspaceShowHidden(
  storage: StorageLike | undefined,
  cwds: readonly string[],
): number {
  if (storage === undefined || cwds.length === 0) return 0;
  const manualOff = readManualHiddenOff(storage);
  const prefs = readHostSearchPreferences(storage);
  let changed = 0;
  for (const cwd of cwds) {
    if (cwd.trim() === '') continue;
    const key = workspaceKey(cwd);
    if (key === '' || manualOff.has(key)) continue;
    const existing = prefs[key];
    if (existing?.showHidden === true) continue;
    prefs[key] = { ...(existing ?? {}), showHidden: true };
    changed += 1;
  }
  if (changed > 0) {
    try {
      storage.setItem(HOST_SEARCH_PREFERENCES_KEY, JSON.stringify(prefs));
    } catch {
      return 0;
    }
  }
  return changed;
}

/**
 * 通过公开的 `ctx.slots.entries('sidebar.right.pane.tab')` 探测宿主 `ui-sidebar-files` 偏好桥接。
 * 若宿主内部注册结构不匹配或调用异常则返回 undefined，由调用方安全降级。
 */
export function resolveHostSearchPreferencesBridge(
  slots: SlotsEntriesLike | undefined,
): HostSearchPreferencesBridge | undefined {
  if (slots === undefined || typeof slots.entries !== 'function') return undefined;
  let entries: readonly unknown[];
  try {
    entries = slots.entries('sidebar.right.pane.tab');
  } catch {
    return undefined;
  }
  if (!Array.isArray(entries) || entries.length === 0) return undefined;

  const candidates = [
    ...entries.filter(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        (item as { key?: unknown }).key === HOST_FILES_TAB_KEY,
    ),
    ...entries.filter(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        (item as { key?: unknown }).key !== HOST_FILES_TAB_KEY,
    ),
  ];

  for (const candidate of candidates) {
    const entry = candidate as {
      readonly store?: { readonly create?: (scopeKey?: string) => { readonly actions?: unknown } };
      readonly inject?: (scopeKey: string, actions: unknown) => unknown;
    };
    if (typeof entry.store?.create !== 'function' || typeof entry.inject !== 'function') continue;
    try {
      const probeScope = '__dsh_sft_pref_probe__';
      const instance = entry.store.create(probeScope);
      if (instance === undefined || instance === null || instance.actions === undefined) continue;
      const face = entry.inject(probeScope, instance.actions) as
        | {
            readonly setSearchPreferences?: (
              cwd: string,
              patch: { readonly showHidden: boolean },
            ) => void;
            readonly keyedHooks?: {
              readonly searchPreferences?: (cwd: string) => {
                readonly getSnapshot?: () => { readonly showHidden?: unknown };
              };
            };
          }
        | undefined;
      if (typeof face?.setSearchPreferences !== 'function') continue;
      const setSearchPreferences = face.setSearchPreferences;
      const readPref = face.keyedHooks?.searchPreferences;
      return {
        setShowHidden: (cwd, showHidden) => {
          try {
            setSearchPreferences(cwd, { showHidden });
            return true;
          } catch {
            return false;
          }
        },
        getShowHidden:
          typeof readPref === 'function'
            ? (cwd) => {
                try {
                  const value = readPref(cwd)?.getSnapshot?.()?.showHidden;
                  return typeof value === 'boolean' ? value : undefined;
                } catch {
                  return undefined;
                }
              }
            : undefined,
      };
    } catch {
      // 当前注册项不匹配或调用异常，继续检查下一项
    }
  }
  return undefined;
}

/** 为单个目录条目同步 `data-dsh-sft-hidden-dir` 标记。 */
function syncHiddenDirMarkForEntry(node: Element): void {
  const entryPath = node.getAttribute('data-files-path') ?? '';
  if (isHiddenFolderPath(entryPath)) {
    if (node.getAttribute(HIDDEN_DIR_ATTR) !== 'true') {
      node.setAttribute(HIDDEN_DIR_ATTR, 'true');
    }
  } else if (node.hasAttribute(HIDDEN_DIR_ATTR)) {
    node.removeAttribute(HIDDEN_DIR_ATTR);
  }
}

/** 扫描容器内全部目录条目并同步 `data-dsh-sft-hidden-dir` 标记。 */
export function syncHiddenDirMarks(root: ParentNode): void {
  if (
    typeof Element !== 'undefined' &&
    root instanceof Element &&
    root.matches('li[data-files-entry="directory"][data-files-path]')
  ) {
    syncHiddenDirMarkForEntry(root);
  }
  const dirs = root.querySelectorAll('li[data-files-entry="directory"][data-files-path]');
  for (const node of dirs) {
    syncHiddenDirMarkForEntry(node);
  }
}

/** 从 DOM 节点向上查找其所属右侧文件页或预览树的工作区根路径。 */
function resolveWorkspaceFromNode(
  node: Element,
  fallbackCwds: () => readonly string[],
): string | undefined {
  const page = node.closest('[data-files-page]');
  if (page !== null) {
    const pathEl = page.querySelector('[data-files-path]');
    const fromPage = pathEl?.getAttribute('title') || pathEl?.textContent?.trim();
    if (fromPage) return fromPage;
  }
  const nav = node.closest('[data-files-navigator-mode]');
  if (nav !== null) {
    const firstEntry = nav.querySelector('li[data-files-path]');
    const entryPath = firstEntry?.getAttribute('data-files-path');
    if (entryPath) {
      const slash = Math.max(entryPath.lastIndexOf('/'), entryPath.lastIndexOf('\\'));
      if (slash > 0) return entryPath.slice(0, slash);
    }
  }
  const cwds = fallbackCwds();
  return cwds[0];
}

/** 安装隐藏项默认显示与隐藏文件夹透明度控制的可选参数。 */
export interface InstallHiddenFilesOptions {
  readonly getKnownCwds?: () => readonly string[];
  readonly subscribeCwds?: (onChange: () => void) => () => void;
  readonly slots?: SlotsEntriesLike | undefined;
  readonly preferencesBridge?: HostSearchPreferencesBridge | undefined;
  readonly storage?: StorageLike | undefined;
}

/**
 * 安装隐藏项默认显示、手动关闭记忆与隐藏文件夹透明度样式。
 * 观察范围仅收敛至右侧栏容器 `[data-rightbar-col]`，不挂在 `document.body` 监听全页变动。
 */
export function installHiddenFilesEnhancement(options: InstallHiddenFilesOptions = {}): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const getKnownCwds = options.getKnownCwds ?? (() => []);

  let bridge = options.preferencesBridge ?? resolveHostSearchPreferencesBridge(options.slots);
  const ensureBridge = (): HostSearchPreferencesBridge | undefined => {
    if (bridge === undefined && options.slots !== undefined) {
      bridge = resolveHostSearchPreferencesBridge(options.slots);
    }
    return bridge;
  };

  // 1. 注入隐藏文件夹透明度样式表
  let style = document.getElementById(HIDDEN_DIR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement('style');
    style.id = HIDDEN_DIR_STYLE_ID;
    document.head?.appendChild(style);
  }
  style.textContent = HIDDEN_DIR_STYLE_CSS;

  let programmaticClick = false;
  const clickedButtons = new WeakSet<Element>();

  /** 对未手动关闭的工作区优先通过宿主内存桥接开启 showHidden，失败时降级写入 localStorage。 */
  const applyDefaultShowHidden = (cwds: readonly string[]): void => {
    if (cwds.length === 0) return;
    const manualOff = readManualHiddenOff(storage);
    const activeBridge = ensureBridge();
    const fallbackCwds: string[] = [];

    for (const cwd of cwds) {
      if (cwd.trim() === '') continue;
      const key = workspaceKey(cwd);
      if (key === '' || manualOff.has(key)) continue;
      if (activeBridge !== undefined) {
        if (activeBridge.getShowHidden?.(cwd) === true) continue;
        if (activeBridge.setShowHidden(cwd, true)) continue;
      }
      fallbackCwds.push(cwd);
    }
    if (fallbackCwds.length > 0) {
      seedWorkspaceShowHidden(storage, fallbackCwds);
    }
  };

  /** 收集当前范围与已知工作区并同步默认偏好；降级模式下仅同步已可见的眼睛按钮，绝不模拟展开搜索栏。 */
  const syncLiveControls = (scope: ParentNode = document): void => {
    const manualOff = readManualHiddenOff(storage);
    const cwds = new Set<string>(getKnownCwds());

    const pages = scope.querySelectorAll('[data-files-page]');
    for (const page of pages) {
      const pathEl = page.querySelector('[data-files-path]');
      const rootPath = pathEl?.getAttribute('title') || pathEl?.textContent?.trim();
      if (rootPath) cwds.add(rootPath);
    }
    applyDefaultShowHidden([...cwds]);

    // 仅在宿主桥接不可用时对已展开搜索栏中的可见眼睛按钮执行同步
    if (ensureBridge() !== undefined) return;
    const buttons = scope.querySelectorAll(
      'button[data-files-show-hidden][aria-pressed="false"]',
    );
    for (const button of buttons) {
      if (clickedButtons.has(button)) continue;
      const cwd = resolveWorkspaceFromNode(button, getKnownCwds);
      const key = cwd === undefined ? '' : workspaceKey(cwd);
      if (key !== '' && manualOff.has(key)) continue;
      clickedButtons.add(button);
      programmaticClick = true;
      try {
        (button as HTMLButtonElement).click();
      } finally {
        programmaticClick = false;
      }
    }
  };

  /** 捕获用户对眼睛图标的真实点击，维护单工作区手动关闭记忆。 */
  const onDocumentClick = (event: MouseEvent): void => {
    if (programmaticClick) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button[data-files-show-hidden]');
    if (button === null) return;
    const cwd = resolveWorkspaceFromNode(button, getKnownCwds);
    if (cwd === undefined) return;
    const wasOn = button.getAttribute('aria-pressed') === 'true';
    recordManualHiddenToggle(storage, cwd, !wasOn);
  };

  document.addEventListener('click', onDocumentClick, true);

  const unsubscribeCwds = options.subscribeCwds?.(() => {
    applyDefaultShowHidden(getKnownCwds());
  });

  const initialRightbar =
    typeof document.querySelector === 'function'
      ? document.querySelector(RIGHTBAR_SELECTOR)
      : null;
  const initialScope: ParentNode = initialRightbar ?? document;
  syncHiddenDirMarks(initialScope);
  syncLiveControls(initialScope);

  let rightbarObserver: MutationObserver | undefined;
  let attachObserver: MutationObserver | undefined;
  let observedRightbar: Element | null = null;

  if (typeof MutationObserver !== 'undefined') {
    let scheduled = false;
    let needsControlsSync = false;
    const pendingMarkRoots = new Set<Element>();

    const isRelevantElement = (el: Element): boolean => {
      if (
        el.matches(
          '[data-files-page], li[data-files-entry="directory"][data-files-path], button[data-files-show-hidden], [data-files-path]',
        )
      ) {
        return true;
      }
      return (
        el.querySelector(
          '[data-files-page], li[data-files-entry="directory"][data-files-path], button[data-files-show-hidden]',
        ) !== null
      );
    };

    const scheduleFlush = (): void => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (pendingMarkRoots.size > 0) {
          const roots = [...pendingMarkRoots];
          pendingMarkRoots.clear();
          for (const root of roots) {
            if (root.isConnected) syncHiddenDirMarks(root);
          }
        }
        if (needsControlsSync) {
          needsControlsSync = false;
          syncLiveControls(observedRightbar ?? document);
        }
      });
    };

    rightbarObserver = new MutationObserver((records) => {
      let anyRelevant = false;
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.attributeName === HIDDEN_DIR_ATTR) continue;
          const target = record.target;
          if (!(target instanceof Element)) continue;
          if (target.matches('li[data-files-entry="directory"][data-files-path]')) {
            pendingMarkRoots.add(target);
            anyRelevant = true;
          } else if (
            target.matches('button[data-files-show-hidden], [data-files-page] [data-files-path]')
          ) {
            needsControlsSync = true;
            anyRelevant = true;
          }
          continue;
        }
        if (record.type !== 'childList') continue;
        for (const node of record.addedNodes) {
          if (!(node instanceof Element) || !isRelevantElement(node)) continue;
          pendingMarkRoots.add(node);
          needsControlsSync = true;
          anyRelevant = true;
        }
      }
      if (anyRelevant) scheduleFlush();
    });

    const bindRightbar = (rightbar: Element): void => {
      if (observedRightbar === rightbar) return;
      rightbarObserver?.disconnect();
      observedRightbar = rightbar;
      rightbarObserver?.observe(rightbar, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-files-path', 'aria-pressed'],
      });
      syncHiddenDirMarks(rightbar);
      syncLiveControls(rightbar);
    };

    if (initialRightbar !== null) {
      bindRightbar(initialRightbar);
    } else if (document.body !== null && typeof document.querySelector === 'function') {
      // 右侧栏尚未挂载时仅等待其出现，一旦绑定立即停止监听 document.body
      attachObserver = new MutationObserver(() => {
        const found = document.querySelector(RIGHTBAR_SELECTOR);
        if (found === null) return;
        attachObserver?.disconnect();
        attachObserver = undefined;
        bindRightbar(found);
      });
      attachObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  return () => {
    unsubscribeCwds?.();
    attachObserver?.disconnect();
    rightbarObserver?.disconnect();
    document.removeEventListener('click', onDocumentClick, true);
    const activeStyle = document.getElementById(HIDDEN_DIR_STYLE_ID);
    activeStyle?.remove();
    const marked = document.querySelectorAll(`[${HIDDEN_DIR_ATTR}]`);
    for (const el of marked) el.removeAttribute(HIDDEN_DIR_ATTR);
  };
}
