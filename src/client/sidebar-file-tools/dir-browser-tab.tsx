/**
 * 任意目录浏览扩展 Tab（US3 / P-001）：
 * 复用 DSH 原生 `FileTypeIcon`、`PathLabel`、`Tooltip`、`IconRefreshOutlineRegular`
 * 与 `renderFactorySlot('sidebar.files.tree', ...)` 原生文件树工厂，
 * 外观与顶栏能力对齐官方 `files` Tab，支持浏览工作区内子目录与工作区外任意可读目录。
 */
import {
  FileTypeIcon,
  IconRefreshOutlineRegular,
  PathLabel,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type { PracticalToolKey } from '../locales.ts';
import { clearOpenInAppCache, DirOpenInAppAction } from './dir-open-in-app.tsx';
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
import { type SessionDirectoryStateLike, selectSessionDirectory } from './session-cwd.ts';
import {
  DIR_BROWSER_KIND,
  DIR_BROWSER_STYLE_ID,
  disposeDirBrowserStyle,
  registerDirBrowserCacheCleaner,
} from './sft-styles.ts';
import type { SidebarRightLike, SidebarTabRecordLike } from './tab-title-and-close.tsx';

export { DIR_BROWSER_KIND, disposeDirBrowserStyle };

/** 复刻宿主 `FilesBody` 与 `FileNavigator` 的布局与文件树样式（全部引用 DSH CSS 变量）。 */
export const DIR_BROWSER_CSS = `
[data-dsh-sft-dir-page] {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-header {
  --files-handoff-display: none;
  box-sizing: border-box;
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
  align-items: center;
  height: 38px;
  padding: 0 6px 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.08));
}
[data-dsh-sft-dir-page] .dsh-sft-dir-header:has(> .dsh-sft-dir-external-actions > *) {
  --files-handoff-display: flex;
  padding-right: 13.5px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-external-actions {
  display: var(--files-handoff-display);
  flex: none;
  align-items: center;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-external-actions:has(button[aria-haspopup='menu']) {
  margin-left: 4.5px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-path {
  margin-right: 12px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-tool {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1;
  background: transparent;
  border: none;
  border-radius: var(--dsw-radius-sm, 6px);
  cursor: pointer;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-tool svg {
  width: 15px;
  height: 15px;
}
@media (hover: hover) {
  [data-dsh-sft-dir-page] .dsh-sft-dir-tool:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
[data-dsh-sft-dir-page] .dsh-sft-dir-tool[aria-pressed='true'],
[data-dsh-sft-dir-page] .dsh-sft-dir-tool[aria-expanded='true'] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
[data-dsh-sft-dir-page] .dsh-sft-open-menu-anchor {
  display: inline-flex;
  flex: none;
  align-self: center;
}
[data-dsh-sft-dir-page] .dsh-sft-open-split {
  display: inline-flex;
  align-items: stretch;
  box-sizing: border-box;
  height: 24px;
  overflow: hidden;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l4);
  font-family: var(--dsw-font-family);
}
[data-dsh-sft-dir-page] .dsh-sft-open-main,
[data-dsh-sft-dir-page] .dsh-sft-open-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;
}
[data-dsh-sft-dir-page] .dsh-sft-open-main {
  gap: 4px;
  min-width: 24px;
  padding: 3px 5px;
}
[data-dsh-sft-dir-page] .dsh-sft-open-chevron {
  min-width: 24px;
  padding: 3px 4px 3px 3px;
  border-left: 0.5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-secondary);
}
[data-dsh-sft-dir-page] .dsh-sft-open-main:focus-visible,
[data-dsh-sft-dir-page] .dsh-sft-open-chevron:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover);
}
@media (hover: hover) {
  [data-dsh-sft-dir-page] .dsh-sft-open-main:hover:not(:disabled),
  [data-dsh-sft-dir-page] .dsh-sft-open-chevron:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
[data-dsh-sft-dir-page] .dsh-sft-open-main:disabled,
[data-dsh-sft-dir-page] .dsh-sft-open-chevron:disabled {
  cursor: default;
}
[data-dsh-sft-dir-page] .dsh-sft-open-app-icon {
  object-fit: contain;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-content {
  position: relative;
  isolation: isolate;
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-navigator {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  box-sizing: border-box;
  width: auto;
  height: 100%;
  min-width: 0;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
  background: var(--dsw-alias-bg-base);
  border-left: 0;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-body {
  flex: 1 1 auto;
  min-height: 0;
  margin-right: 2px;
  padding: 8px 0 8px 8px;
  overflow: auto;
  scrollbar-gutter: stable;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-body::-webkit-scrollbar-track {
  margin: 2px;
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

/** 目录层级加载态。 */
type DirLevelRecord =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly entries: readonly OpsListedEntry[];
      readonly truncated: boolean;
    };

/** 按「会话 + 浏览根目录」缓存的目录浏览展开态与层级快照，防止切 Tab 卸载重挂后折叠丢失。 */
interface CachedDirBrowserState {
  expanded: readonly string[];
  levels: Readonly<Record<string, DirLevelRecord>>;
}

const dirBrowserStateCache = new Map<string, CachedDirBrowserState>();

/** 构造目录浏览状态缓存键。 */
export function dirBrowserCacheKey(sessionId: string, dir: string): string {
  return `${sessionId}::${pathCompareKey(dir)}`;
}

/** 读取指定会话与浏览目录缓存的展开路径列表（供单测核验）。 */
export function getCachedExpandedDirs(sessionId: string, dir: string): readonly string[] {
  return dirBrowserStateCache.get(dirBrowserCacheKey(sessionId, dir))?.expanded ?? [];
}

/** 清空全部目录浏览状态缓存（功能行停用或单测重置时调用）。 */
export function clearDirBrowserStateCache(): void {
  dirBrowserStateCache.clear();
  clearOpenInAppCache();
}

registerDirBrowserCacheCleaner(clearDirBrowserStateCache);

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
  readonly useSessions?: <T>(selector: (state: SessionDirectoryStateLike) => T) => T;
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
  onNotify?: (message: string, ok?: boolean) => void,
) {
  function DirBrowserTabTitle(props: DirBrowserSlotProps) {
    const info = props.useTabInfo();
    const dir = resolveDirParam(info.tab, info.navigation);
    const label =
      dir === '' ? t('sidebarFileTools.ops.dirBrowser.title') : basenameOfPath(dir) || dir;
    return (
      <>
        <FileTypeIcon kind="folder" size={16} className="dsh-sft-dir-title-icon" />
        {label}
      </>
    );
  }

  function DirBrowserTabBody(props: DirBrowserSlotProps) {
    const info = props.useTabInfo();
    const { tab, panel, navigation } = info;
    const sessionId = props.sessionId ?? sidebarRight?.mounted?.getSnapshot?.() ?? '';
    const cwd = props.useSessions?.((s) => selectSessionDirectory(s, sessionId));
    const dir = resolveDirParam(tab, navigation);
    const rootKey = treeRootKeyOf(dir);

    const cacheKey = dir === '' ? '' : dirBrowserCacheKey(sessionId, dir);
    const initialCached = cacheKey === '' ? undefined : dirBrowserStateCache.get(cacheKey);
    const [expanded, setExpanded] = useState<readonly string[]>(
      () => initialCached?.expanded ?? [],
    );
    const [levels, setLevels] = useState<Readonly<Record<string, DirLevelRecord>>>(
      () => initialCached?.levels ?? {},
    );
    const [reloadTick, setReloadTick] = useState(0);

    const contextMenu = props.useContextMenu?.();

    // 同步展开态与已加载层级回模块级缓存，切 Tab 返回时无缝恢复
    useEffect(() => {
      if (cacheKey === '') return;
      dirBrowserStateCache.set(cacheKey, { expanded, levels });
    }, [cacheKey, expanded, levels]);

    const loadDirectory = useCallback(
      async (dirToLoad: string, signal?: AbortSignal, silent = false) => {
        if (dirToLoad === '') return;
        setLevels((prev) => {
          // 静默刷新已有条目时保持旧列表可见，避免先切入 loading 占位造成闪烁
          if (silent && prev[dirToLoad]?.kind === 'ready') return prev;
          return { ...prev, [dirToLoad]: { kind: 'loading' } };
        });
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

    // 挂载或切换浏览目录时恢复该目录缓存的展开态，并静默校验根目录与已展开子目录
    useEffect(() => {
      ensureDirBrowserStyle();
      if (dir === '') {
        setExpanded([]);
        setLevels({});
        return;
      }
      const cached = dirBrowserStateCache.get(cacheKey);
      const nextExpanded = cached?.expanded ?? [];
      const nextLevels = cached?.levels ?? {};
      setExpanded(nextExpanded);
      setLevels(nextLevels);

      const controller = new AbortController();
      const targets = [dir, ...nextExpanded];
      for (const target of targets) {
        const hasCachedReady = nextLevels[target]?.kind === 'ready';
        void loadDirectory(target, controller.signal, hasCachedReady);
      }
      return () => {
        controller.abort();
      };
    }, [cacheKey, dir, loadDirectory]);

    // 手动刷新或外部文件操作完成时静默重载根目录与所有当前已展开子目录（零闪烁）
    useEffect(() => {
      if (reloadTick === 0 || dir === '') return;
      const controller = new AbortController();
      const targets = [dir, ...expanded];
      for (const target of targets) {
        void loadDirectory(target, controller.signal, true);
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
          void loadDirectory(entry.path, undefined, levels[entry.path]?.kind === 'ready');
        }
      },
      [levels, loadDirectory],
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

      if (dir !== '' && !(dir in levels)) {
        directories[rootKey] = { loading: true };
      }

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
          <Tooltip label={t('sidebarFileTools.ops.dirBrowser.reload')} side="bottom" delayMs={500}>
            <button
              type="button"
              className="dsh-sft-dir-tool"
              aria-label={t('sidebarFileTools.ops.dirBrowser.reload')}
              data-files-reload=""
              data-dsh-sft-dir-reload="true"
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <IconRefreshOutlineRegular />
            </button>
          </Tooltip>
          <div className="dsh-sft-dir-external-actions">
            <DirOpenInAppAction absolutePath={dir} t={t} onNotify={onNotify} />
          </div>
        </div>
        <div className="dsh-sft-dir-content" data-files-content="">
          <aside className="dsh-sft-dir-navigator" data-files-state="tree" data-files-root={dir}>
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
          </aside>
        </div>
      </div>
    );
  }

  return { DirBrowserTabTitle, DirBrowserTabBody };
}
