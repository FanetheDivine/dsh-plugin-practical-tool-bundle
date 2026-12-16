/**
 * Worktree 目录配置服务与路由：管理 `@deepseek-ai/dsh-experimental-worktree` 的 `directory` 配置，
 * 默认值为 `worktrees`。支持启动时自动初始化宿主未显式配置的 `worktree` 行，以及经 `configEditor` 持久化热重载。
 */
import type {
  CompactionConnectionLike,
  CompactionLoaderEntryLike,
  CompactionLoaderLike,
  ConfigEditorEntryLike,
  ConfigEditorLike,
} from '../compaction-config.ts';
import { ROW_IDS, WORKTREE_CONFIG_PATH } from '../rows.ts';
import { isRecord, jsonResponse } from '../utils.ts';

/** 官方 Worktree 服务包名。 */
export const WORKTREE_PACKAGE_NAME = '@deepseek-ai/dsh-experimental-worktree';

/** 宿主中 Worktree 行的常规 id。 */
export const WORKTREE_ROW_ID = 'worktree';

/** 本包约定的 Worktree 目录默认值，替代宿主默认的 `.agents/worktrees`。 */
export const DEFAULT_WORKTREE_DIRECTORY = 'worktrees';

/** 默认 Worktree 配置对象。 */
export const DEFAULT_WORKTREE_CONFIG: Readonly<WorktreeConfig> = Object.freeze({
  directory: DEFAULT_WORKTREE_DIRECTORY,
});

/** `FiberState.ACTIVE` 枚举序号。 */
const FIBER_ACTIVE = 2;

/** `FiberState.LOADING` 枚举序号。 */
const FIBER_LOADING = 1;

/** Worktree 配置对象。 */
export interface WorktreeConfig {
  readonly directory: string;
}

/** Worktree 配置状态快照。 */
export interface WorktreeConfigSnapshot {
  readonly available: boolean;
  readonly hostRowActive: boolean;
  readonly writable: boolean;
  readonly config: WorktreeConfig;
  readonly defaults: WorktreeConfig;
}

/** Worktree 配置更新结果。 */
export type WorktreeUpdateResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: 'invalid-request' | 'unavailable' | 'apply-failed';
      readonly message?: string;
    };

/** Worktree 目录配置服务接口。 */
export interface WorktreeConfigService {
  snapshot(): WorktreeConfigSnapshot;
  update(payload: unknown): Promise<WorktreeUpdateResult>;
  ensureDefaultApplied(): Promise<boolean>;
}

/** Worktree 目录配置服务依赖注入项。 */
export interface WorktreeConfigDeps {
  readonly loader: () => CompactionLoaderLike | undefined;
  readonly configEditor: () => ConfigEditorLike | undefined;
  readonly initialConfig?: unknown;
}

/**
 * 校验 Worktree 目录路径是否合法。
 * 规则与 `@deepseek-ai/dsh-experimental-worktree` 的 `relativePath` 一致：非空相对路径，不含 `\` 与 `:`，分段不含空段、`.` 或 `..`。
 * @param value - 待校验值。
 */
export function isValidWorktreeDirectory(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.includes('\\') || value.includes(':')) return false;
  return value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

/**
 * 解析并校验 Worktree 配置更新载荷。
 * @param payload - 原始请求体。
 * @returns 合法的 Worktree 配置，或 `undefined`。
 */
export function parseWorktreeConfigUpdate(payload: unknown): WorktreeConfig | undefined {
  if (!isRecord(payload)) return undefined;
  if (typeof payload.directory !== 'string') return undefined;
  const directory = payload.directory.trim();
  if (!isValidWorktreeDirectory(directory)) return undefined;
  return { directory };
}

/** 从 `official-features` 行原始配置中提取已保存的 Worktree 目录，缺省返回默认 `worktrees`。 */
export function readWorktreeFromOfficialConfig(raw: unknown): WorktreeConfig {
  if (!isRecord(raw) || !isRecord(raw.worktree)) return { ...DEFAULT_WORKTREE_CONFIG };
  const dir = typeof raw.worktree.directory === 'string' ? raw.worktree.directory.trim() : '';
  if (isValidWorktreeDirectory(dir)) return { directory: dir };
  return { ...DEFAULT_WORKTREE_CONFIG };
}

