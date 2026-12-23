/**
 * 任意可读目录的纯 Node 递归文件名与相对路径搜索引擎：
 * 支持大小写不敏感匹配、隐藏项过滤、排除路径提前剪枝、`.gitignore` 规则解析及有界截断。
 */
import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** 单次搜索默认最多返回的匹配条数（与 DSH 原生搜索上限一致）。 */
export const DEFAULT_SEARCH_MAX_RESULTS = 512;

/** 单次搜索默认最多扫描的文件系统条目数（与 DSH 原生搜索上限一致）。 */
export const DEFAULT_SEARCH_MAX_ENTRIES = 100_000;

/** 搜索词最大长度限制。 */
export const MAX_SEARCH_QUERY_LENGTH = 512;

/** 始终跳过的版本控制元数据目录名。 */
export const VCS_METADATA_NAMES: ReadonlySet<string> = new Set([
  '.git',
  '.svn',
  '.hg',
  '.bzr',
  '.jj',
  '.sl',
]);

/** 单条目录搜索匹配结果。 */
export interface DirectorySearchMatch {
  readonly path: string;
  readonly type: 'file' | 'directory' | 'other';
}

/** 任意目录搜索入参。 */
export interface SearchDirectoryOptions {
  readonly rootDir: string;
  readonly query: string;
  readonly excludedPaths?: readonly string[] | undefined;
  readonly includeHidden?: boolean | undefined;
  readonly respectGitignore?: boolean | undefined;
  readonly maxResults?: number | undefined;
  readonly maxEntries?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** 任意目录搜索结果。 */
export interface SearchDirectoryOutcome {
  readonly matches: readonly DirectorySearchMatch[];
  readonly truncated: boolean;
  readonly incomplete: boolean;
}

/** 编译后的单条 `.gitignore` 规则。 */
export interface GitignoreRule {
  /** 规则所在 `.gitignore` 相对搜索根的子目录前缀（根目录或祖先规则为空串）。 */
  readonly basePrefix: string;
  /** 若规则来自搜索根的祖先目录，记录搜索根相对该祖先目录的前缀路径。 */
  readonly ancestorOffset: string;
  readonly negated: boolean;
  readonly directoryOnly: boolean;
  readonly anchored: boolean;
  readonly regex: RegExp;
}

/** 将单个 glob 片段转换为正则源字符串（不跨越 `/`）。 */
function globSegmentToRegex(segment: string): string {
  let out = '';
  let i = 0;
  while (i < segment.length) {
    const ch = segment[i] as string;
    if (ch === '\\' && i + 1 < segment.length) {
      out += escapeRegexChar(segment[i + 1] as string);
      i += 2;
      continue;
    }
    if (ch === '*') {
      out += '[^/]*';
      i += 1;
      continue;
    }
    if (ch === '?') {
      out += '[^/]';
      i += 1;
      continue;
    }
    if (ch === '[') {
      const close = segment.indexOf(']', i + 1);
      if (close > i + 1) {
        const body = segment.slice(i + 1, close).replace(/^!/, '^');
        out += `[${body}]`;
        i = close + 1;
        continue;
      }
    }
    out += escapeRegexChar(ch);
    i += 1;
  }
  return out;
}

/** 转义单个正则特殊字符。 */
function escapeRegexChar(ch: string): string {
  return /[.*+?^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch;
}

/** 将含 `**` 的 gitignore 路径模式编译为正则源字符串。 */
function globPathToRegex(pattern: string): string {
  const segments = pattern.split('/');
  const parts: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i] as string;
    if (seg === '**') {
      if (i === 0 && segments.length === 1) {
        parts.push('.*');
      } else if (i === 0) {
        parts.push('(?:.+/)?');
      } else if (i === segments.length - 1) {
        parts.push('/.*');
      } else {
        parts.push('(?:/.*)?/');
      }
    } else {
      const prev = i > 0 ? segments[i - 1] : undefined;
      const prefix = i === 0 || prev === '**' ? '' : '/';
      parts.push(`${prefix}${globSegmentToRegex(seg)}`);
    }
  }
  return `^${parts.join('')}$`;
}

/** 去除行尾未转义空格。 */
function stripTrailingUnescapedSpaces(line: string): string {
  let end = line.length;
  while (end > 0 && line[end - 1] === ' ') {
    let slashes = 0;
    let idx = end - 2;
    while (idx >= 0 && line[idx] === '\\') {
      slashes += 1;
      idx -= 1;
    }
    if (slashes % 2 === 1) break;
    end -= 1;
  }
  return line.slice(0, end);
}

/**
 * 将单行 `.gitignore` 文本编译为规则对象，空行与注释返回 `undefined`。
 * @param rawLine - `.gitignore` 原始单行文本。
 * @param basePrefix - 该 `.gitignore` 所在目录相对搜索根的路径前缀。
 * @param ancestorOffset - 当 `.gitignore` 来自祖先目录时，搜索根相对祖先目录的路径前缀。
 */
