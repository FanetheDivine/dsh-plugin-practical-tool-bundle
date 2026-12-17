/**
 * 隐藏项默认显示与隐藏文件夹透明度控制：
 * 为未手动关闭过隐藏项的工作区默认开启 `showHidden`，尊重单工作区手动关闭，
 * 并仅对以 `.` 开头的隐藏文件夹行应用 `0.55` 透明度样式（悬停/选中恢复 `1.0`）。
 */

/** 宿主文件页工作区搜索偏好的 localStorage 键。 */
export const HOST_SEARCH_PREFERENCES_KEY = 'dsh.sidebar-files.workspace-search.v1';

/** 本插件记录用户手动关闭隐藏项工作区的 localStorage 键。 */
export const MANUAL_HIDDEN_OFF_KEY = 'dsh.practical-tools.sft.manual-hidden-off.v1';

/** 注入隐藏文件夹透明度样式的 `<style>` 元素 id。 */
export const HIDDEN_DIR_STYLE_ID = 'dsh-sft-hidden-dir-style';

/** 标记隐藏文件夹 `<li>` 的 DOM 属性名。 */
export const HIDDEN_DIR_ATTR = 'data-dsh-sft-hidden-dir';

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

/**
 * 规范化工作区根路径键，与宿主 `dsh-client-ui-sidebar-files` 保持一致。
 * @param cwd - 工作区根目录绝对路径。
 */
export function workspaceKey(cwd: string): string {
  const trimmed = cwd.replace(/[/\\]+$/, '');
  if (trimmed === '') return cwd.slice(0, 1);
  if (/^[A-Za-z]:$/.test(trimmed) && cwd.length > trimmed.length) return cwd.slice(0, 3);
  return trimmed;
}

/**
 * 判断文件树目录路径末段是否为以 `.` 开头的隐藏文件夹。
 * @param entryPath - 文件树条目的路径属性。
 */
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
 * 为尚未手动关闭的工作区预置宿主 `showHidden: true` 偏好。
 * 保留已存在于存储中的其他搜索规则与 `.gitignore` 偏好。
 * @param storage - 浏览器 `localStorage`。
 * @param cwds - 待预置的工作区根路径列表。
 * @returns 实际写入发生变更的键数量。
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
  readonly storage?: StorageLike | undefined;
}

/**
 * 安装隐藏项默认显示、手动关闭记忆与隐藏文件夹透明度样式。
 * @param options - 可选的工作区列表读取器与存储实现。
 * @returns 彻底卸载样式、属性与全部监听器的清理函数。
 */
