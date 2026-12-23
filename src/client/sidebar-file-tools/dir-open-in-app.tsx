/**
 * 目录浏览 Tab 顶栏外部应用打开拆分按钮：
 * 消费宿主 `open-in-app/apps`、`open-in-app/icon/<id>` 与 `open-in-app/open` HTTP 路由，
 * 与 DSH 原生 `dsh-client-ui-open-in-app` 共用 `localStorage` 默认选择键并对齐紧凑拆分按钮样式。
 */
import {
  IconChevronDownOutlineRegular,
  IconRightUpOutlineRegular,
  Menu,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { PracticalToolKey } from '../locales.ts';

/** 与宿主 `dsh-client-ui-open-in-app` 共享的默认应用偏好存储键。 */
export const OPEN_IN_APP_CHOICE_STORAGE_KEY = 'dsh.open-in-app.choice';

/** 宿主支持目录打开的非本地化产品名映射。 */
const OPEN_IN_APP_PRODUCT_NAMES: Readonly<Record<string, string>> = {
  cursor: 'Cursor',
  vscode: 'VS Code',
  vscodeinsiders: 'VS Code Insiders',
  windsurf: 'Windsurf',
  zed: 'Zed',
  sublimetext: 'Sublime Text',
  xcode: 'Xcode',
  androidstudio: 'Android Studio',
  intellij: 'IntelliJ IDEA',
  pycharm: 'PyCharm',
  webstorm: 'WebStorm',
  phpstorm: 'PhpStorm',
  goland: 'GoLand',
  rider: 'Rider',
  rustrover: 'RustRover',
  fork: 'Fork',
  sourcetree: 'SourceTree',
  github: 'GitHub Desktop',
  tower: 'Tower',
  gitkraken: 'GitKraken',
  smartgit: 'SmartGit',
  sublimemerge: 'Sublime Merge',
  ghostty: 'Ghostty',
  warp: 'Warp',
  iterm: 'iTerm',
  kitty: 'Kitty',
  windowsterminal: 'Windows Terminal',
  gitbash: 'Git Bash',
  gnometerminal: 'GNOME Terminal',
  konsole: 'Konsole',
};

/** 需要随界面语言翻译的系统文件管理器与终端映射。 */
const OPEN_IN_APP_LOCALIZED_KEYS: Readonly<Record<string, PracticalToolKey>> = {
  finder: 'sidebarFileTools.ops.dirBrowser.openInApp.app.finder',
  explorer: 'sidebarFileTools.ops.dirBrowser.openInApp.app.explorer',
  filemanager: 'sidebarFileTools.ops.dirBrowser.openInApp.app.filemanager',
  terminal: 'sidebarFileTools.ops.dirBrowser.openInApp.app.terminal',
};

/** 单个可打开目录的外部应用描述。 */
export interface OpenInAppItem {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
}

/** 目录外部应用列表与默认应用解析结果。 */
export interface OpenInAppCatalog {
  readonly apps: readonly OpenInAppItem[];
  readonly preferred: OpenInAppItem | undefined;
}

/** 构造宿主应用图标相对路径。 */
export function openInAppIconUrl(appId: string): string {
  return `open-in-app/icon/${encodeURIComponent(appId)}`;
}

/** 解析单个受支持应用的展示名称，未知应用返回 `undefined`。 */
export function resolveOpenInAppLabel(
  appId: string,
  t: (key: PracticalToolKey) => string,
): string | undefined {
  const localizedKey = OPEN_IN_APP_LOCALIZED_KEYS[appId];
  if (localizedKey !== undefined) return t(localizedKey);
  return OPEN_IN_APP_PRODUCT_NAMES[appId];
}

/**
 * 过滤宿主返回的可用应用列表并确定当前默认应用。
 * @param availableIds - 宿主 `open-in-app/apps` 返回的应用 ID 列表。
 * @param choice - 本地保存的默认应用 ID。
 * @param t - 前端文案翻译函数。
 * @returns 去重后的可用应用清单及默认应用。
 */
export function resolveOpenInAppCatalog(
  availableIds: readonly string[],
  choice: string,
  t: (key: PracticalToolKey) => string,
): OpenInAppCatalog {
  const seen = new Set<string>();
  const apps: OpenInAppItem[] = [];
  for (const rawId of availableIds) {
    if (seen.has(rawId)) continue;
    const name = resolveOpenInAppLabel(rawId, t);
    if (name === undefined) continue;
    seen.add(rawId);
    apps.push({ id: rawId, name, icon: openInAppIconUrl(rawId) });
  }
  const preferred = apps.find((app) => app.id === choice) ?? apps[0];
  return { apps, preferred };
}

/** 获取浏览器默认 `localStorage`（纯 Node 环境下返回 `null`）。 */
function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 从存储读取上次选择的默认外部应用 ID。 */
export function readOpenInAppChoice(
  storage: Pick<Storage, 'getItem'> | null | undefined = defaultStorage(),
): string {
  if (storage === null || storage === undefined) return '';
  try {
    const value = storage.getItem(OPEN_IN_APP_CHOICE_STORAGE_KEY);
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/** 向存储持久化默认外部应用 ID，异常时静默忽略。 */
export function writeOpenInAppChoice(
  choice: string,
  storage: Pick<Storage, 'setItem'> | null | undefined = defaultStorage(),
): void {
  if (storage === null || storage === undefined) return;
  try {
    storage.setItem(OPEN_IN_APP_CHOICE_STORAGE_KEY, choice);
  } catch {
    // 隐私模式或配额受限时保持运行态可用
  }
}

/** 替换文案模板中的 `{app}` 占位符。 */
function formatAppLabel(template: string, appName: string): string {
  return template.replace('{app}', appName);
}

/** 模块级已探测应用列表缓存与并发去重。 */
let cachedAppIds: readonly string[] | null = null;
let inflightAppsPromise: Promise<readonly string[]> | null = null;
const choiceListeners = new Set<(choice: string) => void>();

/** 清空外部应用列表缓存与同页监听（功能行停用或单测重置时调用）。 */
export function clearOpenInAppCache(): void {
  cachedAppIds = null;
  inflightAppsPromise = null;
  choiceListeners.clear();
}

/** 拉取宿主已探测的本机可用目录应用 ID 列表（带缓存与并发去重）。 */
async function loadAvailableAppIds(): Promise<readonly string[]> {
  if (cachedAppIds !== null) return cachedAppIds;
  if (inflightAppsPromise !== null) return inflightAppsPromise;
  inflightAppsPromise = (async () => {
    try {
      const res = await fetch('open-in-app/apps', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json().catch(() => undefined)) as { apps?: unknown } | undefined;
      if (!Array.isArray(data?.apps)) return [];
      const ids = data.apps.filter((item): item is string => typeof item === 'string');
      cachedAppIds = ids;
      return ids;
    } catch {
      return [];
    } finally {
      inflightAppsPromise = null;
    }
  })();
  return inflightAppsPromise;
}

/** 广播默认外部应用更新至当前页面所有目录浏览 Tab。 */
function publishChoice(choice: string): void {
  writeOpenInAppChoice(choice);
  for (const listener of choiceListeners) {
    try {
      listener(choice);
    } catch {
      // 单个监听异常不影响其余 Tab 同步
    }
  }
}

/** 请求宿主使用指定应用打开目标目录。 */
async function launchOpenInApp(appId: string, absolutePath: string): Promise<boolean> {
  try {
    const res = await fetch('open-in-app/open', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app: appId, path: absolutePath }),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => undefined)) as { ok?: unknown } | undefined;
    return data?.ok === true;
  } catch {
    return false;
  }
}

