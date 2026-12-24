/**
 * 任意目录浏览扩展 Tab（US3 / P-001）：
 * 复用 DSH 原生 `FileTypeIcon`、`PathLabel`、`Tooltip`、`StateDot`、`Button`、线性图标
 * 与 `renderFactorySlot('sidebar.files.tree', ...)` 原生文件树工厂，
 * 顶栏能力与搜索交互对齐官方 `files` Tab，支持浏览与搜索工作区子目录及工作区外任意可读目录。
 */
import {
  Button,
  FileTypeIcon,
  IconInfoOutlineRegular,
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  PathLabel,
  StateDot,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PracticalToolKey } from '../locales.ts';
import { clearOpenInAppCache, DirOpenInAppAction } from './dir-open-in-app.tsx';
import { DirSearchBar, DirSearchSettingsPanel } from './dir-search-bar.tsx';
import {
  buildDirSearchTree,
  type DirSearchPreferences,
  type DirSearchState,
  type ExclusionRule,
  enabledPaths,
  readDirSearchPreferences,
  resolveEmptyHintKey,
  writeDirSearchPreferences,
} from './dir-search-model.ts';
import {
  basenameOfPath,
  buildSessionFileAddress,
  normalizePosixPath,
  pathCompareKey,
} from './draft-store.ts';
import {
  apiListDirectory,
  apiSearchDirectory,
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

/** 复刻宿主 `FilesBody`、`FileNavigator`、`SearchSettings` 与 `OpenTargetButton` 的布局与样式。 */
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
  --files-search-bar-height: 42px;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
  background: var(--dsw-alias-bg-base);
  border-left: 0;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-bar {
  flex: 0 0 auto;
  box-sizing: border-box;
  height: var(--files-search-bar-height);
  padding: 8px 8px 4px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-field {
  display: flex;
  gap: 2px;
  align-items: center;
  box-sizing: border-box;
  height: 100%;
  padding: 0 2px;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md, 8px);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-field:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-tool {
  width: 24px;
  height: 24px;
  padding: 4px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-tool svg {
  width: 14px;
  height: 14px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0 4px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  background: transparent;
  border: none;
  outline: none;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-input::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-input::-webkit-search-cancel-button {
  display: none;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-status {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: center;
  min-height: 18px;
  margin: 0;
  padding: 2px 18px 0;
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-status-idle {
  min-height: 0;
  padding: 0;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-status-line {
  display: block;
  min-width: 0;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-spinner {
  flex: none;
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
[data-dsh-sft-dir-page] .dsh-sft-dir-note {
  margin: 0;
  padding: 3px 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-empty-note {
  display: flex;
  align-items: center;
  gap: 2px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-info-btn {
  flex: none;
  width: 20px;
  height: 20px;
  margin-block: -2px;
  padding: 0;
  color: var(--dsw-alias-label-caption);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-failure {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: flex-start;
  padding-bottom: 6px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-search-retry {
  margin-left: 10px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings {
  position: absolute;
  top: var(--files-search-bar-height);
  right: 8px;
  bottom: 8px;
  left: 8px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 6px 4px 6px 10px;
  background: var(--dsw-alias-bg-base);
  border-radius: var(--dsw-radius-lg, 12px);
  outline: none;
  box-shadow: var(--dsw-elevation-prominent);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings-header {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
  align-items: center;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings-title {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 500;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings-desc {
  flex: 0 0 auto;
  margin: 0 0 4px;
  padding-right: 6px;
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: center;
  box-sizing: border-box;
  min-height: 32px;
  margin: 0;
  padding: 0 0 0 2px;
  border-top: 0.5px solid var(--dsw-alias-border-l3);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings-option {
  border-top: none;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-add-rule {
  padding-right: 6px;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-add-icon {
  flex: 0 0 auto;
  color: var(--dsw-alias-label-tertiary);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-add-rule:focus-within {
  border-top-color: var(--dsw-alias-state-business-primary);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  background: transparent;
  border: none;
  outline: none;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-input::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-settings-error {
  flex: 0 0 auto;
  margin: 0 0 4px;
  color: var(--dsw-alias-state-error-primary);
  font: var(--dsw-font-xxs-12);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rules {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  overscroll-behavior: contain;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-label {
  display: flex;
  flex: 1 1 auto;
  gap: 6px;
  align-items: center;
  min-width: 0;
  cursor: pointer;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-check {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  margin: 0 1px;
  accent-color: var(--dsw-alias-state-business-primary);
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-name {
  min-width: 0;
  padding: 6px 0;
  overflow-wrap: anywhere;
}
[data-dsh-sft-dir-page] .dsh-sft-dir-rule-off .dsh-sft-dir-rule-name {
  color: var(--dsw-alias-label-tertiary);
}
@media (pointer: coarse) {
  [data-dsh-sft-dir-page] .dsh-sft-dir-search-tool {
    width: 32px;
    height: 32px;
  }
  [data-dsh-sft-dir-page] .dsh-sft-dir-navigator {
    --files-search-bar-height: 50px;
  }
  [data-dsh-sft-dir-page] .dsh-sft-dir-rule {
    min-height: 44px;
  }
  [data-dsh-sft-dir-page] .dsh-sft-dir-search-input,
  [data-dsh-sft-dir-page] .dsh-sft-dir-rule-input {
    font-size: 16px;
  }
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

/** 按「会话 + 浏览根目录」缓存的目录浏览与搜索状态快照，切 Tab 重挂后无缝恢复。 */
interface CachedDirBrowserState {
  expanded: readonly string[];
  levels: Readonly<Record<string, DirLevelRecord>>;
  searchBarOpen: boolean;
  searchQuery: string;
  searchExpanded: readonly string[];
  searchResult: DirSearchState;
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

/** 读取指定会话与浏览目录缓存的搜索快照（供单测核验）。 */
export function getCachedDirSearchState(
  sessionId: string,
  dir: string,
): { readonly searchBarOpen: boolean; readonly searchQuery: string } | undefined {
  const entry = dirBrowserStateCache.get(dirBrowserCacheKey(sessionId, dir));
  if (entry === undefined) return undefined;
  return { searchBarOpen: entry.searchBarOpen, searchQuery: entry.searchQuery };
}

/** 清空全部目录浏览与外部打开缓存（功能行停用或单测重置时调用）。 */
export function clearDirBrowserStateCache(): void {
  dirBrowserStateCache.clear();
  clearOpenInAppCache();
}

registerDirBrowserCacheCleaner(clearDirBrowserStateCache);

/** 宿主 `sidebar.files.tree` 工厂接受的条目结构。 */
export interface NativeTreeEntry {
  readonly path: string;
  readonly name: string;
  readonly meta?: {
    readonly kind?: 'file' | 'directory' | 'other';
  };
}

/** 宿主 `sidebar.files.tree` 工厂接受的目录状态结构。 */
export interface NativeTreeDirState {
  readonly loading?: true;
  readonly failure?: string;
  readonly truncated?: true;
  readonly omitted?: 'hidden' | 'unmatched';
}

/** 将已加载的目录层级组装为传给宿主 `sidebar.files.tree` 工厂的条目与目录状态，条目仅传 `meta.kind` 以对齐宿主原色样式。 */
export function buildDirBrowseTreeState(input: {
  readonly dir: string;
  readonly expanded: readonly string[];
  readonly levels: Readonly<Record<string, DirLevelRecord>>;
  readonly showHidden: boolean;
  readonly rootKey: string;
}): {
  readonly treeEntries: NativeTreeEntry[];
  readonly treeDirectories: Record<string, NativeTreeDirState>;
} {
  const { dir, expanded, levels, showHidden, rootKey } = input;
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
      const visibleItems = showHidden
        ? record.entries
        : record.entries.filter((item) => !item.hidden);
      const state: { truncated?: true; omitted?: 'hidden' } = {};
      if (record.truncated) state.truncated = true;
      if (!showHidden && record.entries.length > 0 && visibleItems.length === 0) {
        state.omitted = 'hidden';
      }
      directories[key] = state;
      for (const item of visibleItems) {
        entries.push({
          path: item.path,
          name: item.name,
          meta: { kind: item.type },
        });
      }
    }
  }
  return { treeEntries: entries, treeDirectories: directories };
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

/** 替换数字模板占位符 `{count}`。 */
function formatCountLabel(template: string, count: number): string {
  return template.replace('{count}', String(count));
}

/** 替换消息模板占位符 `{message}`。 */
function formatMessageLabel(template: string, message: string): string {
  return template.replace('{message}', message);
}

/** 在搜索输入框与文件树可见条目按钮之间按方向键移动焦点。 */
function moveFocusAlongNavigatorRows(navigatorEl: HTMLElement, step: 1 | -1): void {
  const candidates: HTMLElement[] = [];
  const searchInput = navigatorEl.querySelector<HTMLElement>('[data-files-search]');
  if (searchInput !== null) candidates.push(searchInput);
  for (const btn of navigatorEl.querySelectorAll<HTMLElement>(
    '[data-files-body] [data-files-path] > div > button',
  )) {
    candidates.push(btn);
  }
  if (candidates.length === 0) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const index = active === null ? -1 : candidates.indexOf(active);
  const nextIndex =
    index < 0
      ? step > 0
        ? 0
        : candidates.length - 1
      : Math.max(0, Math.min(candidates.length - 1, index + step));
  candidates[nextIndex]?.focus();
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
    const [searchBarOpen, setSearchBarOpen] = useState<boolean>(
      () => initialCached?.searchBarOpen ?? false,
    );
    const [searchQuery, setSearchQuery] = useState<string>(() => initialCached?.searchQuery ?? '');
    const [searchExpanded, setSearchExpanded] = useState<readonly string[]>(
      () => initialCached?.searchExpanded ?? [],
    );
    const [searchResult, setSearchResult] = useState<DirSearchState>(
      () => initialCached?.searchResult ?? { kind: 'idle' },
    );
    const [searching, setSearching] = useState(false);
    const [preferences, setPreferences] = useState<DirSearchPreferences>(() =>
      readDirSearchPreferences(dir),
    );
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [draftRules, setDraftRules] = useState<readonly ExclusionRule[]>(() => preferences.rules);
    const [reloadTick, setReloadTick] = useState(0);
    const [searchTick, setSearchTick] = useState(0);

    const searchToggleRef = useRef<HTMLButtonElement | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
    const navigatorRef = useRef<HTMLElement | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);

    const contextMenu = props.useContextMenu?.();
    const trimmedQuery = searchQuery.trim();
    const searchActive = trimmedQuery !== '';

    // 同步浏览态与搜索态回模块级缓存，切 Tab 返回时无缝恢复
    useEffect(() => {
      if (cacheKey === '') return;
      dirBrowserStateCache.set(cacheKey, {
        expanded,
        levels,
        searchBarOpen,
        searchQuery,
        searchExpanded,
        searchResult,
      });
    }, [cacheKey, expanded, levels, searchBarOpen, searchQuery, searchExpanded, searchResult]);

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

    // 挂载或切换浏览目录时恢复缓存状态与偏好，并静默校验根目录与已展开子目录
    useEffect(() => {
      ensureDirBrowserStyle();
      const loadedPrefs = readDirSearchPreferences(dir);
      setPreferences(loadedPrefs);
      setDraftRules(loadedPrefs.rules);
      setSettingsOpen(false);

      if (dir === '') {
        setExpanded([]);
        setLevels({});
        setSearchBarOpen(false);
        setSearchQuery('');
        setSearchExpanded([]);
        setSearchResult({ kind: 'idle' });
        return;
      }
      const cached = dirBrowserStateCache.get(cacheKey);
      const nextExpanded = cached?.expanded ?? [];
      const nextLevels = cached?.levels ?? {};
      setExpanded(nextExpanded);
      setLevels(nextLevels);
      setSearchBarOpen(cached?.searchBarOpen ?? false);
      setSearchQuery(cached?.searchQuery ?? '');
      setSearchExpanded(cached?.searchExpanded ?? []);
      setSearchResult(cached?.searchResult ?? { kind: 'idle' });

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

    // 手动刷新或外部文件操作完成时静默重载根目录与已展开子目录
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
        setSearchTick((n) => n + 1);
      });
    }, []);

    // 目录内递归文件名与相对路径搜索（每次新查询自动取消前次在途请求）
    const excludedRuleList = useMemo(() => enabledPaths(preferences.rules), [preferences.rules]);

    useEffect(() => {
      if (searchTick < 0 || dir === '' || trimmedQuery === '') {
        setSearching(false);
        setSearchResult({ kind: 'idle' });
        return;
      }
      const controller = new AbortController();
      setSearching(true);
      void apiSearchDirectory(
        {
          sessionId,
          path: dir,
          query: trimmedQuery,
          excludedPaths: excludedRuleList,
          includeHidden: preferences.showHidden,
          respectGitignore: preferences.respectGitignore,
        },
        controller.signal,
      ).then((res) => {
        if (controller.signal.aborted) return;
        setSearching(false);
        if (res.ok) {
          const built = buildDirSearchTree(dir, res.matches);
          setSearchExpanded(built.expanded);
          setSearchResult({
            kind: 'ready',
            query: trimmedQuery,
            matches: res.matches,
            truncated: res.truncated,
            incomplete: res.incomplete,
          });
        } else {
          setSearchResult({
            kind: 'failed',
            query: trimmedQuery,
            message: formatOpsError(res.error, t),
          });
        }
      });
      return () => {
        controller.abort();
      };
    }, [
      dir,
      excludedRuleList,
      preferences.respectGitignore,
      preferences.showHidden,
      searchTick,
      sessionId,
      trimmedQuery,
    ]);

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

    const onToggleSearchDir = useCallback((entry: NativeTreeEntry, nextExpanded: boolean) => {
      setSearchExpanded((prev) => {
        const exists = prev.includes(entry.path);
        if (nextExpanded && !exists) return [...prev, entry.path];
        if (!nextExpanded && exists) return prev.filter((item) => item !== entry.path);
        return prev;
      });
    }, []);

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

    const { treeEntries, treeDirectories } = useMemo(
      () =>
        buildDirBrowseTreeState({
          dir,
          expanded,
          levels,
          showHidden: preferences.showHidden,
          rootKey,
        }),
      [dir, expanded, levels, preferences.showHidden, rootKey],
    );

    const searchTree = useMemo(() => {
      if (searchResult.kind !== 'ready') {
        return { entries: [], expanded: [], directories: {} };
      }
      return buildDirSearchTree(dir, searchResult.matches);
    }, [dir, searchResult]);

    const rowTriggerProps = useCallback(
      (entry: NativeTreeEntry, kind: 'file' | 'directory') =>
        contextMenu?.getTriggerProps({
          kind,
          value: { sessionId, path: entry.path },
        }) ?? {},
      [contextMenu, sessionId],
    );

    const commitAndCloseSettings = useCallback(
      (refocusTrigger: boolean) => {
        setSettingsOpen(false);
        const saved = writeDirSearchPreferences(dir, { rules: draftRules });
        setPreferences(saved);
        if (refocusTrigger) {
          queueMicrotask(() => {
            settingsTriggerRef.current?.focus();
          });
        }
      },
      [dir, draftRules],
    );

    const handleToggleSettings = useCallback(() => {
      if (settingsOpen) {
        commitAndCloseSettings(false);
        return;
      }
      setDraftRules(preferences.rules);
      setSettingsOpen(true);
    }, [commitAndCloseSettings, preferences.rules, settingsOpen]);

    const handleToggleSearchBar = useCallback(() => {
      if (searchBarOpen) {
        if (settingsOpen) {
          const saved = writeDirSearchPreferences(dir, { rules: draftRules });
          setPreferences(saved);
          setSettingsOpen(false);
        }
        setSearchBarOpen(false);
        queueMicrotask(() => {
          searchToggleRef.current?.focus();
        });
        return;
      }
      setSearchBarOpen(true);
      queueMicrotask(() => {
        const input = searchInputRef.current;
        if (input !== null) {
          input.focus();
          if (input.value !== '') input.select();
        }
      });
    }, [dir, draftRules, searchBarOpen, settingsOpen]);

    const handleReload = useCallback(() => {
      setReloadTick((n) => n + 1);
      if (trimmedQuery !== '') {
        setSearchTick((n) => n + 1);
      }
    }, [trimmedQuery]);

    const handleNavigatorKeyDown = useCallback(
      (event: ReactKeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest('[data-files-search-settings]') !== null) return;
        if (event.key === 'Escape' && searchQuery !== '') {
          event.preventDefault();
          event.stopPropagation();
          setSearchQuery('');
          if (!searchBarOpen) {
            bodyRef.current?.focus();
          }
          return;
        }
        if (
          (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey &&
          navigatorRef.current !== null
        ) {
          event.preventDefault();
          moveFocusAlongNavigatorRows(navigatorRef.current, event.key === 'ArrowDown' ? 1 : -1);
        }
      },
      [searchBarOpen, searchQuery],
    );

    const rootTriggerProps =
      dir !== '' && sessionId !== ''
        ? (contextMenu?.getTriggerProps({ kind: 'directory', value: { sessionId, path: dir } }) ??
          {})
        : {};

    const emptyHintKey = resolveEmptyHintKey(preferences);
    const resultCount = searchResult.kind === 'ready' ? searchResult.matches.length : 0;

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
              onClick={handleReload}
            >
              <IconRefreshOutlineRegular />
            </button>
          </Tooltip>
          <Tooltip
            label={t('sidebarFileTools.ops.dirBrowser.search.placeholder')}
            side="bottom"
            delayMs={500}
          >
            <button
              ref={searchToggleRef}
              type="button"
              className="dsh-sft-dir-tool"
              aria-label={t('sidebarFileTools.ops.dirBrowser.search.placeholder')}
              aria-expanded={searchBarOpen}
              data-files-search-toggle=""
              data-dsh-sft-dir-search-toggle="true"
              onClick={handleToggleSearchBar}
            >
              <IconSearchOutlineRegular />
            </button>
          </Tooltip>
          <div className="dsh-sft-dir-external-actions">
            <DirOpenInAppAction absolutePath={dir} t={t} onNotify={onNotify} />
          </div>
        </div>
        <div className="dsh-sft-dir-content" data-files-content="">
          <aside
            ref={navigatorRef}
            className="dsh-sft-dir-navigator"
            data-files-state="tree"
            data-files-root={dir}
            onKeyDown={handleNavigatorKeyDown}
          >
            {searchBarOpen && (
              <DirSearchBar
                query={searchQuery}
                preferences={preferences}
                settingsOpen={settingsOpen}
                inputRef={searchInputRef}
                settingsTriggerRef={settingsTriggerRef}
                onQueryChange={setSearchQuery}
                onClearQuery={() => {
                  setSearchQuery('');
                }}
                onToggleSettings={handleToggleSettings}
                onToggleShowHidden={() => {
                  const saved = writeDirSearchPreferences(dir, {
                    showHidden: !preferences.showHidden,
                  });
                  setPreferences(saved);
                }}
                t={t}
              />
            )}
            {searchBarOpen && settingsOpen && (
              <DirSearchSettingsPanel
                rules={draftRules}
                respectGitignore={preferences.respectGitignore}
                triggerRef={settingsTriggerRef}
                onRespectGitignore={(next) => {
                  const saved = writeDirSearchPreferences(dir, { respectGitignore: next });
                  setPreferences(saved);
                }}
                onChangeRules={setDraftRules}
                onClose={commitAndCloseSettings}
                t={t}
              />
            )}
            <p
              className={
                searchActive
                  ? 'dsh-sft-dir-search-status'
                  : 'dsh-sft-dir-search-status dsh-sft-dir-search-status-idle'
              }
              data-files-search-status=""
              aria-live="polite"
            >
              {searchActive && (
                <>
                  {searchResult.kind === 'ready' && (
                    <span className="dsh-sft-dir-search-status-line">
                      {formatCountLabel(
                        t('sidebarFileTools.ops.dirBrowser.search.results'),
                        resultCount,
                      )}
                    </span>
                  )}
                  {searching && (
                    <StateDot state="ongoing" size={12} className="dsh-sft-dir-search-spinner" />
                  )}
                </>
              )}
            </p>
            <div
              ref={bodyRef}
              className="dsh-sft-dir-body"
              data-files-body=""
              data-files-view={searchActive ? 'search' : 'tree'}
              tabIndex={-1}
            >
              {searchActive ? (
                searchResult.kind === 'failed' ? (
                  <div className="dsh-sft-dir-search-failure">
                    <p className="dsh-sft-dir-note" data-files-row="search-failed">
                      {formatMessageLabel(
                        t('sidebarFileTools.ops.dirBrowser.search.failed'),
                        searchResult.message,
                      )}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="dsh-sft-dir-search-retry"
                      data-files-search-retry=""
                      onClick={() => {
                        setSearchTick((n) => n + 1);
                      }}
                    >
                      {t('sidebarFileTools.ops.dirBrowser.search.retry')}
                    </Button>
                  </div>
                ) : searchResult.kind === 'ready' ? (
                  <>
                    {searchResult.matches.length > 0 &&
                      props.renderFactorySlot?.('sidebar.files.tree', {
                        root: rootKey,
                        entries: searchTree.entries,
                        expanded: searchExpanded,
                        directories: searchTree.directories,
                        highlight: searchResult.query,
                        onToggle: onToggleSearchDir,
                        onOpen,
                        rowTriggerProps,
                      })}
                    {searchResult.matches.length === 0 && !searching && (
                      <div
                        className="dsh-sft-dir-note dsh-sft-dir-empty-note"
                        data-files-row="search-empty"
                      >
                        <span>{t('sidebarFileTools.ops.dirBrowser.search.empty')}</span>
                        {emptyHintKey !== undefined && (
                          <Tooltip label={t(emptyHintKey)} side="bottom" portal openOnClick>
                            <button
                              type="button"
                              className="dsh-sft-dir-tool dsh-sft-dir-info-btn"
                              aria-label={t(
                                'sidebarFileTools.ops.dirBrowser.search.emptyHint.label',
                              )}
                            >
                              <IconInfoOutlineRegular />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    )}
                    {searchResult.truncated && (
                      <p className="dsh-sft-dir-note" data-files-row="search-truncated">
                        {formatCountLabel(
                          t('sidebarFileTools.ops.dirBrowser.search.truncated'),
                          searchResult.matches.length,
                        )}
                      </p>
                    )}
                    {searchResult.incomplete && (
                      <p className="dsh-sft-dir-note" data-files-row="search-incomplete">
                        {t('sidebarFileTools.ops.dirBrowser.search.incomplete')}
                      </p>
                    )}
                  </>
                ) : null
              ) : (
                props.renderFactorySlot?.('sidebar.files.tree', {
                  root: rootKey,
                  entries: treeEntries,
                  expanded,
                  directories: treeDirectories,
                  onToggle,
                  onOpen,
                  rowTriggerProps,
                })
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return { DirBrowserTabTitle, DirBrowserTabBody };
}