/** 从宿主 `worktree` 行配置中提取显式设置的 `directory`；未显式设置或非法时返回 `undefined`。 */
function readExplicitHostDirectory(raw: unknown): string | undefined {
  if (!isRecord(raw) || typeof raw.directory !== 'string') return undefined;
  const trimmed = raw.directory.trim();
  return isValidWorktreeDirectory(trimmed) ? trimmed : undefined;
}

/** 判断一条条目是否对应 `@deepseek-ai/dsh-experimental-worktree` 宿主行。 */
function isWorktreeEntry(entry: {
  readonly id?: string;
  readonly options?: { readonly id?: string; readonly name?: string };
}): boolean {
  if (entry.options?.name === WORKTREE_PACKAGE_NAME) return true;
  if (entry.options?.id === WORKTREE_ROW_ID) return true;
  if (entry.id === WORKTREE_ROW_ID) return true;
  return typeof entry.id === 'string' && entry.id.endsWith(`:${WORKTREE_ROW_ID}`);
}

/** 判断一条条目是否对应本包 `official-features` 行。 */
function isOfficialFeaturesEntry(entry: {
  readonly id?: string;
  readonly options?: { readonly id?: string };
}): boolean {
  const rowId = ROW_IDS.officialFeatures;
  return (
    entry.options?.id === rowId ||
    entry.id === rowId ||
    (typeof entry.id === 'string' && entry.id.endsWith(`:${rowId}`))
  );
}

/** 在 loader 中查找宿主 `worktree` 行。 */
function findWorktreeLoaderEntry(
  loader: CompactionLoaderLike | undefined,
): CompactionLoaderEntryLike | undefined {
  if (loader === undefined) return undefined;
  let fallback: CompactionLoaderEntryLike | undefined;
  for (const entry of loader.entries()) {
    if (entry.options?.name === WORKTREE_PACKAGE_NAME) return entry;
    if (fallback === undefined && isWorktreeEntry(entry)) fallback = entry;
  }
  return fallback;
}

/** 在 loader 中查找 `official-features` 行。 */
function findOfficialLoaderEntry(
  loader: CompactionLoaderLike | undefined,
): CompactionLoaderEntryLike | undefined {
  if (loader === undefined) return undefined;
  let fallback: CompactionLoaderEntryLike | undefined;
  for (const entry of loader.entries()) {
    if (entry.options?.id === ROW_IDS.officialFeatures || entry.id === ROW_IDS.officialFeatures) {
      return entry;
    }
    if (fallback === undefined && isOfficialFeaturesEntry(entry)) fallback = entry;
  }
  return fallback;
}

/** 在 configEditor 中查找宿主 `worktree` 编辑条目。 */
function findWorktreeEditorEntry(
  editor: ConfigEditorLike | undefined,
): ConfigEditorEntryLike | undefined {
  if (editor === undefined || typeof editor.entries !== 'function') return undefined;
  const entries = editor.entries();
  return (
    entries.find((entry) => entry.options?.name === WORKTREE_PACKAGE_NAME) ??
    entries.find((entry) => isWorktreeEntry(entry))
  );
}

/** 在 configEditor 中查找本包 `official-features` 编辑条目。 */
function findOfficialEditorEntry(
  editor: ConfigEditorLike | undefined,
): ConfigEditorEntryLike | undefined {
  if (editor === undefined || typeof editor.entries !== 'function') return undefined;
  return editor.entries().find((entry) => isOfficialFeaturesEntry(entry));
}

/** 判断 loader 条目是否处于运行中。 */
function isEntryActive(entry: CompactionLoaderEntryLike | undefined): boolean {
  if (entry === undefined || entry.disabled) return false;
  const state = entry.fiber?.state;
  return state === FIBER_ACTIVE || state === FIBER_LOADING;
}

/** 把未知异常转成可读字符串。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 构造 Worktree 目录配置服务。
 * @param deps - 宿主 `loader`、`configEditor` 与当前行启动配置。
 */
