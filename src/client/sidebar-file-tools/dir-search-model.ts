/**
 * 目录浏览 Tab 搜索纯逻辑模型：
 * 维护与 DSH 原生对齐的排除规则校验、目录搜索偏好持久化（默认显示隐藏项）、
 * 搜索结果树构造与空结果提示键解析，不含 DOM 副作用。
 */
import type { PracticalToolKey } from '../locales.ts';
import type { OpsSearchMatch } from './file-ops-api.ts';
import { workspaceKey } from './hidden-files.ts';

/** 与 DSH 原生 `sidebar-files` 共享的搜索偏好存储键。 */
export const DIR_SEARCH_PREFERENCES_KEY = 'dsh.sidebar-files.workspace-search.v1';

/** 默认排除目录与系统元数据文件列表（与 DSH 原生 19 项保持一致）。 */
export const DEFAULT_EXCLUDED_PATHS: readonly string[] = [
  '.git',
  '.hg',
  '.next',
  '.pnpm-store',
  '.svn',
  '.turbo',
  '.yarn',
  'build',
  'coverage',
  'dist',
  'node_modules',
  '.DS_Store',
  '.Spotlight-V100',
  '.Trashes',
  '.fseventsd',
  'Thumbs.db',
  'desktop.ini',
  '$RECYCLE.BIN',
  'System Volume Information',
];

/** 单条搜索排除规则。 */
export interface ExclusionRule {
  readonly path: string;
  readonly enabled: boolean;
}

/** 排除规则校验失败原因。 */
export type RuleInvalidReason = 'empty' | 'nul' | 'absolute' | 'parent' | 'glob';

/** 排除规则归一化结果。 */
export type RulePathResult =
  | { readonly kind: 'ok'; readonly path: string }
  | { readonly kind: 'invalid'; readonly reason: RuleInvalidReason };

/** 单个目录的搜索偏好。 */
export interface DirSearchPreferences {
  readonly rules: readonly ExclusionRule[];
  readonly showHidden: boolean;
  readonly respectGitignore: boolean;
}

/** 目录搜索运行态快照。 */
export type DirSearchState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'ready';
      readonly query: string;
      readonly matches: readonly OpsSearchMatch[];
      readonly truncated: boolean;
      readonly incomplete: boolean;
    }
  | { readonly kind: 'failed'; readonly query: string; readonly message: string };

/** 构造给宿主 `sidebar.files.tree` 工厂的搜索树模型。 */
export interface DirSearchTreeModel {
  readonly entries: readonly {
    readonly path: string;
    readonly name: string;
    readonly meta: { readonly kind: 'file' | 'directory' | 'other'; readonly hidden: boolean };
  }[];
  readonly expanded: readonly string[];
  readonly directories: Readonly<Record<string, { readonly omitted?: 'unmatched' }>>;
}

/** 通配符检测正则。 */
const GLOB_CHARS = /[*?[\]{}!]/;

/**
 * 规范化用户输入的排除规则路径，拒绝空串、NUL、绝对路径、`.`/`..` 段与通配符。
 * @param input - 用户输入的原始路径文本。
 */
export function normalizeRulePath(input: string): RulePathResult {
  const slashed = input.trim().replace(/\\/g, '/');
  if (slashed === '') return { kind: 'invalid', reason: 'empty' };
  if (slashed.includes('\0')) return { kind: 'invalid', reason: 'nul' };
  const relative = slashed.replace(/\/{2,}/g, '/').replace(/^(?:\s|\.\/)+/, '');
  if (slashed.startsWith('/') || /^(?:\/|~|[A-Za-z]:)/.test(relative)) {
    return { kind: 'invalid', reason: 'absolute' };
  }
  const cleaned = relative.replace(/^(.*[^\s/])?[\s/]*$/s, '$1');
  if (GLOB_CHARS.test(cleaned)) return { kind: 'invalid', reason: 'glob' };
  if (cleaned === '') return { kind: 'invalid', reason: 'empty' };
  if (cleaned.split('/').some((seg) => seg === '.' || seg === '..')) {
    return { kind: 'invalid', reason: 'parent' };
  }
  return { kind: 'ok', path: cleaned };
}

/** 返回全新默认排除规则列表（全部启用）。 */
export function defaultRules(): ExclusionRule[] {
  return DEFAULT_EXCLUDED_PATHS.map((item) => ({ path: item, enabled: true }));
}

