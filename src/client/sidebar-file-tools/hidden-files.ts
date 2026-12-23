/**
 * 隐藏项默认显示控制：
 * 通过宿主 `sidebar.right.pane.tab` 注册项调用 `setSearchPreferences` 为未手动关闭的工作区开启 `showHidden`，
 * 并记录用户对显示隐藏项按钮的手动关闭选择；不使用 MutationObserver，也不做 DOM 兜底同步。
 */

/** 本插件记录用户手动关闭隐藏项工作区的 localStorage 键。 */
export const MANUAL_HIDDEN_OFF_KEY = 'dsh.practical-tools.sft.manual-hidden-off.v1';

/** 宿主文件页在 `sidebar.right.pane.tab` 槽位中的注册键。 */
const HOST_FILES_TAB_KEY = '@deepseek-ai/dsh-client-ui-sidebar-files';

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

/**
 * 通过公开的 `ctx.slots.entries('sidebar.right.pane.tab')` 探测宿主 `ui-sidebar-files` 偏好桥接。
 * 若宿主内部注册结构不匹配或调用异常则返回 undefined。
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
        ...(typeof readPref === 'function'
          ? {
              getShowHidden: (cwd: string) => {
                try {
                  const value = readPref(cwd)?.getSnapshot?.()?.showHidden;
                  return typeof value === 'boolean' ? value : undefined;
                } catch {
                  return undefined;
                }
              },
            }
          : {}),
      };
    } catch {
      // 当前注册项不匹配或调用异常，继续检查下一项
    }
  }
  return undefined;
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

/** 安装隐藏项默认显示控制的可选参数。 */
export interface InstallHiddenFilesOptions {
  readonly getKnownCwds?: () => readonly string[];
  readonly subscribeCwds?: (onChange: () => void) => () => void;
  readonly slots?: SlotsEntriesLike | undefined;
  readonly preferencesBridge?: HostSearchPreferencesBridge | undefined;
  readonly storage?: StorageLike | undefined;
}

/** 对一组已知工作区目录开启 `showHidden`，跳过已手动关闭与已开启的目录。 */
export function syncHiddenFilesForCwds(options: {
  readonly cwds: readonly string[];
  readonly bridge: HostSearchPreferencesBridge | undefined;
  readonly storage: StorageLike | undefined;
}): void {
  const { cwds, bridge, storage } = options;
  if (bridge === undefined || cwds.length === 0) return;
  const manualOff = readManualHiddenOff(storage);
  for (const cwd of cwds) {
    if (cwd.trim() === '') continue;
    const key = workspaceKey(cwd);
    if (key === '' || manualOff.has(key)) continue;
    if (bridge.getShowHidden?.(cwd) === true) continue;
    bridge.setShowHidden(cwd, true);
  }
}

/** 安装隐藏项默认显示与工作区变化同步（无 DOM 依赖，可独立用于纯逻辑测试）。 */
export function installHiddenFilesSync(options: InstallHiddenFilesOptions = {}): () => void {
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

  /** 对未手动关闭的工作区通过宿主偏好桥接开启 showHidden；桥接不可用时静默跳过。 */
  const syncDefaultShowHidden = (): void => {
    syncHiddenFilesForCwds({
      cwds: getKnownCwds(),
      bridge: ensureBridge(),
      storage,
    });
  };

  const unsubscribeCwds = options.subscribeCwds?.(syncDefaultShowHidden);
  syncDefaultShowHidden();

  return () => {
    unsubscribeCwds?.();
  };
}

/**
 * 安装隐藏项默认显示与手动关闭记忆。
 * 不注册 MutationObserver，不注入隐藏目录样式，也不执行 DOM 兜底同步。
 */
export function installHiddenFilesEnhancement(options: InstallHiddenFilesOptions = {}): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const getKnownCwds = options.getKnownCwds ?? (() => []);
  const disposeSync = installHiddenFilesSync({
    ...options,
    storage,
    getKnownCwds,
  });

  /** 捕获用户对眼睛图标的真实点击，维护单工作区手动关闭记忆。 */
  const onDocumentClick = (event: MouseEvent): void => {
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

  return () => {
    disposeSync();
    document.removeEventListener('click', onDocumentClick, true);
  };
}
