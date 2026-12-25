/**
 * 上方路径栏常驻输入控制器（US3）：
 * 同时覆盖文件浏览页（`[data-files-path]`）与文档预览页（`[data-textpreview-path]`）。
 * 隐藏原 `PathLabel` 并常驻渲染紧凑 DSH `Input`（保留两态外观以便直接拖拽选中与复制），
 * Enter 提交经宿主 `/ops/resolve` 校验跳转，提交完成、Escape、失焦或路径更新时重置为当前路径。
 */
import { Input } from '@deepseek-ai/dsh-client-ui-primitives';
import { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import { type FileOpsHostBridge, isWorkspaceRootPath } from './context-menu.tsx';
import {
  buildSessionFileAddress,
  normalizePosixPath,
  pathCompareKey,
  resolveAddressAbsolutePath,
} from './draft-store.ts';
import { apiResolvePath, formatOpsError } from './file-ops-api.ts';
import { DIR_BROWSER_KIND } from './sft-styles.ts';
import type { SidebarRightLike, SidebarTabRecordLike } from './tab-title-and-close.tsx';

/** 路径栏交互增强样式表 ID。 */
const PATH_BAR_STYLE_ID = 'dsh-sft-path-bar-edit-style';

/** 仅作用于顶部路径栏（排除文件树 `[data-files-entry]` 行）的两态透明/聚焦样式与紧凑全宽输入框样式。 */
export const PATH_BAR_CSS = `
[data-files-path]:not([data-files-entry]),
[data-textpreview-path] {
  cursor: text;
  border-radius: var(--dsw-radius-sm, 6px);
  padding: 4px 8px;
  margin-left: -8px;
  transition: background 120ms ease;
}
[data-files-path]:not([data-files-entry]):hover,
[data-textpreview-path]:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
[data-dsh-sft-path-edit] + [data-files-path]:not([data-files-entry]),
[data-dsh-sft-path-edit] + [data-textpreview-path] {
  display: none !important;
}
[data-dsh-sft-path-edit] {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  margin-left: -8px;
  margin-right: 12px;
  display: flex;
  align-items: center;
}
[data-dsh-sft-path-edit] > span,
[data-dsh-sft-path-edit] .dsh-sft-path-input {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: 26px;
  min-height: 26px;
  padding: 0 7px;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  border: 1px solid transparent;
  box-sizing: border-box;
  cursor: text;
  transition: background 120ms ease, border-color 120ms ease;
}
[data-dsh-sft-path-edit] > span:hover,
[data-dsh-sft-path-edit] .dsh-sft-path-input:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
[data-dsh-sft-path-edit] > span:focus-within,
[data-dsh-sft-path-edit] .dsh-sft-path-input:focus-within {
  background: var(--dsw-alias-bg-layer-1, transparent);
  border-color: var(--dsw-alias-state-business-primary, #4176e6);
  box-shadow: none;
}
[data-dsh-sft-path-edit] input {
  width: 100%;
  min-width: 0;
  height: 100%;
  font-size: 12px;
  line-height: 1.5;
  padding: 0;
  margin: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  cursor: text;
}
`;

/** 路径栏来源视图类型。 */
export type PathBarOrigin = 'files' | 'preview';

/** 在会话已打开 Tab 中定位当前路径对应的 Tab（用于原地 replaceTab）。 */
export function findOriginTab(
  sidebarRight: SidebarRightLike | undefined,
  sessionId: string | undefined,
  origin: PathBarOrigin,
  currentPath: string,
  cwd: string | undefined,
): SidebarTabRecordLike | undefined {
  if (sidebarRight?.tabsIn === undefined || sessionId === undefined) return undefined;
  const tabs = sidebarRight.tabsIn(sessionId);
  const currentKey = pathCompareKey(currentPath);

  if (origin === 'preview') {
    for (const tab of tabs) {
      if (tab.kind !== 'text') continue;
      const abs = resolveAddressAbsolutePath(tab.contentId, cwd);
      if (abs !== undefined && pathCompareKey(abs) === currentKey) return tab;
    }
    return undefined;
  }

  for (const tab of tabs) {
    if (tab.kind === DIR_BROWSER_KIND) {
      const dir = typeof tab.params?.dir === 'string' ? tab.params.dir : undefined;
      if (dir !== undefined && pathCompareKey(dir) === currentKey) return tab;
    }
  }
  return tabs.find((tab) => tab.kind === 'files');
}

/**
 * 解析路径输入并执行跳转（文件直开，目录切换浏览根或切回原生工作区）。
 * @param bridge - 宿主服务与翻译桥接。
 * @param sessionId - 当前会话 ID。
 * @param origin - 触发路径栏的页面类型。
 * @param currentPath - 触发编辑前的当前路径。
 * @param rawInput - 用户键入的路径文本。
 * @returns 跳转结果。
 */
export async function submitPathBarNavigation(
  bridge: FileOpsHostBridge,
  sessionId: string | undefined,
  origin: PathBarOrigin,
  currentPath: string,
  rawInput: string,
): Promise<{ readonly ok: boolean; readonly errorMessage?: string }> {
  const cwd = bridge.getSessionCwd(sessionId);
  const baseDir = origin === 'files' ? currentPath || cwd : cwd;
  const res = await apiResolvePath(sessionId, rawInput, baseDir);
  if (!res.ok) {
    const msg = formatOpsError(res.error, bridge.t);
    bridge.getContextMenus()?.notify?.(msg, false);
    return { ok: false, errorMessage: msg };
  }

  const sidebarRight = bridge.getSidebarRight();
  if (sidebarRight === undefined || sessionId === undefined || sessionId === '') {
    return { ok: true };
  }

  const originTab = findOriginTab(sidebarRight, sessionId, origin, currentPath, cwd);

  if (res.kind === 'file') {
    const address = buildSessionFileAddress(sessionId, cwd, res.absolutePath);
    const paneId = originTab?.paneId;
    if (typeof sidebarRight.openResourceIn === 'function') {
      sidebarRight.openResourceIn(sessionId, address, {
        ...(paneId === undefined ? {} : { paneId }),
      });
    } else {
      sidebarRight.openResource?.(address, {
        ...(paneId === undefined ? {} : { paneId }),
      });
    }
    return { ok: true };
  }

  // 目录目标：等于默认工作区根目录时切到原生 `files` Tab；其他有效目录统一打开新的目录浏览 Tab（保留原 Tab）
  const targetDir = normalizePosixPath(res.absolutePath);
  const paneId = originTab?.paneId;

  if (isWorkspaceRootPath(targetDir, cwd)) {
    if (typeof sidebarRight.openTabIn === 'function') {
      sidebarRight.openTabIn(sessionId, 'files', {
        ...(paneId === undefined ? {} : { paneId }),
      });
    } else {
      sidebarRight.openTab?.('files', {
        ...(paneId === undefined ? {} : { paneId }),
      });
    }
    return { ok: true };
  }

  if (typeof sidebarRight.openTabIn === 'function') {
    sidebarRight.openTabIn(sessionId, DIR_BROWSER_KIND, {
      params: { dir: targetDir },
      ...(paneId === undefined ? {} : { paneId }),
    });
  } else {
    sidebarRight.openTab?.(DIR_BROWSER_KIND, {
      params: { dir: targetDir },
      ...(paneId === undefined ? {} : { paneId }),
    });
  }
  return { ok: true };
}

/** 路径栏输入框组件入参。 */
export interface PathBarEditorProps {
  readonly currentPath: string;
  readonly t: (key: PracticalToolKey) => string;
  readonly onSubmit: (
    value: string,
  ) => Promise<{ readonly ok: boolean; readonly errorMessage?: string }>;
}

/** 聚焦时同步重置路径栏值：仅在空闲且当前值偏离路径时重置，保持原有选区不被打断。 */
export function resolvePathBarFocusValue(
  value: string,
  currentPath: string,
  busy: boolean,
): string {
  if (!busy && value !== currentPath) return currentPath;
  return value;
}

/** 失焦时同步重置路径栏值：非提交忙态一律恢复为当前路径。 */
export function resolvePathBarBlurValue(value: string, currentPath: string, busy: boolean): string {
  if (!busy) return currentPath;
  return value;
}

/** 执行路径栏回车提交并在结束后统一重置为当前路径与失焦。 */
export async function executePathBarSubmit({
  value,
  currentPath,
  busy,
  onSubmit,
  setBusy,
  setValue,
  blur,
}: {
  readonly value: string;
  readonly currentPath: string;
  readonly busy: boolean;
  readonly onSubmit: (
    value: string,
  ) => Promise<{ readonly ok: boolean; readonly errorMessage?: string }>;
  readonly setBusy: (busy: boolean) => void;
  readonly setValue: (value: string) => void;
  readonly blur: () => void;
}): Promise<void> {
  if (busy) return;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === currentPath) {
    setValue(currentPath);
    blur();
    return;
  }
  setBusy(true);
  try {
    await onSubmit(trimmed);
  } finally {
    // 无论目标路径有效（已打开新 Tab）还是无效（已弹出错误提示），均重置为当前 Tab 原路径并失焦
    setBusy(false);
    setValue(currentPath);
    blur();
  }
}