/** 返回目录搜索默认偏好（遵循插件默认显示隐藏项约定）。 */
export function defaultDirSearchPreferences(): DirSearchPreferences {
  return { rules: defaultRules(), showHidden: true, respectGitignore: true };
}

/** 将新规则置顶并启用；若已存在则去重并置顶启用。 */
export function addRule(
  rules: readonly ExclusionRule[],
  input: string,
):
  | { readonly kind: 'ok'; readonly rules: readonly ExclusionRule[] }
  | { readonly kind: 'invalid'; readonly reason: RuleInvalidReason } {
  const normalized = normalizeRulePath(input);
  if (normalized.kind === 'invalid') return normalized;
  const { path } = normalized;
  return {
    kind: 'ok',
    rules: [{ path, enabled: true }, ...rules.filter((rule) => rule.path !== path)],
  };
}

/** 移除指定路径的排除规则。 */
export function removeRule(
  rules: readonly ExclusionRule[],
  targetPath: string,
): readonly ExclusionRule[] {
  return rules.filter((rule) => rule.path !== targetPath);
}

/** 切换单条排除规则的启停状态。 */
export function setRuleEnabled(
  rules: readonly ExclusionRule[],
  targetPath: string,
  enabled: boolean,
): readonly ExclusionRule[] {
  return rules.map((rule) =>
    rule.path === targetPath && rule.enabled !== enabled ? { path: targetPath, enabled } : rule,
  );
}

/** 返回当前全部已启用排除规则的路径列表。 */
export function enabledPaths(rules: readonly ExclusionRule[]): string[] {
  return rules.filter((rule) => rule.enabled).map((rule) => rule.path);
}

/** 判断规则列表是否与默认规则列表完全一致（路径、顺序与启用态均相同）。 */
export function isDefaultRules(rules: readonly ExclusionRule[]): boolean {
  return (
    rules.length === DEFAULT_EXCLUDED_PATHS.length &&
    rules.every((rule, index) => rule.path === DEFAULT_EXCLUDED_PATHS[index] && rule.enabled)
  );
}

/** 从未知存储值安全解析单条规则数组。 */
function parseStoredRules(raw: readonly unknown[]): ExclusionRule[] {
  const parsed: ExclusionRule[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || !('path' in item) || !('enabled' in item)) {
      continue;
    }
    const { path, enabled } = item as { path: unknown; enabled: unknown };
    if (typeof path !== 'string' || typeof enabled !== 'boolean') continue;
    const normalized = normalizeRulePath(path);
    if (normalized.kind === 'invalid' || parsed.some((kept) => kept.path === normalized.path)) {
      continue;
    }
    parsed.push({ path: normalized.path, enabled });
  }
  return parsed;
}

/** 从未知存储条目解析目录搜索偏好，缺省或非法字段单字段回退默认值。 */
export function parseDirSearchPreferences(value: unknown): DirSearchPreferences {
  const defaults = defaultDirSearchPreferences();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return defaults;
  const record = value as Record<string, unknown>;
  const rules = Array.isArray(record.rules) ? parseStoredRules(record.rules) : defaults.rules;
  const showHidden =
    typeof record.showHidden === 'boolean' ? record.showHidden : defaults.showHidden;
  const respectGitignore =
    typeof record.respectGitignore === 'boolean'
      ? record.respectGitignore
      : defaults.respectGitignore;
  return { rules, showHidden, respectGitignore };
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

/** 读取指定目录的搜索偏好；存储异常或目录为空时回退默认值。 */
export function readDirSearchPreferences(
  dir: string,
  storage: Pick<Storage, 'getItem'> | null | undefined = defaultStorage(),
): DirSearchPreferences {
  const key = workspaceKey(dir);
  if (key === '' || storage === null || storage === undefined) {
    return defaultDirSearchPreferences();
  }
  try {
    const raw = storage.getItem(DIR_SEARCH_PREFERENCES_KEY);
    if (raw === null) return defaultDirSearchPreferences();
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return defaultDirSearchPreferences();
    }
    if (!Object.hasOwn(parsed, key)) return defaultDirSearchPreferences();
    return parseDirSearchPreferences((parsed as Record<string, unknown>)[key]);
  } catch {
    return defaultDirSearchPreferences();
  }
}

/**
 * 持久化指定目录的搜索偏好补丁，保留同存储内其他目录的偏好条目。
 * `showHidden` 始终写入明确布尔值以区分默认开启与用户手动关闭。
 */