/** 外部应用图标，加载失败时降级为宿主线性外链图标。 */
function AppIcon({ src, size = 14 }: { readonly src: string; readonly size?: number }): ReactNode {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return <IconRightUpOutlineRegular size={size} />;
  return (
    <img
      src={src}
      width={size}
      height={size}
      className="dsh-sft-open-app-icon"
      alt=""
      draggable={false}
      onError={() => {
        setFailedSrc(src);
      }}
    />
  );
}

/** 目录外部应用打开按钮入参。 */
export interface DirOpenInAppActionProps {
  readonly absolutePath: string;
  readonly t: (key: PracticalToolKey) => string;
  readonly onNotify?: ((message: string, ok?: boolean) => void) | undefined;
}

/**
 * 渲染与 DSH 原生 `OpenTargetButton` 对齐的 24px 紧凑目录外部打开拆分按钮。
 * 无可用应用或路径为空时返回 `null`。
 */
export function DirOpenInAppAction({
  absolutePath,
  t,
  onNotify,
}: DirOpenInAppActionProps): ReactNode {
  const [availableIds, setAvailableIds] = useState<readonly string[]>(() => cachedAppIds ?? []);
  const [choice, setChoice] = useState<string>(() => readOpenInAppChoice());
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const inflightRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (cachedAppIds !== null) {
      setAvailableIds(cachedAppIds);
    } else {
      void loadAvailableAppIds().then((ids) => {
        if (!cancelled) setAvailableIds(ids);
      });
    }
    const onLocalChoice = (next: string): void => {
      setChoice(next);
    };
    choiceListeners.add(onLocalChoice);
    const onStorage = (event: StorageEvent): void => {
      if (event.key === OPEN_IN_APP_CHOICE_STORAGE_KEY) {
        setChoice(typeof event.newValue === 'string' ? event.newValue : '');
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }
    return () => {
      cancelled = true;
      choiceListeners.delete(onLocalChoice);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }, []);

  const { apps, preferred } = resolveOpenInAppCatalog(availableIds, choice, t);

  const runOpen = useCallback(
    (appId: string, remember: boolean) => {
      if (absolutePath === '' || inflightRef.current) return;
      setMenuOpen(false);
      inflightRef.current = true;
      setBusy(true);
      void launchOpenInApp(appId, absolutePath)
        .then((ok) => {
          if (ok) {
            if (remember) publishChoice(appId);
          } else {
            onNotify?.(t('sidebarFileTools.ops.dirBrowser.openInApp.failed'), false);
          }
        })
        .finally(() => {
          inflightRef.current = false;
          setBusy(false);
        });
    },
    [absolutePath, onNotify, t],
  );

  if (absolutePath === '' || preferred === undefined) return null;

  const primaryLabel = formatAppLabel(
    t('sidebarFileTools.ops.dirBrowser.openInApp.title'),
    preferred.name,
  );
  const hasMenu = apps.length > 1;

  return (
    <Menu
      className="dsh-sft-open-menu-anchor"
      open={menuOpen && !busy && hasMenu}
      autoFocus
      portal
      dense
      align="end"
      onClose={() => {
        setMenuOpen(false);
      }}
      items={apps.map((app) => ({
        id: `app:${app.id}`,
        icon: <AppIcon key={app.icon} src={app.icon} />,
        label:
          app.id === preferred.id
            ? formatAppLabel(t('sidebarFileTools.ops.dirBrowser.openInApp.default'), app.name)
            : app.name,
      }))}
      onSelect={(itemId) => {
        if (itemId.startsWith('app:')) {
          runOpen(itemId.slice(4), true);
        }
      }}
      anchor={
        <div
          className="dsh-sft-open-split"
          data-open-target="directory"
          data-size="compact"
          data-state={busy ? 'busy' : 'idle'}
        >
          <Tooltip portal label={primaryLabel} side="bottom" delayMs={500}>
            <button
              type="button"
              className="dsh-sft-open-main"
              disabled={busy}
              aria-label={primaryLabel}
              data-dsh-sft-dir-open-app="true"
              onClick={() => {
                runOpen(preferred.id, false);
              }}
            >
              <AppIcon key={preferred.icon} src={preferred.icon} size={13} />
            </button>
          </Tooltip>
          {hasMenu && (
            <button
              type="button"
              className="dsh-sft-open-chevron"
              disabled={busy}
              aria-haspopup="menu"
              aria-expanded={menuOpen && !busy}
              aria-label={t('sidebarFileTools.ops.dirBrowser.openInApp.more')}
              data-dsh-sft-dir-open-app-more="true"
              onClick={() => {
                setMenuOpen((open) => !open);
              }}
            >
              <IconChevronDownOutlineRegular size={10} />
            </button>
          )}
        </div>
      }
    />
  );
}