/** 复用 DSH `Input` 的常驻路径输入框，保留选区并在提交、取消、失焦、聚焦偏离或路径变化时重置为当前路径。 */
export function PathBarEditor({ currentPath, t, onSubmit }: PathBarEditorProps) {
  const [value, setValue] = useState(currentPath);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const prevPathRef = useRef(currentPath);

  useEffect(() => {
    if (prevPathRef.current !== currentPath) {
      prevPathRef.current = currentPath;
      setValue(currentPath);
    }
  }, [currentPath]);

  const blurInput = (): void => {
    inputRef.current?.blur();
  };

  return (
    <Input
      ref={inputRef}
      className="dsh-sft-path-input"
      value={value}
      title={currentPath}
      disabled={busy}
      aria-label={t('sidebarFileTools.ops.input.pathLabel')}
      data-dsh-sft-path-input="true"
      onChange={(e) => {
        setValue(e.target.value);
      }}
      onFocus={() => {
        const next = resolvePathBarFocusValue(value, currentPath, busy);
        if (next !== value) {
          setValue(next);
        }
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          setValue(currentPath);
          blurInput();
          return;
        }
        if (e.key === 'Enter' && !composingRef.current && !e.nativeEvent.isComposing) {
          e.preventDefault();
          void executePathBarSubmit({
            value,
            currentPath,
            busy,
            onSubmit,
            setBusy,
            setValue,
            blur: blurInput,
          });
        }
      }}
      onBlur={() => {
        const next = resolvePathBarBlurValue(value, currentPath, busy);
        if (next !== value) {
          setValue(next);
        }
      }}
    />
  );
}

