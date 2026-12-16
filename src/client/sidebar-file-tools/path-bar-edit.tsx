/**
 * 上方路径栏点击编辑控制器（US3）：
 * 同时覆盖文件浏览页（`[data-files-path]`）与文档预览页（`[data-textpreview-path]`）。
 * 点击路径标签原地切换为 DSH 原生 `Input`，Enter 提交经宿主 `/ops/resolve` 校验跳转，
 * Escape 或失焦立即恢复原 `PathLabel`。
 */
import { Input } from '@deepseek-ai/dsh-client-ui-primitives';
import { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import { type FileOpsHostBridge, isWorkspaceRootPath } from './context-menu.tsx';
import { DIR_BROWSER_KIND } from './dir-browser-tab.tsx';
import {
  buildSessionFileAddress,
  normalizePosixPath,
  pathCompareKey,
  resolveAddressAbsolutePath,
} from './draft-store.ts';
import { apiResolvePath, formatOpsError } from './file-ops-api.ts';
import type { SidebarRightLike, SidebarTabRecordLike } from './tab-title-and-close.tsx';

/** 路径栏交互增强样式表 ID。 */
const PATH_BAR_STYLE_ID = 'dsh-sft-path-bar-edit-style';

/** 仅提供轻微悬停可编辑反馈与输入框弹性占位，复用 DSH 变量。 */
const PATH_BAR_CSS = `
[data-files-path],
[data-textpreview-path] {
  cursor: text;
  border-radius: 4px;
}
[data-files-path]:hover,
[data-textpreview-path]:hover {
  background: var(--dsw-alias-button-ghost-bg-hover, rgba(127, 127, 127, 0.1));
}
[data-dsh-sft-path-edit] {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
}
[data-dsh-sft-path-edit] input {
  width: 100%;
  min-width: 0;
  height: 24px;
  font-size: 12px;
  padding: 2px 6px;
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
    const replaceTab = origin === 'preview' ? originTab?.id : undefined;
    const paneId = originTab?.paneId;
    if (typeof sidebarRight.openResourceIn === 'function') {
      sidebarRight.openResourceIn(sessionId, address, {
        ...(replaceTab === undefined ? {} : { replaceTab }),
        ...(paneId === undefined ? {} : { paneId }),
      });
    } else {
      sidebarRight.openResource?.(address, {
        ...(replaceTab === undefined ? {} : { replaceTab }),
        ...(paneId === undefined ? {} : { paneId }),
      });
    }
    return { ok: true };
  }

  // 目录目标：若等于当前会话工作区根目录则切回原生 `files` Tab；否则切换到目录浏览扩展 Tab
  const targetDir = normalizePosixPath(res.absolutePath);
  const replaceTab = origin === 'files' ? originTab?.id : undefined;
  const paneId = originTab?.paneId;

  if (isWorkspaceRootPath(targetDir, cwd)) {
    if (typeof sidebarRight.openTabIn === 'function') {
      sidebarRight.openTabIn(sessionId, 'files', {
        ...(replaceTab === undefined ? {} : { replaceTab }),
        ...(paneId === undefined ? {} : { paneId }),
      });
    } else {
      sidebarRight.openTab?.('files', {
        ...(replaceTab === undefined ? {} : { replaceTab }),
        ...(paneId === undefined ? {} : { paneId }),
      });
    }
    return { ok: true };
  }

  if (typeof sidebarRight.openTabIn === 'function') {
    sidebarRight.openTabIn(sessionId, DIR_BROWSER_KIND, {
      params: { dir: targetDir },
      ...(replaceTab === undefined ? {} : { replaceTab }),
      ...(paneId === undefined ? {} : { paneId }),
    });
  } else {
    sidebarRight.openTab?.(DIR_BROWSER_KIND, {
      params: { dir: targetDir },
      ...(replaceTab === undefined ? {} : { replaceTab }),
      ...(paneId === undefined ? {} : { paneId }),
    });
  }
  return { ok: true };
}

/** 复用 DSH `Input` 的就地路径编辑控件。 */
function PathBarEditor({
  initialPath,
  t,
  onSubmit,
  onCancel,
}: {
  readonly initialPath: string;
  readonly t: (key: PracticalToolKey) => string;
  readonly onSubmit: (
    value: string,
  ) => Promise<{ readonly ok: boolean; readonly errorMessage?: string }>;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(initialPath);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const settledRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (el === null) return;
    el.focus();
    el.select();
  }, []);

  const submit = async (): Promise<void> => {
    if (settledRef.current || busy) return;
    const trimmed = value.trim();
    if (trimmed === '' || trimmed === initialPath) {
      settledRef.current = true;
      onCancel();
      return;
    }
    setBusy(true);
    setErrorText(undefined);
    const res = await onSubmit(trimmed);
    if (res.ok) {
      settledRef.current = true;
      onCancel();
      return;
    }
    setBusy(false);
    setErrorText(res.errorMessage);
    queueMicrotask(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  return (
    <Input
      ref={inputRef}
      value={value}
      disabled={busy}
      aria-label={t('sidebarFileTools.ops.input.pathLabel')}
      aria-invalid={errorText !== undefined}
      title={errorText}
      data-dsh-sft-path-input="true"
      onChange={(e) => {
        setValue(e.target.value);
        if (errorText !== undefined) setErrorText(undefined);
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
          settledRef.current = true;
          onCancel();
          return;
        }
        if (e.key === 'Enter' && !composingRef.current && !e.nativeEvent.isComposing) {
          e.preventDefault();
          void submit();
        }
      }}
      onBlur={() => {
        if (busy || settledRef.current) return;
        settledRef.current = true;
        onCancel();
      }}
    />
  );
}

/**
 * 安装上方路径栏点击编辑控制器。
 * @param bridge - 宿主服务与翻译桥接。
 * @returns 清理函数（卸载样式、事件监听与活跃输入框）。
 */
export function installPathBarEdit(bridge: FileOpsHostBridge): () => void {
  if (typeof document === 'undefined') return () => {};

  if (document.getElementById(PATH_BAR_STYLE_ID) === null) {
    const style = document.createElement('style');
    style.id = PATH_BAR_STYLE_ID;
    style.textContent = PATH_BAR_CSS;
    document.head.appendChild(style);
  }

  let activeCleanup: (() => void) | undefined;

  const openEditorForLabel = (labelEl: HTMLElement, origin: PathBarOrigin): void => {
    activeCleanup?.();
    const parent = labelEl.parentElement;
    if (parent === null) return;
    const currentPath =
      labelEl.getAttribute('title') ??
      labelEl.closest('[data-dsh-sft-dir-root]')?.getAttribute('data-dsh-sft-dir-root') ??
      labelEl.textContent?.trim() ??
      '';
    const sessionId = bridge.getSidebarRight()?.mounted?.getSnapshot?.();
    const prevDisplay = labelEl.style.display;
    labelEl.style.display = 'none';

    const host = document.createElement('div');
    host.setAttribute('data-dsh-sft-path-edit', origin);
    parent.insertBefore(host, labelEl);

    const root: Root = createRoot(host);
    let cleaned = false;
    const cleanup = (): void => {
      if (cleaned) return;
      cleaned = true;
      if (activeCleanup === cleanup) activeCleanup = undefined;
      root.unmount();
      host.remove();
      labelEl.style.display = prevDisplay;
    };
    activeCleanup = cleanup;

    root.render(
      <PathBarEditor
        initialPath={currentPath}
        t={bridge.t}
        onSubmit={(input) => submitPathBarNavigation(bridge, sessionId, origin, currentPath, input)}
        onCancel={cleanup}
      />,
    );
  };

  const onClick = (event: MouseEvent): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-dsh-sft-path-edit]') !== null) return;

    const filesLabel = target.closest<HTMLElement>('[data-files-path]');
    if (filesLabel !== null) {
      event.preventDefault();
      event.stopPropagation();
      openEditorForLabel(filesLabel, 'files');
      return;
    }

    const previewLabel = target.closest<HTMLElement>('[data-textpreview-path]');
    if (previewLabel !== null) {
      event.preventDefault();
      event.stopPropagation();
      openEditorForLabel(previewLabel, 'preview');
    }
  };

  document.addEventListener('click', onClick, true);

  return () => {
    document.removeEventListener('click', onClick, true);
    activeCleanup?.();
    activeCleanup = undefined;
    document.getElementById(PATH_BAR_STYLE_ID)?.remove();
  };
}