export function compileGitignorePattern(
  rawLine: string,
  basePrefix = '',
  ancestorOffset = '',
): GitignoreRule | undefined {
  const noCr = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
  const trimmed = stripTrailingUnescapedSpaces(noCr);
  if (trimmed === '' || trimmed.startsWith('#')) return undefined;

  let pattern = trimmed;
  let negated = false;
  if (pattern.startsWith('!')) {
    negated = true;
    pattern = pattern.slice(1);
  } else if (pattern.startsWith('\\#') || pattern.startsWith('\\!')) {
    pattern = pattern.slice(1);
  }
  if (pattern === '') return undefined;

  let directoryOnly = false;
  if (pattern.endsWith('/')) {
    directoryOnly = true;
    pattern = pattern.replace(/\/+$/, '');
  }
  if (pattern === '') return undefined;

  const hasLeadingSlash = pattern.startsWith('/');
  if (hasLeadingSlash) {
    pattern = pattern.replace(/^\/+/, '');
  }
  if (pattern === '') return undefined;

  const anchored = hasLeadingSlash || pattern.includes('/');
  const source = anchored ? globPathToRegex(pattern) : `^${globSegmentToRegex(pattern)}$`;
  return {
    basePrefix,
    ancestorOffset,
    negated,
    directoryOnly,
    anchored,
    regex: new RegExp(source),
  };
}

/** 解析整份 `.gitignore` 文件为有序规则列表。 */
export function parseGitignoreFile(
  content: string,
  basePrefix = '',
  ancestorOffset = '',
): readonly GitignoreRule[] {
  const rules: GitignoreRule[] = [];
  for (const line of content.split('\n')) {
    const rule = compileGitignorePattern(line, basePrefix, ancestorOffset);
    if (rule !== undefined) rules.push(rule);
  }
  return rules;
}

/** 计算给定相对路径在规则作用域下的有效匹配路径，越出作用域返回 `undefined`。 */
function scopedRelativePath(rule: GitignoreRule, relPath: string): string | undefined {
  if (rule.ancestorOffset !== '') {
    return `${rule.ancestorOffset}/${relPath}`;
  }
  if (rule.basePrefix === '') return relPath;
  const prefix = `${rule.basePrefix}/`;
  if (!relPath.startsWith(prefix)) return undefined;
  return relPath.slice(prefix.length);
}

/** 按 `.gitignore` 顺序覆盖语义判断相对路径是否被忽略（支持继承已忽略父目录状态）。 */
export function matchGitignoreRules(
  rules: readonly GitignoreRule[],
  relPath: string,
  isDir: boolean,
  initialIgnored = false,
): boolean {
  let ignored = initialIgnored;
  for (const rule of rules) {
    if (rule.directoryOnly && !isDir) continue;
    const scoped = scopedRelativePath(rule, relPath);
    if (scoped === undefined) continue;
    const subject = rule.anchored ? scoped : scoped.slice(scoped.lastIndexOf('/') + 1);
    if (rule.regex.test(subject)) {
      ignored = !rule.negated;
    }
  }
  return ignored;
}

/** 规范化排除路径条目（去前导/尾随 `/` 并统一分隔符）。 */
function normalizeExcludedList(excludedPaths: readonly string[] | undefined): readonly string[] {
  if (excludedPaths === undefined || excludedPaths.length === 0) return [];
  const out: string[] = [];
  for (const raw of excludedPaths) {
    if (typeof raw !== 'string') continue;
    const norm = raw.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    if (norm !== '') out.push(norm);
  }
  return out;
}

/** 判断相对路径或条目名是否命中字面排除规则。 */
export function isExcludedRelativePath(
  relPath: string,
  name: string,
  excludedPaths: readonly string[],
): boolean {
  for (const rule of excludedPaths) {
    if (rule.includes('/')) {
      if (relPath === rule || relPath.startsWith(`${rule}/`)) return true;
    } else if (name === rule) {
      return true;
    }
  }
  return false;
}

/** 尝试读取目录下的 `.gitignore` 文本，文件缺失或不可读返回 `undefined`。 */
async function tryReadGitignore(dirPath: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(dirPath, '.gitignore'), 'utf8');
  } catch {
    return undefined;
  }
}

/** 判断目录是否包含 `.git` 标记（仓库根边界）。 */
async function hasGitMarker(dirPath: string): Promise<boolean> {
  try {
    await stat(path.join(dirPath, '.git'));
    return true;
  } catch {
    return false;
  }
}

/** 沿父链收集搜索根所在 Git 仓库的祖先 `.gitignore` 规则（从外到内）。 */
async function loadAncestorGitignoreRules(rootDir: string): Promise<readonly GitignoreRule[]> {
  const ancestors: Array<{ readonly dir: string; readonly offset: string }> = [];
  let current = rootDir;
  let foundRepoRoot = await hasGitMarker(current);
  while (!foundRepoRoot) {
    const parent = path.dirname(current);
    if (parent === current) break;
    const offset = path.relative(parent, rootDir).replace(/\\/g, '/');
    ancestors.push({ dir: parent, offset });
    current = parent;
    foundRepoRoot = await hasGitMarker(current);
  }
  if (!foundRepoRoot) return [];

  const rules: GitignoreRule[] = [];
  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const item = ancestors[i];
    if (item === undefined) continue;
    const content = await tryReadGitignore(item.dir);
    if (content !== undefined) {
      rules.push(...parseGitignoreFile(content, '', item.offset));
    }
  }
  return rules;
}