/** 统一规范顶部路径栏展示分隔符：Windows 盘符与 UNC 路径使用反斜杠，其余路径保持原样。 */
export function normalizePathBarDisplayPath(rawPath: string): string {
  if (/^[A-Za-z]:[/\\]/.test(rawPath) || /^(\\\\|\/\/[^/])/.test(rawPath)) {
    return rawPath.replaceAll('/', '\\');
  }
  return rawPath;
}

/** 从原路径标签节点读取当前规范展示路径。 */
export function resolvePathBarLabelText(labelEl: Element): string {
  const raw =
    labelEl.getAttribute('title') ??
    labelEl.closest?.('[data-dsh-sft-dir-root]')?.getAttribute('data-dsh-sft-dir-root') ??
    labelEl.textContent?.trim() ??
    '';
  return normalizePathBarDisplayPath(raw);
}

/** 读取路径标签所属的会话 ID（优先使用右侧栏 DOM 属性，缺失时回退宿主快照）。 */
function readLabelSessionId(labelEl: Element, bridge: FileOpsHostBridge): string | undefined {
  const sessionFromDom = labelEl
    .closest?.('[data-sidebar-right-session]')
    ?.getAttribute('data-sidebar-right-session')
    ?.trim();
  if (sessionFromDom !== undefined && sessionFromDom !== '') return sessionFromDom;
  return bridge.getSidebarRight()?.mounted?.getSnapshot?.();
}

/** 已挂载的路径栏输入框实例记录。 */
interface MountedPathBar {
  readonly host: HTMLElement;
  readonly root: Root;
  readonly origin: PathBarOrigin;
  readonly prevDisplay: string;
  currentPath: string;
}

const TOP_PATH_BAR_SELECTOR = '[data-files-path]:not([data-files-entry]), [data-textpreview-path]';
const PATH_BAR_ATTR_FILTER = [
  'title',
  'data-files-path',
  'data-textpreview-path',
  'data-dsh-sft-dir-root',
];