export function installHiddenFilesEnhancement(options: InstallHiddenFilesOptions = {}): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const getKnownCwds = options.getKnownCwds ?? (() => []);

  // 1. 注入隐藏文件夹透明度样式表
  let style = document.getElementById(HIDDEN_DIR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement('style');
    style.id = HIDDEN_DIR_STYLE_ID;
    document.head?.appendChild(style);
  }
  style.textContent = HIDDEN_DIR_STYLE_CSS;

  // 2. 预置已知工作区的 localStorage 偏好
  seedWorkspaceShowHidden(storage, getKnownCwds());

  let programmaticClick = false;
  const autoExpandedKeys = new Set<string>();
  const clickedButtons = new WeakSet<Element>();

  /** 在不误判为手动点击的前提下同步已挂载的显示隐藏项按钮。 */
  const syncLiveControls = (): void => {
    const manualOff = readManualHiddenOff(storage);
    const cwds = new Set<string>(getKnownCwds());

    // 收集页面中已出现的文件页根路径并预置 localStorage
    const pages = document.querySelectorAll('[data-files-page]');
    for (const page of pages) {
      const pathEl = page.querySelector('[data-files-path]');
      const rootPath = pathEl?.getAttribute('title') || pathEl?.textContent?.trim();
      if (rootPath) cwds.add(rootPath);
    }
    seedWorkspaceShowHidden(storage, [...cwds]);

    // 同步可见的眼睛按钮
    const buttons = document.querySelectorAll(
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

    // 处理搜索栏默认折叠但宿主内存尚未开启 showHidden 的文件页
    for (const page of pages) {
      const pathEl = page.querySelector('[data-files-path]');
      const rootPath = pathEl?.getAttribute('title') || pathEl?.textContent?.trim();
      if (!rootPath) continue;
      const key = workspaceKey(rootPath);
      if (key === '' || manualOff.has(key) || autoExpandedKeys.has(key)) continue;
      const hasShowHiddenBtn = page.querySelector('button[data-files-show-hidden]') !== null;
      if (hasShowHiddenBtn) {
        autoExpandedKeys.add(key);
        continue;
      }
      // 若树中已有隐藏条目，说明宿主内存已处于 showHidden=true，无需同步
      const entries = page.querySelectorAll('li[data-files-path]');
      if (entries.length === 0 && page.querySelector('[data-files-row="hidden-only"]') === null) {
        continue;
      }
      let hasVisibleHidden = false;
      for (const item of entries) {
        if (isHiddenFolderPath(item.getAttribute('data-files-path') ?? '')) {
          hasVisibleHidden = true;
          break;
        }
      }
      if (hasVisibleHidden) {
        autoExpandedKeys.add(key);
        continue;
      }
      const toggle = page.querySelector<HTMLButtonElement>('button[data-files-search-toggle]');
      if (toggle === null) continue;
      autoExpandedKeys.add(key);
      const prevFocus =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      programmaticClick = true;
      try {
        toggle.click();
      } finally {
        programmaticClick = false;
      }
      setTimeout(() => {
        const eye = page.querySelector<HTMLButtonElement>(
          'button[data-files-show-hidden][aria-pressed="false"]',
        );
        if (eye !== null) {
          clickedButtons.add(eye);
          programmaticClick = true;
          try {
            eye.click();
          } finally {
            programmaticClick = false;
          }
        }
        const closeToggle = page.querySelector<HTMLButtonElement>(
          'button[data-files-search-toggle]',
        );
        if (closeToggle !== null && page.querySelector('button[data-files-show-hidden]') !== null) {
          programmaticClick = true;
          try {
            closeToggle.click();
          } finally {
            programmaticClick = false;
          }
        }
        prevFocus?.focus();
      }, 0);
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

  const syncAll = (): void => {
    syncHiddenDirMarks(document);
    syncLiveControls();
  };

  syncAll();

  let observer: MutationObserver | undefined;
  if (typeof MutationObserver !== 'undefined' && document.body !== null) {
    let scheduled = false;
    let needsControlsSync = false;
    const pendingMarkRoots = new Set<Element>();

    const isRelevantElement = (el: Element): boolean => {
      if (el.hasAttribute('data-dsh-sft-mention')) return false;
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

    observer = new MutationObserver((records) => {
      let anyRelevant = false;
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.attributeName === HIDDEN_DIR_ATTR) continue;
          const target = record.target;
          if (!(target instanceof Element)) continue;
          if (target.hasAttribute('data-dsh-sft-mention')) continue;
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
          if (!(node instanceof Element) || node.hasAttribute('data-dsh-sft-mention')) continue;
          if (!isRelevantElement(node)) continue;
          pendingMarkRoots.add(node);
          needsControlsSync = true;
          anyRelevant = true;
        }
      }
      if (!anyRelevant || scheduled) return;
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
          syncLiveControls();
        }
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-files-path', 'aria-pressed'],
    });
  }

  return () => {
    observer?.disconnect();
    document.removeEventListener('click', onDocumentClick, true);
    const activeStyle = document.getElementById(HIDDEN_DIR_STYLE_ID);
    activeStyle?.remove();
    const marked = document.querySelectorAll(`[${HIDDEN_DIR_ATTR}]`);
    for (const el of marked) el.removeAttribute(HIDDEN_DIR_ATTR);
  };
}
