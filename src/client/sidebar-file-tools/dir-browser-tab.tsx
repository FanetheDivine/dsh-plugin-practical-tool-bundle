/**
 * 任意目录浏览扩展 Tab（US3 / P-001）：
 * 复用 DSH 原生 `PathLabel`、`Tooltip`、`IconRefreshOutlineRegular`、`IconFolderCloseRegular`
 * 与 `renderFactorySlot('sidebar.files.tree', ...)` 原生文件树工厂，
 * 零自建文件树组件，支持浏览工作区内子目录与工作区外任意可读目录。
 */
import {
  IconFolderCloseRegular,
  IconFolderOpenOutlineRegular,
  IconRefreshOutlineRegular,
  PathLabel,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type { PracticalToolKey } from '../locales.ts';
import {
  basenameOfPath,
  buildSessionFileAddress,
  normalizePosixPath,
  pathCompareKey,
} from './draft-store.ts';
import {
  apiListDirectory,
  formatOpsError,
  type OpsListedEntry,
  subscribeTreeChange,
} from './file-ops-api.ts';
import type { SidebarRightLike, SidebarTabRecordLike } from './tab-title-and-close.tsx';

/** 任意目录浏览 Tab 标识。 */
export const DIR_BROWSER_KIND = 'dsh-sft-dir-browser';

/** 样式表 DOM ID。 */
const DIR_BROWSER_STYLE_ID = 'dsh-sft-dir-browser-style';

/** 复刻宿主 `FilesBody` 顶栏与滚动区的最小布局样式（全部引用 DSH CSS 变量）。 */
const DIR_BROWSER_CSS = `
[data-dsh-sft-dir-page] {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-header {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 38px;
  padding: 0 6px 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.08));
  flex: 0 0 auto;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-path {
  flex: 1 1 auto;
  min-width: 0;
  margin-right: 12px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, currentColor);
  cursor: pointer;
  flex: 0 0 auto;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-tool:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
  color: var(--dsw-alias-label-primary, currentColor);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px 0;
}
`;

/** 注入目录浏览布局样式。 */
export function ensureDirBrowserStyle(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(DIR_BROWSER_STYLE_ID) !== null) return;
  const style = document.createElement('style');
  style.id = DIR_BROWSER_STYLE_ID;
  style.textContent = DIR_BROWSER_CSS;
  document.head.appendChild(style);
}

/** 清理目录浏览布局样式。 */
export function disposeDirBrowserStyle(): void {
  if (typeof document !== 'undefined') {
    document.getElementById(DIR_BROWSER_STYLE_ID)?.remove();
  }
}

/** 宿主 `sidebar.files.tree` 工厂接受的条目结构。 */
interface NativeTreeEntry {
  readonly path: string;
  readonly name: string;
  readonly meta?: {
    readonly kind?: 'file' | 'directory' | 'other';
    readonly hidden?: boolean;
  };
}

/** 宿主 `sidebar.files.tree` 工厂接受的目录状态结构。 */
interface NativeTreeDirState {
  readonly loading?: true;
  readonly failure?: string;
  readonly truncated?: true;
}

/** 目录层级加载态。 */
type DirLevelRecord =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly entries: readonly OpsListedEntry[];
      readonly truncated: boolean;
    };

/** 宿主 `sidebar.right.pane.tab` 槽位向目录浏览页注入的 props 最小视图。 */
interface DirBrowserSlotProps {
  readonly sessionId?: string;
  readonly useTabInfo: () => {
    readonly tab: SidebarTabRecordLike & {
      readonly actions?: {
        openResource?: (address: string, options?: { readonly paneId?: string }) => void;
      };
      readonly navigation?: { readonly params?: Record<string, unknown> };
    };
    readonly panel?: { readonly id?: string; readonly isFloating?: boolean };
    readonly navigation?: { readonly params?: Record<string, unknown> };
  };
  readonly useSessions?: <T>(
    selector: (state: { readonly byId?: Record<string, { readonly cwd?: string }> }) => T,
  ) => T;
  readonly useContextMenu?: () => {
    readonly getTriggerProps: (target: {
      readonly kind: 'file' | 'directory';
      readonly value: { readonly sessionId: string; readonly path: string };
    }) => Record<string, unknown>;
  };
  readonly renderFactorySlot?: (name: string, input: Record<string, unknown>) => ReactNode;
}