/**
 * 安装上方路径栏常驻输入控制器。
 * @param bridge - 宿主服务与翻译桥接。
 * @returns 清理函数（卸载样式、DOM 观察器与全部常驻输入框）。
 */
export function installPathBarEdit(bridge: FileOpsHostBridge): () => void {
  if (typeof document === 'undefined') return () => {};

  if (document.getElementById(PATH_BAR_STYLE_ID) === null) {
    const style = document.createElement('style');
    style.id = PATH_BAR_STYLE_ID;
    style.textContent = PATH_BAR_CSS;
    document.head?.appendChild(style);
  }

  const mountedBars = new Map<HTMLElement, MountedPathBar>();
  let disposed = false;
  let scheduled = false;
  let observedRightbar: Element | null = null;
  let rightbarObserver: MutationObserver | undefined;
  let frameObserver: MutationObserver | undefined;
  let waitObserver: MutationObserver | undefined;
  let bodyObserver: MutationObserver | undefined;
  let waitedTargets = new WeakSet<Element>();

  const renderEntry = (labelEl: HTMLElement, entry: MountedPathBar): void => {
    entry.root.render(
      <PathBarEditor
        currentPath={entry.currentPath}
        t={bridge.t}
        onSubmit={(input) =>
          submitPathBarNavigation(
            bridge,
            readLabelSessionId(labelEl, bridge),
            entry.origin,
            entry.currentPath,
            input,
          )
        }
      />,
    );
  };

  const unmountEntry = (labelEl: HTMLElement, entry: MountedPathBar): void => {
    mountedBars.delete(labelEl);
    entry.root.unmount();
    entry.host.remove();
    if (labelEl.style !== undefined) {
      labelEl.style.display = entry.prevDisplay;
    }
  };

  const syncPathBars = (): void => {
    if (disposed) return;

    for (const [labelEl, entry] of [...mountedBars.entries()]) {
      if (labelEl.isConnected === false || entry.host.isConnected === false) {
        unmountEntry(labelEl, entry);
      }
    }

    const candidates = document.querySelectorAll?.(TOP_PATH_BAR_SELECTOR) ?? [];
    for (const node of candidates) {
      const labelEl = node as HTMLElement;
      if (labelEl.tagName === 'LI') continue;
      if (labelEl.closest?.('[data-dsh-sft-path-edit]') !== null) continue;

      const origin: PathBarOrigin =
        labelEl.hasAttribute?.('data-textpreview-path') ||
        labelEl.getAttribute?.('data-textpreview-path') !== null
          ? 'preview'
          : 'files';
      const nextPath = resolvePathBarLabelText(labelEl);
      const existing = mountedBars.get(labelEl);

      if (existing !== undefined) {
        if (labelEl.style !== undefined && labelEl.style.display !== 'none') {
          labelEl.style.display = 'none';
        }
        if (existing.currentPath !== nextPath) {
          existing.currentPath = nextPath;
          renderEntry(labelEl, existing);
        }
        continue;
      }

      const parent = labelEl.parentElement;
      if (parent === null || parent === undefined) continue;

      const prevDisplay = labelEl.style?.display ?? '';
      if (labelEl.style !== undefined) {
        labelEl.style.display = 'none';
      }

      const host = document.createElement('div');
      host.setAttribute('data-dsh-sft-path-edit', origin);
      parent.insertBefore(host, labelEl);

      const root = createRoot(host);
      const entry: MountedPathBar = {
        host,
        root,
        origin,
        prevDisplay,
        currentPath: nextPath,
      };
      mountedBars.set(labelEl, entry);
      renderEntry(labelEl, entry);
    }
  };

  const scheduleSync = (): void => {
    if (disposed || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      syncPathBars();
    });
  };

  const isInsidePathEdit = (node: unknown): boolean =>
    typeof node === 'object' &&
    node !== null &&
    typeof (node as Element).closest === 'function' &&
    (node as Element).closest('[data-dsh-sft-path-edit]') !== null;

  const isPathBarNode = (node: unknown): boolean => {
    if (typeof node !== 'object' || node === null) return false;
    const el = node as Element;
    if (typeof el.matches === 'function' && el.matches(TOP_PATH_BAR_SELECTOR)) return true;
    return (
      typeof el.querySelector === 'function' && el.querySelector(TOP_PATH_BAR_SELECTOR) !== null
    );
  };

  const handleRightbarRecords = (records: readonly MutationRecord[]): void => {
    for (const record of records) {
      if (isInsidePathEdit(record.target)) continue;
      if (record.type === 'attributes') {
        if (isPathBarNode(record.target)) {
          scheduleSync();
          return;
        }
        continue;
      }
      if (record.type !== 'childList') continue;
      for (const node of record.addedNodes) {
        if (!isInsidePathEdit(node) && isPathBarNode(node)) {
          scheduleSync();
          return;
        }
      }
      for (const node of record.removedNodes) {
        if (!isInsidePathEdit(node) && isPathBarNode(node)) {
          scheduleSync();
          return;
        }
      }
    }
  };

  const detachRightbar = (): void => {
    rightbarObserver?.disconnect();
    frameObserver?.disconnect();
    observedRightbar = null;
  };

  const stopShallowWait = (): void => {
    waitObserver?.disconnect();
    waitObserver = undefined;
    waitedTargets = new WeakSet<Element>();
  };

  const findRightbar = (): Element | null =>
    typeof document.querySelector === 'function'
      ? document.querySelector('[data-rightbar-col]')
      : null;

  /** 浅层监听 body 直接子容器及其直接子级（最多两层且全部 subtree: false），绝不监听深层子树。 */
  const armShallowWait = (): void => {
    if (disposed || document.body === null || document.body === undefined) return;
    if (waitObserver === undefined && typeof MutationObserver !== 'undefined') {
      waitObserver = new MutationObserver(() => {
        syncRightbarBinding();
      });
    }
    const watchShallow = (el: Element): void => {
      if (waitedTargets.has(el)) return;
      waitedTargets.add(el);
      waitObserver?.observe(el, { childList: true, subtree: false });
    };
    const bodyChildren = (document.body as { readonly children?: ArrayLike<Element> }).children;
    if (bodyChildren === undefined) return;
    for (let i = 0; i < bodyChildren.length; i += 1) {
      const rootChild = bodyChildren[i];
      if (rootChild === undefined) continue;
      watchShallow(rootChild);
      const frameChildren = (rootChild as { readonly children?: ArrayLike<Element> }).children;
      if (frameChildren === undefined) continue;
      for (let j = 0; j < frameChildren.length; j += 1) {
        const frameChild = frameChildren[j];
        if (frameChild !== undefined) watchShallow(frameChild);
      }
    }
  };

  const bindRightbar = (rightbar: Element): void => {
    if (observedRightbar === rightbar && rightbar.isConnected !== false) return;
    detachRightbar();
    stopShallowWait();
    observedRightbar = rightbar;
    rightbarObserver?.observe(rightbar, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: PATH_BAR_ATTR_FILTER,
    });
    const parent = (rightbar as { readonly parentElement?: Element | null }).parentElement ?? null;
    if (parent !== null && parent !== document.body && parent !== document.documentElement) {
      frameObserver?.observe(parent, { childList: true, subtree: false });
    }
  };

  const syncRightbarBinding = (): void => {
    if (disposed) return;
    const rightbar = findRightbar();
    if (rightbar !== null) {
      const changed = observedRightbar !== rightbar;
      bindRightbar(rightbar);
      if (changed) scheduleSync();
      return;
    }
    if (observedRightbar !== null) detachRightbar();
    armShallowWait();
  };

  if (typeof MutationObserver !== 'undefined') {
    rightbarObserver = new MutationObserver(handleRightbarRecords);
    frameObserver = new MutationObserver(() => {
      syncRightbarBinding();
      scheduleSync();
    });
    if (document.body !== null && document.body !== undefined) {
      bodyObserver = new MutationObserver(() => {
        syncRightbarBinding();
        scheduleSync();
      });
      bodyObserver.observe(document.body, { childList: true, subtree: false });
    }
  }

  syncRightbarBinding();
  syncPathBars();

  return () => {
    disposed = true;
    rightbarObserver?.disconnect();
    frameObserver?.disconnect();
    waitObserver?.disconnect();
    bodyObserver?.disconnect();
    observedRightbar = null;
    waitedTargets = new WeakSet<Element>();
    for (const [labelEl, entry] of [...mountedBars.entries()]) {
      unmountEntry(labelEl, entry);
    }
    document.getElementById(PATH_BAR_STYLE_ID)?.remove();
  };
}