export function createWorktreeConfigService(deps: WorktreeConfigDeps): WorktreeConfigService {
  let override: WorktreeConfig | undefined;

  const snapshot = (): WorktreeConfigSnapshot => {
    const loader = deps.loader();
    const officialEntry = findOfficialLoaderEntry(loader);
    const worktreeEntry = findWorktreeLoaderEntry(loader);
    const editor = deps.configEditor();
    const worktreeEditorEntry = findWorktreeEditorEntry(editor);
    const officialEditorEntry = findOfficialEditorEntry(editor);

    const available = officialEntry === undefined ? true : isEntryActive(officialEntry);
    const hostRowActive = isEntryActive(worktreeEntry);
    const writable =
      available &&
      editor !== undefined &&
      (worktreeEditorEntry !== undefined || officialEditorEntry !== undefined);

    const hostDir = readExplicitHostDirectory(
      worktreeEntry?.options?.config ?? worktreeEditorEntry?.options?.config,
    );
    const officialRaw =
      officialEntry?.options?.config ?? officialEditorEntry?.options?.config ?? deps.initialConfig;
    const officialConfig = readWorktreeFromOfficialConfig(officialRaw);
    const config: WorktreeConfig =
      override ?? (hostDir !== undefined ? { directory: hostDir } : officialConfig);

    return {
      available,
      hostRowActive,
      writable,
      config,
      defaults: { ...DEFAULT_WORKTREE_CONFIG },
    };
  };

  const ensureDefaultApplied = async (): Promise<boolean> => {
    const loader = deps.loader();
    const worktreeEntry = findWorktreeLoaderEntry(loader);
    if (!isEntryActive(worktreeEntry)) return false;
    const explicitHostDir = readExplicitHostDirectory(worktreeEntry?.options?.config);
    if (explicitHostDir !== undefined) return false;

    const editor = deps.configEditor();
    const worktreeEditorEntry = findWorktreeEditorEntry(editor);
    if (editor === undefined || worktreeEditorEntry === undefined) return false;
    if (readExplicitHostDirectory(worktreeEditorEntry.options?.config) !== undefined) return false;

    const officialEntry = findOfficialLoaderEntry(loader);
    const desired = readWorktreeFromOfficialConfig(
      officialEntry?.options?.config ?? deps.initialConfig,
    );

    let applied = false;
    await editor.edit(worktreeEditorEntry, (current) => {
      if (readExplicitHostDirectory(current) !== undefined) return current;
      applied = true;
      return { ...current, directory: desired.directory };
    });
    if (applied) override = desired;
    return applied;
  };

  const update = async (payload: unknown): Promise<WorktreeUpdateResult> => {
    const parsed = parseWorktreeConfigUpdate(payload);
    if (parsed === undefined) {
      return { ok: false, error: 'invalid-request' };
    }
    const loader = deps.loader();
    const officialEntry = findOfficialLoaderEntry(loader);
    if (officialEntry !== undefined && !isEntryActive(officialEntry)) {
      return {
        ok: false,
        error: 'unavailable',
        message: 'official-features row is not active',
      };
    }
    const editor = deps.configEditor();
    const worktreeEditorEntry = findWorktreeEditorEntry(editor);
    const officialEditorEntry = findOfficialEditorEntry(editor);
    if (
      editor === undefined ||
      (worktreeEditorEntry === undefined && officialEditorEntry === undefined)
    ) {
      return { ok: false, error: 'unavailable', message: 'configEditor unavailable' };
    }

    try {
      if (worktreeEditorEntry !== undefined) {
        await editor.edit(worktreeEditorEntry, (current) => ({
          ...current,
          directory: parsed.directory,
        }));
      }
      if (officialEditorEntry !== undefined) {
        await editor.edit(officialEditorEntry, (current) => ({
          ...current,
          worktree: {
            ...(isRecord(current.worktree) ? current.worktree : {}),
            directory: parsed.directory,
          },
        }));
      }
      override = parsed;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: 'apply-failed', message: messageOf(error) };
    }
  };

  return { snapshot, update, ensureDefaultApplied };
}

/** 安全解析 JSON 请求体。 */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/**
 * 注册 `GET` / `POST /api/dsh-practical-tools/worktree-config` 路由。
 * @param connection - 宿主 connection 服务。
 * @param service - Worktree 目录配置服务。
 * @returns 路由卸载函数。
 */
export function registerWorktreeConfigRoutes(
  connection: CompactionConnectionLike,
  service: WorktreeConfigService,
): () => void {
  const read = (): Response => jsonResponse({ ok: true, ...service.snapshot() });

  const write = async (request: Request): Promise<Response> => {
    const payload = await readJson(request);
    const result = await service.update(payload);
    if (!result.ok) {
      const status =
        result.error === 'invalid-request' ? 400 : result.error === 'unavailable' ? 409 : 500;
      return jsonResponse(result, status);
    }
    return jsonResponse({ ok: true, ...service.snapshot() });
  };

  const off = connection.fetch.register({
    path: WORKTREE_CONFIG_PATH,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: (request) => (request.method === 'POST' ? write(request) : read()),
  });
  return () => {
    off();
  };
}
