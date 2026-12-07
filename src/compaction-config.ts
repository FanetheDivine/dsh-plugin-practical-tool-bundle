/**
 * 压缩参数配置服务与路由：读取并修改本包 `compaction-config` 行（`@deepseek-ai/dsh-compaction-basic`）的
 * `thresholdRatio` 与 `retainRatio`，通过宿主 `configEditor` 持久化到 profile 并热重载生效。
 */
import { COMPACTION_CONFIG_PATH, ROW_IDS } from './rows.ts';
import type { Context } from './types.ts';
import { isRecord, jsonResponse } from './utils.ts';

/** 默认触发自动压缩的上下文窗口比例。 */
export const DEFAULT_THRESHOLD_RATIO = 0.4;

/** 默认逐字保留的近期对话比例。 */
export const DEFAULT_RETAIN_RATIO = 0.05;

/** 默认压缩参数对象。 */
export const DEFAULT_COMPACTION_CONFIG: Readonly<CompactionThresholds> = Object.freeze({
  thresholdRatio: DEFAULT_THRESHOLD_RATIO,
  retainRatio: DEFAULT_RETAIN_RATIO,
});

/** `FiberState.ACTIVE` 枚举序号。 */
const FIBER_ACTIVE = 2;

/** `FiberState.LOADING` 枚举序号。 */
const FIBER_LOADING = 1;

/** 压缩阈值参数对。 */
export interface CompactionThresholds {
  readonly thresholdRatio: number;
  readonly retainRatio: number;
}

/** 宿主 loader 条目的最小结构。 */
export interface CompactionLoaderEntryLike {
  readonly id: string;
  readonly disabled: boolean;
  readonly options?: { readonly id?: string; readonly config?: unknown };
  readonly fiber?: { readonly state: number } | undefined;
}

/** 宿主 loader 最小接口。 */
export interface CompactionLoaderLike {
  entries(): Iterable<CompactionLoaderEntryLike>;
}

/** 宿主 configEditor 条目最小结构。 */
export interface ConfigEditorEntryLike {
  readonly id?: string;
  readonly options?: { readonly id?: string; readonly config?: unknown };
}

/** 宿主 configEditor 最小接口。 */
export interface ConfigEditorLike {
  entries(): readonly ConfigEditorEntryLike[];
  edit(
    entry: ConfigEditorEntryLike,
    change: (
      current: Record<string, unknown>,
      inherited: Record<string, unknown>,
    ) => Record<string, unknown>,
  ): Promise<void>;
}

/** 路由注册所需的最小 connection 接口。 */
export interface CompactionConnectionLike {
  readonly fetch: {
    register(route: {
      path: string;
      methods: string[];
      requestBody: 'buffered';
      fetch: (request: Request) => Response | Promise<Response>;
    }): () => void;
  };
}

/** 一次读取返回的状态快照。 */
export interface CompactionConfigSnapshot {
  readonly available: boolean;
  readonly writable: boolean;
  readonly config: CompactionThresholds;
  readonly defaults: CompactionThresholds;
}

/** 一次写入操作结果。 */
export type CompactionUpdateResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: 'invalid-request' | 'unavailable' | 'apply-failed';
      readonly message?: string;
    };

/** 压缩配置服务接口。 */
export interface CompactionConfigService {
  snapshot(): CompactionConfigSnapshot;
  update(payload: unknown): Promise<CompactionUpdateResult>;
}

/** 服务依赖注入项。 */
export interface CompactionConfigDeps {
  readonly loader: () => CompactionLoaderLike | undefined;
  readonly configEditor: () => ConfigEditorLike | undefined;
}

/** 校验单个比例是否为有限数且落在 `(0, 1]` 区间。 */
export function isValidRatio(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1;
}

/**
 * 校验并提取压缩阈值参数对。
 * 规则与宿主 `@deepseek-ai/dsh-compaction-basic` 对齐：两者均在 `(0, 1]` 且 `retainRatio < thresholdRatio`。
 * @param value - 原始输入对象。
 * @returns 校验通过的阈值对，或 `undefined`。
 */
export function parseCompactionThresholds(value: unknown): CompactionThresholds | undefined {
  if (!isRecord(value)) return undefined;
  if (value.reset === true) return { ...DEFAULT_COMPACTION_CONFIG };
  const thresholdRatio = value.thresholdRatio;
  const retainRatio = value.retainRatio;
  if (!isValidRatio(thresholdRatio) || !isValidRatio(retainRatio)) return undefined;
  if (retainRatio >= thresholdRatio) return undefined;
  return { thresholdRatio, retainRatio };
}

