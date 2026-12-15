/**
 * 右侧文件栏增强字号配置服务：读取并校验 `sidebar-file-tools` 行的 `fontSize`，
 * 经宿主 `configEditor` 持久化到 profile 并热重载生效。
 */
import type {
  CompactionLoaderEntryLike,
  CompactionLoaderLike,
  ConfigEditorEntryLike,
  ConfigEditorLike,
} from '../compaction-config.ts';
import { ROW_IDS } from '../rows.ts';
import { isRecord } from '../utils.ts';

/** 允许设置的最小正文字号，单位像素。 */
export const MIN_FONT_SIZE = 10;

/** 允许设置的最大正文字号，单位像素。 */
export const MAX_FONT_SIZE = 28;

/** 默认正文字号：`null` 表示沿用宿主默认排版。 */
export const DEFAULT_FONT_SIZE: number | null = null;

/** `FiberState.ACTIVE` 枚举序号。 */
const FIBER_ACTIVE = 2;

/** `FiberState.LOADING` 枚举序号。 */
const FIBER_LOADING = 1;

/** 右侧文件栏增强配置对象。 */
export interface SidebarFileToolsConfig {
  readonly fontSize: number | null;
}

/** 一次配置读取返回的状态快照。 */
export interface SidebarFileToolsConfigSnapshot {
  readonly available: boolean;
  readonly writable: boolean;
  readonly config: SidebarFileToolsConfig;
  readonly defaults: SidebarFileToolsConfig;
  readonly limits: {
    readonly minFontSize: number;
    readonly maxFontSize: number;
  };
}

/** 一次配置写入操作结果。 */
export type SidebarFileToolsConfigUpdateResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: 'invalid-request' | 'unavailable' | 'apply-failed';
      readonly message?: string;
    };

/** 字号配置服务接口。 */
export interface SidebarFileToolsConfigService {
  snapshot(): SidebarFileToolsConfigSnapshot;
  update(payload: unknown): Promise<SidebarFileToolsConfigUpdateResult>;
}

/** 字号配置服务依赖项。 */
export interface SidebarFileToolsConfigDeps {
  readonly loader: () => CompactionLoaderLike | undefined;
  readonly configEditor: () => ConfigEditorLike | undefined;
  readonly initialConfig?: unknown;
}

/** 校验字号是否为 `null` 或落在 `[MIN_FONT_SIZE, MAX_FONT_SIZE]` 的整数。 */
export function isValidFontSize(value: unknown): value is number | null {
  if (value === null) return true;
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_FONT_SIZE &&
    value <= MAX_FONT_SIZE
  );
}

/** 解析并校验配置更新载荷，返回目标字号或 `undefined`。 */
export function parseFontSizeUpdate(payload: unknown): SidebarFileToolsConfig | undefined {
  if (!isRecord(payload)) return undefined;
  if (payload.reset === true) return { fontSize: DEFAULT_FONT_SIZE };
  if (!('fontSize' in payload)) return undefined;
  if (!isValidFontSize(payload.fontSize)) return undefined;
  return { fontSize: payload.fontSize };
}

/** 从原始行配置中提取合法字号，缺省回落 `null`。 */
export function readFontSizeFromConfig(raw: unknown): SidebarFileToolsConfig {
  if (!isRecord(raw)) return { fontSize: DEFAULT_FONT_SIZE };
  if (isValidFontSize(raw.fontSize)) return { fontSize: raw.fontSize };
  return { fontSize: DEFAULT_FONT_SIZE };
}

/** 在 loader 条目树中查找 `sidebar-file-tools` 行。 */
function findLoaderEntry(
  loader: CompactionLoaderLike | undefined,
): CompactionLoaderEntryLike | undefined {
  if (loader === undefined) return undefined;
  const rowId = ROW_IDS.sidebarFileTools;
  let suffixMatch: CompactionLoaderEntryLike | undefined;
  for (const entry of loader.entries()) {
    if (entry.options?.id === rowId || entry.id === rowId) return entry;
    if (suffixMatch === undefined && entry.id.endsWith(`:${rowId}`)) suffixMatch = entry;
  }
  return suffixMatch;
}

/** 在 configEditor 的可编辑条目列表中查找 `sidebar-file-tools` 行。 */
function findEditorEntry(editor: ConfigEditorLike | undefined): ConfigEditorEntryLike | undefined {
  if (editor === undefined || typeof editor.entries !== 'function') return undefined;
  const rowId = ROW_IDS.sidebarFileTools;
  return editor
    .entries()
    .find(
      (entry) =>
        entry.options?.id === rowId ||
        entry.id === rowId ||
        (typeof entry.id === 'string' && entry.id.endsWith(`:${rowId}`)),
    );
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
 * 构造右侧文件栏增强字号配置服务。
 * @param deps - 宿主 `loader`、`configEditor` 与当前行启动配置。
 */
export function createSidebarFileToolsConfigService(
  deps: SidebarFileToolsConfigDeps,
): SidebarFileToolsConfigService {
  let override: SidebarFileToolsConfig | undefined;

  const snapshot = (): SidebarFileToolsConfigSnapshot => {
    const loaderEntry = findLoaderEntry(deps.loader());
    const editor = deps.configEditor();
    const editorEntry = findEditorEntry(editor);
    const available = loaderEntry === undefined ? true : isEntryActive(loaderEntry);
    const writable = available && editor !== undefined && editorEntry !== undefined;
    const rawConfig =
      loaderEntry?.options?.config ?? editorEntry?.options?.config ?? deps.initialConfig;
    const config = override ?? readFontSizeFromConfig(rawConfig);
    return {
      available,
      writable,
      config,
      defaults: { fontSize: DEFAULT_FONT_SIZE },
      limits: { minFontSize: MIN_FONT_SIZE, maxFontSize: MAX_FONT_SIZE },
    };
  };

  const update = async (payload: unknown): Promise<SidebarFileToolsConfigUpdateResult> => {
    const parsed = parseFontSizeUpdate(payload);
    if (parsed === undefined) {
      return { ok: false, error: 'invalid-request' };
    }
    const loaderEntry = findLoaderEntry(deps.loader());
    if (loaderEntry !== undefined && !isEntryActive(loaderEntry)) {
      return {
        ok: false,
        error: 'unavailable',
        message: 'sidebar-file-tools row is not active',
      };
    }
    const editor = deps.configEditor();
    const editorEntry = findEditorEntry(editor);
    if (editor === undefined || editorEntry === undefined) {
      return { ok: false, error: 'unavailable', message: 'configEditor unavailable' };
    }
    try {
      await editor.edit(editorEntry, (current) => {
        const next: Record<string, unknown> = { ...current };
        if (parsed.fontSize === null) delete next.fontSize;
        else next.fontSize = parsed.fontSize;
        return next;
      });
      override = parsed;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: 'apply-failed', message: messageOf(error) };
    }
  };

  return { snapshot, update };
}