/** 判断异常是否属于无权限访问。 */
function isPermissionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'EACCES' || code === 'EPERM';
}

/** 判断规则集内是否存在否定规则（用于决定是否允许直接跳过被忽略目录）。 */
function hasNegatedRule(rules: readonly GitignoreRule[]): boolean {
  return rules.some((rule) => rule.negated);
}

/**
 * 在任意可读目录内执行有界递归文件名与相对路径搜索。
 * 结果按路径深度升序再按字典序升序排列，与 DSH 原生搜索语义保持一致。
 */
export async function searchDirectory(
  options: SearchDirectoryOptions,
): Promise<SearchDirectoryOutcome> {
  const {
    rootDir,
    query,
    includeHidden = false,
    respectGitignore = true,
    maxResults = DEFAULT_SEARCH_MAX_RESULTS,
    maxEntries = DEFAULT_SEARCH_MAX_ENTRIES,
    signal,
  } = options;

  const trimmedQuery = query.trim();
  if (trimmedQuery === '') {
    return { matches: [], truncated: false, incomplete: false };
  }

  signal?.throwIfAborted();

  const needle = trimmedQuery.toLowerCase();
  const byPath = trimmedQuery.includes('/');
  const excluded = normalizeExcludedList(options.excludedPaths);
  const initialRules = respectGitignore ? await loadAncestorGitignoreRules(rootDir) : [];

  const matchesMap = new Map<string, DirectorySearchMatch>();
  let scanned = 0;
  let incomplete = false;

  interface QueueItem {
    readonly absDir: string;
    readonly relPrefix: string;
    readonly rules: readonly GitignoreRule[];
    readonly parentIgnored: boolean;
  }

  const queue: QueueItem[] = [
    { absDir: rootDir, relPrefix: '', rules: initialRules, parentIgnored: false },
  ];

  while (queue.length > 0) {
    signal?.throwIfAborted();
    const current = queue.shift();
    if (current === undefined) break;

    let activeRules = current.rules;
    if (respectGitignore) {
      const localIgnore = await tryReadGitignore(current.absDir);
      if (localIgnore !== undefined) {
        const parsed = parseGitignoreFile(localIgnore, current.relPrefix);
        if (parsed.length > 0) {
          activeRules = [...activeRules, ...parsed];
        }
      }
    }

    let entries: Dirent<string>[];
    try {
      entries = await readdir(current.absDir, { withFileTypes: true });
    } catch (error) {
      if (current.relPrefix === '') throw error;
      if (isPermissionError(error)) {
        incomplete = true;
        continue;
      }
      incomplete = true;
      continue;
    }

    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const allowNegatedSubtree = respectGitignore && hasNegatedRule(activeRules);

    for (const entry of entries) {
      signal?.throwIfAborted();
      const name = entry.name;
      if (VCS_METADATA_NAMES.has(name)) continue;
      if (!includeHidden && name.startsWith('.')) continue;

      const relPath = current.relPrefix === '' ? name : `${current.relPrefix}/${name}`;
      const isSymlink = entry.isSymbolicLink();
      const isDir = !isSymlink && entry.isDirectory();

      if (isExcludedRelativePath(relPath, name, excluded)) continue;

      const ignoredByGit =
        respectGitignore && matchGitignoreRules(activeRules, relPath, isDir, current.parentIgnored);
      if (ignoredByGit) {
        // 目录被忽略时，仅当存在否定规则才继续下钻以允许子项重新包含
        if (isDir && allowNegatedSubtree) {
          queue.push({
            absDir: path.join(current.absDir, name),
            relPrefix: relPath,
            rules: activeRules,
            parentIgnored: true,
          });
        }
        continue;
      }

      if (scanned >= maxEntries) {
        incomplete = true;
        break;
      }
      scanned += 1;

      const type: DirectorySearchMatch['type'] = isDir
        ? 'directory'
        : entry.isFile() || isSymlink
          ? 'file'
          : 'other';

      const subject = byPath ? relPath : name;
      if (subject.toLowerCase().includes(needle)) {
        matchesMap.set(relPath, { path: relPath, type });
      }

      if (isDir) {
        queue.push({
          absDir: path.join(current.absDir, name),
          relPrefix: relPath,
          rules: activeRules,
          parentIgnored: false,
        });
      }
    }

    if (scanned >= maxEntries && incomplete) break;
  }

  const sorted = [...matchesMap.values()].sort((a, b) => {
    const depthDiff = a.path.split('/').length - b.path.split('/').length;
    return depthDiff !== 0 ? depthDiff : a.path < b.path ? -1 : 1;
  });

  return {
    matches: sorted.slice(0, maxResults),
    truncated: sorted.length > maxResults,
    incomplete,
  };
}