/** 在 loader 中按行 id 查找 `compaction-config` 条目。 */
function findLoaderEntry(
  loader: CompactionLoaderLike | undefined,
): CompactionLoaderEntryLike | undefined {
  if (loader === undefined) return undefined;
  const rowId = ROW_IDS.compactionConfig;
  let suffixMatch: CompactionLoaderEntryLike | undefined;
  for (const entry of loader.entries()) {
    if (entry.options?.id === rowId || entry.id === rowId) return entry;
    if (suffixMatch === undefined && entry.id.endsWith(`:${rowId}`)) suffixMatch = entry;
  }
  return suffixMatch;
}

/** 在 configEditor 的可编辑条目列表中查找 `compaction-config`。 */
function findEditorEntry(editor: ConfigEditorLike | undefined): ConfigEditorEntryLike | undefined {
  if (editor === undefined || typeof editor.entries !== 'function') return undefined;
  const rowId = ROW_IDS.compactionConfig;
  return editor
    .entries()
    .find(
      (entry) =>
        entry.options?.id === rowId ||
        entry.id === rowId ||
        (typeof entry.id === 'string' && entry.id.endsWith(`:${rowId}`)),
    );
}

/** 从条目配置对象中读取有效阈值，缺省回落默认值 `0.4` / `0.05`。 */
function readThresholdsFromConfig(raw: unknown): CompactionThresholds {
  if (!isRecord(raw)) return { ...DEFAULT_COMPACTION_CONFIG };
  const thresholdRatio = isValidRatio(raw.thresholdRatio)
    ? raw.thresholdRatio
    : DEFAULT_THRESHOLD_RATIO;
  const retainRatio = isValidRatio(raw.retainRatio) ? raw.retainRatio : DEFAULT_RETAIN_RATIO;
  return { thresholdRatio, retainRatio };
}

/** 判断 loader 条目是否处于运行中。 */
function isEntryActive(entry: CompactionLoaderEntryLike | undefined): boolean {
  if (entry === undefined || entry.disabled) return false;
  const state = entry.fiber?.state;
  return state === FIBER_ACTIVE || state === FIBER_LOADING;
}

/** 把未知异常转成字符串。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 构造压缩参数配置服务。
 * @param deps - 宿主 `loader` 与 `configEditor` 读取器。
 */
export function createCompactionConfigService(deps: CompactionConfigDeps): CompactionConfigService {
  const snapshot = (): CompactionConfigSnapshot => {
    const loaderEntry = findLoaderEntry(deps.loader());
    const editor = deps.configEditor();
    const editorEntry = findEditorEntry(editor);
    const available = isEntryActive(loaderEntry);
    const writable = available && editor !== undefined && editorEntry !== undefined;
    const rawConfig = loaderEntry?.options?.config ?? editorEntry?.options?.config;
    return {
      available,
      writable,
      config: readThresholdsFromConfig(rawConfig),
      defaults: { ...DEFAULT_COMPACTION_CONFIG },
    };
  };

  const update = async (payload: unknown): Promise<CompactionUpdateResult> => {
    const parsed = parseCompactionThresholds(payload);
    if (parsed === undefined) {
      return { ok: false, error: 'invalid-request' };
    }
    const loaderEntry = findLoaderEntry(deps.loader());
    if (!isEntryActive(loaderEntry)) {
      return { ok: false, error: 'unavailable', message: 'compaction-config row is not active' };
    }
    const editor = deps.configEditor();
    const editorEntry = findEditorEntry(editor);
    if (editor === undefined || editorEntry === undefined) {
      return { ok: false, error: 'unavailable', message: 'configEditor unavailable' };
    }
    try {
      await editor.edit(editorEntry, (current) => ({
        ...current,
        thresholdRatio: parsed.thresholdRatio,
        retainRatio: parsed.retainRatio,
      }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: 'apply-failed', message: messageOf(error) };
    }
  };

  return { snapshot, update };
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
 * 注册 `GET` / `POST /api/dsh-practical-tools/compaction-config` 路由。
 * @param connection - 宿主 connection 服务。
 * @param service - 压缩参数配置服务。
 * @returns 路由卸载函数。
 */
export function registerCompactionConfigRoutes(
  connection: CompactionConnectionLike,
  service: CompactionConfigService,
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
    path: COMPACTION_CONFIG_PATH,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: (request) => (request.method === 'POST' ? write(request) : read()),
  });
  return () => {
    off();
  };
}

/** 读取宿主 `configEditor` 可选服务。 */
export function readConfigEditor(ctx: Context): ConfigEditorLike | undefined {
  const editor = ctx.get('configEditor' as never) as ConfigEditorLike | undefined;
  if (editor === undefined || typeof editor.edit !== 'function') return undefined;
  return editor;
}