/** 从 Tab 参数中读取目标目录路径。 */
function resolveDirParam(
  tab: SidebarTabRecordLike & {
    readonly navigation?: { readonly params?: Record<string, unknown> };
  },
  navigation?: { readonly params?: Record<string, unknown> },
): string {
  const fromNav = navigation?.params?.dir;
  if (typeof fromNav === 'string' && fromNav.trim() !== '') return normalizePosixPath(fromNav);
  const fromTabNav = tab.navigation?.params?.dir;
  if (typeof fromTabNav === 'string' && fromTabNav.trim() !== '') {
    return normalizePosixPath(fromTabNav);
  }
  const fromTab = tab.params?.dir;
  if (typeof fromTab === 'string' && fromTab.trim() !== '') return normalizePosixPath(fromTab);
  return '';
}

/** 计算宿主 `FileTree` 要求的 root 键（去除尾斜杠，保留盘符根为 `C:` 或 POSIX `/` 为 `""`）。 */
function treeRootKeyOf(dirPath: string): string {
  return dirPath.replace(/[/\\]+$/, '');
}

/** 创建目录浏览扩展 Tab 的标题与主体组件对。 */
export function createDirBrowserTabComponents(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
) {
  function DirBrowserTabTitle(props: DirBrowserSlotProps) {
    const info = props.useTabInfo();
    const dir = resolveDirParam(info.tab, info.navigation);
    const label =
      dir === '' ? t('sidebarFileTools.ops.dirBrowser.title') : basenameOfPath(dir) || dir;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <IconFolderOpenOutlineRegular />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {label}
        </span>
      </span>
    );
  }

  function DirBrowserTabBody(props: DirBrowserSlotProps) {
    const info = props.useTabInfo();
    const { tab, panel, navigation } = info;
    const sessionId = props.sessionId ?? sidebarRight?.mounted?.getSnapshot?.() ?? '';
    const cwd = props.useSessions?.((s) => s.byId?.[sessionId]?.cwd);
    const dir = resolveDirParam(tab, navigation);
    const rootKey = treeRootKeyOf(dir);

    const [expanded, setExpanded] = useState<readonly string[]>([]);
    const [levels, setLevels] = useState<Readonly<Record<string, DirLevelRecord>>>({});
    const [reloadTick, setReloadTick] = useState(0);

    const contextMenu = props.useContextMenu?.();

    const loadDirectory = useCallback(
      async (dirToLoad: string, signal?: AbortSignal) => {
        if (dirToLoad === '') return;
        setLevels((prev) => ({ ...prev, [dirToLoad]: { kind: 'loading' } }));
        const res = await apiListDirectory(sessionId, dirToLoad, signal);
        if (signal?.aborted) return;
        if (res.ok) {
          setLevels((prev) => ({
            ...prev,
            [dirToLoad]: { kind: 'ready', entries: res.entries, truncated: res.truncated },
          }));
        } else {
          setLevels((prev) => ({
            ...prev,
            [dirToLoad]: { kind: 'failed', message: formatOpsError(res.error, t) },
          }));
        }
      },
      [sessionId],
    );

    // 切换浏览目录时重置展开态并加载根目录
    useEffect(() => {
      ensureDirBrowserStyle();
      setExpanded([]);
      setLevels({});
      if (dir === '') return;
      const controller = new AbortController();
      void loadDirectory(dir, controller.signal);
      return () => {
        controller.abort();
      };
    }, [dir, loadDirectory]);

    // 手动刷新或外部文件操作完成时重载根目录与所有当前已展开子目录
    useEffect(() => {
      if (reloadTick === 0 || dir === '') return;
      const controller = new AbortController();
      const targets = [dir, ...expanded];
      for (const target of targets) {
        void loadDirectory(target, controller.signal);
      }
      return () => {
        controller.abort();
      };
    }, [reloadTick, dir, expanded, loadDirectory]);

    useEffect(() => {
      return subscribeTreeChange(() => {
        setReloadTick((n) => n + 1);
      });
    }, []);

    const onToggle = useCallback(
      (entry: NativeTreeEntry, nextExpanded: boolean) => {
        setExpanded((prev) => {
          const exists = prev.includes(entry.path);
          if (nextExpanded && !exists) return [...prev, entry.path];
          if (!nextExpanded && exists) return prev.filter((item) => item !== entry.path);
          return prev;
        });
        if (nextExpanded) {
          void loadDirectory(entry.path);
        }
      },
      [loadDirectory],
    );

    const onOpen = useCallback(
      (entry: NativeTreeEntry) => {
        if (sessionId === '') return;
        const address = buildSessionFileAddress(sessionId, cwd, entry.path);
        if (tab.actions?.openResource !== undefined) {
          if (panel?.isFloating) tab.actions.openResource(address);
          else
            tab.actions.openResource(
              address,
              panel?.id === undefined ? undefined : { paneId: panel.id },
            );
          return;
        }
        if (typeof sidebarRight?.openResourceIn === 'function') {
          sidebarRight.openResourceIn(sessionId, address, {
            ...(panel?.id === undefined ? {} : { paneId: panel.id }),
          });
        } else {
          sidebarRight?.openResource?.(address);
        }
      },
      [cwd, panel?.id, panel?.isFloating, sessionId, tab.actions],
    );

    const { treeEntries, treeDirectories } = useMemo(() => {
      const entries: NativeTreeEntry[] = [];
      const directories: Record<string, NativeTreeDirState> = {};

      for (const exp of expanded) {
        directories[exp] = { loading: true };
      }

      for (const [levelPath, record] of Object.entries(levels)) {
        const key = levelPath === dir ? rootKey : levelPath;
        if (record.kind === 'loading') {
          directories[key] = { loading: true };
        } else if (record.kind === 'failed') {
          directories[key] = { failure: record.message };
        } else {
          const state: { truncated?: true } = {};
          if (record.truncated) state.truncated = true;
          directories[key] = state;
          for (const item of record.entries) {
            entries.push({
              path: item.path,
              name: item.name,
              meta: { kind: item.type, hidden: item.hidden },
            });
          }
        }
      }
      return { treeEntries: entries, treeDirectories: directories };
    }, [dir, expanded, levels, rootKey]);

    const rowTriggerProps = useCallback(
      (entry: NativeTreeEntry, kind: 'file' | 'directory') =>
        contextMenu?.getTriggerProps({
          kind,
          value: { sessionId, path: entry.path },
        }) ?? {},
      [contextMenu, sessionId],
    );

    const backToWorkspace = useCallback(() => {
      if (sessionId === '' || cwd === undefined) return;
      if (typeof sidebarRight?.openTabIn === 'function') {
        sidebarRight.openTabIn(sessionId, 'files', {
          replaceTab: tab.id,
          ...(panel?.id === undefined ? {} : { paneId: panel.id }),
        });
      } else {
        sidebarRight?.openTab?.('files', { replaceTab: tab.id });
      }
    }, [cwd, panel?.id, sessionId, tab.id]);

    const showBackHome =
      cwd !== undefined && dir !== '' && pathCompareKey(cwd) !== pathCompareKey(dir);

    const rootTriggerProps =
      dir !== '' && sessionId !== ''
        ? (contextMenu?.getTriggerProps({ kind: 'directory', value: { sessionId, path: dir } }) ??
          {})
        : {};

    return (
      <div data-files-page="" data-dsh-sft-dir-page="true" data-dsh-sft-dir-root={dir}>
        <div className="dsh-sft-dir-header">
          <PathLabel
            path={dir}
            className="dsh-sft-dir-path"
            data-files-path=""
            {...rootTriggerProps}
          />
          {showBackHome && (
            <Tooltip label={t('sidebarFileTools.ops.dirBrowser.backToWorkspace')} side="bottom">
              <button
                type="button"
                className="dsh-sft-dir-tool"
                aria-label={t('sidebarFileTools.ops.dirBrowser.backToWorkspace')}
                data-dsh-sft-dir-home="true"
                onClick={backToWorkspace}
              >
                <IconFolderCloseRegular />
              </button>
            </Tooltip>
          )}
          <Tooltip label={t('sidebarFileTools.ops.dirBrowser.reload')} side="bottom">
            <button
              type="button"
              className="dsh-sft-dir-tool"
              aria-label={t('sidebarFileTools.ops.dirBrowser.reload')}
              data-dsh-sft-dir-reload="true"
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <IconRefreshOutlineRegular />
            </button>
          </Tooltip>
        </div>
        <div className="dsh-sft-dir-body" data-files-body="" tabIndex={-1}>
          {props.renderFactorySlot?.('sidebar.files.tree', {
            root: rootKey,
            entries: treeEntries,
            expanded,
            directories: treeDirectories,
            onToggle,
            onOpen,
            rowTriggerProps,
          })}
        </div>
      </div>
    );
  }

  return { DirBrowserTabTitle, DirBrowserTabBody };
}