export function writeDirSearchPreferences(
  dir: string,
  patch: Partial<DirSearchPreferences>,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = defaultStorage(),
): DirSearchPreferences {
  const current = readDirSearchPreferences(dir, storage);
  const next: DirSearchPreferences = { ...current, ...patch };
  const key = workspaceKey(dir);
  if (key === '' || storage === null || storage === undefined) return next;

  try {
    let book: Record<string, unknown> = {};
    const raw = storage.getItem(DIR_SEARCH_PREFERENCES_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        book = { ...(parsed as Record<string, unknown>) };
      }
    }
    const entry: Record<string, unknown> = { showHidden: next.showHidden };
    if (!isDefaultRules(next.rules)) {
      entry.rules = next.rules.map((rule) => ({ path: rule.path, enabled: rule.enabled }));
    }
    if (!next.respectGitignore) {
      entry.respectGitignore = false;
    }
    book[key] = entry;
    storage.setItem(DIR_SEARCH_PREFERENCES_KEY, JSON.stringify(book));
  } catch {
    // 存储受限时保留内存状态继续运行
  }
  return next;
}

/** 拼接搜索根目录键与子路径，兼容 POSIX `/` 根与 Windows 盘符根。 */
function joinTreePath(rootKey: string, relativePath: string): string {
  if (rootKey === '') return `/${relativePath}`;
  return `${rootKey}/${relativePath}`;
}

/**
 * 将后端返回的相对路径匹配列表构造成宿主 `sidebar.files.tree` 所需的展开树模型。
 * 自动补齐所有祖先目录并默认展开，对自身命中但无匹配子项的目录标 `omitted: 'unmatched'`。
 */
export function buildDirSearchTree(
  dir: string,
  matches: readonly OpsSearchMatch[],
): DirSearchTreeModel {
  const rootKey = dir.replace(/[/\\]+$/, '');
  const byPath = new Map<
    string,
    {
      readonly path: string;
      readonly name: string;
      readonly meta: { readonly kind: 'file' | 'directory' | 'other'; readonly hidden: boolean };
    }
  >();
  const dirHasChildren = new Set<string>();
  const expandedSet = new Set<string>();

  for (const match of matches) {
    const normalizedRel = match.path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    if (normalizedRel === '') continue;
    const parts = normalizedRel.split('/');
    let relAcc = '';
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i] as string;
      const parentAbs = relAcc === '' ? rootKey : joinTreePath(rootKey, relAcc);
      relAcc = relAcc === '' ? name : `${relAcc}/${name}`;
      const absPath = joinTreePath(rootKey, relAcc);
      const isLeaf = i === parts.length - 1;
      const kind: 'file' | 'directory' | 'other' = isLeaf ? match.type : 'directory';

      dirHasChildren.add(parentAbs);
      if (kind === 'directory' || !byPath.has(absPath)) {
        byPath.set(absPath, {
          path: absPath,
          name,
          meta: { kind, hidden: name.startsWith('.') },
        });
      }
      if (kind === 'directory') {
        expandedSet.add(absPath);
      }
    }
  }

  const directories: Record<string, { readonly omitted?: 'unmatched' }> = {};
  if (matches.length === 0) {
    directories[rootKey] = { omitted: 'unmatched' };
  }
  for (const dirPath of expandedSet) {
    directories[dirPath] = dirHasChildren.has(dirPath) ? {} : { omitted: 'unmatched' };
  }

  return {
    entries: [...byPath.values()],
    expanded: [...expandedSet],
    directories,
  };
}

/** 根据当前搜索过滤条件返回空结果说明词条键，无过滤生效时返回 `undefined`。 */
export function resolveEmptyHintKey(
  preferences: DirSearchPreferences,
): PracticalToolKey | undefined {
  const hiddenFiltered = !preferences.showHidden;
  const excludedFiltered = enabledPaths(preferences.rules).length > 0;
  const ignoredFiltered = preferences.respectGitignore;

  if (hiddenFiltered && excludedFiltered && ignoredFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.all';
  }
  if (hiddenFiltered && excludedFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.both';
  }
  if (hiddenFiltered && ignoredFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.hiddenIgnored';
  }
  if (excludedFiltered && ignoredFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.excludedIgnored';
  }
  if (hiddenFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.hidden';
  }
  if (excludedFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.excluded';
  }
  if (ignoredFiltered) {
    return 'sidebarFileTools.ops.dirBrowser.search.emptyHint.ignored';
  }
  return undefined;
}
