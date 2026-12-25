/**
 * 行状态：从宿主 loader 的条目树与运行配置判断各功能行与子能力是否可用。
 * 只读取条目的 `disabled`、fiber 状态与配置快照，不修改 loader。
 */
import { ROW_IDS, type RowName } from './rows.ts';
import { isRecord } from './utils.ts';

/** 状态路由回答中的一行：`null` 表示 loader 不可用，前端保留当前界面。 */
export type RowAvailability = boolean | null;

/** 状态路由的回答视图。 */
export type RowStatus = Readonly<Record<RowName, RowAvailability>>;

/**
 * loader 条目的最小结构：读取 id、disabled、原始配置与 fiber 运行状态及生效配置。
 * `Loader` 的 `Entry` 结构比这里更大，只要字段兼容即可传入。
 */
export interface LoaderEntryLike {
  readonly id: string;
  readonly disabled: boolean;
  readonly options?: { readonly config?: unknown } | undefined;
  readonly fiber?: { readonly state: number; readonly effectiveConfig?: unknown } | undefined;
}

/** loader 的最小结构：`EntryTree.entries()` 遍历全部条目。 */
export interface LoaderLike {
  entries(): Iterable<LoaderEntryLike>;
}

/**
 * `FiberState.ACTIVE` 在 `@deepseek-ai/cordis` 里是 const enum，编译产物中没有运行时值，
 * 只能按序号比较：PENDING 0、LOADING 1、ACTIVE 2、FAILED 3、DISPOSED 4、UNLOADING 5。
 */
const FIBER_ACTIVE = 2;

/** 解包宿主 `Volatile` 字段或读取普通配置值。 */
function unwrapConfigValue(value: unknown): unknown {
  if (typeof value === 'object' && value !== null) {
    const getter = (value as { get?: unknown }).get;
    if (typeof getter === 'function') {
      try {
        return (getter as () => unknown).call(value);
      } catch {
        return undefined;
      }
    }
  }
  return value;
}

/** 一条记录是否可用：存在、未禁用、fiber 已进入 ACTIVE。 */
function isAvailable(entry: LoaderEntryLike | undefined): boolean {
  if (entry === undefined) return false;
  if (entry.disabled) return false;
  return entry.fiber?.state === FIBER_ACTIVE;
}

/** 读取合并行内某布尔开关的有效值；优先读运行中 `effectiveConfig`，缺省或非法值回落 `true`。 */
function readSwitch(entry: LoaderEntryLike | undefined, field: string): boolean {
  if (!isAvailable(entry)) return false;
  const rawConfig = entry?.fiber?.effectiveConfig ?? entry?.options?.config;
  if (!isRecord(rawConfig)) return true;
  const resolved = unwrapConfigValue(rawConfig[field]);
  return typeof resolved === 'boolean' ? resolved : true;
}

/**
 * 汇总各功能行与子能力状态。
 * @param loader - 宿主 loader；缺失时各项都是 `null`。
 */
export function readRowStatus(loader: LoaderLike | undefined): RowStatus {
  if (loader === undefined) {
    return {
      officialFeatures: null,
      agentOptimization: null,
      experienceOptimization: null,
      widgets: null,
      sidebarFileTools: null,
      keepTerminalMounted: null,
      disableTransitions: null,
      claudeSkills: null,
      reasoningReset: null,
      extendTurnFork: null,
      restart: null,
      sweeper: null,
    };
  }
  const byId = new Map<string, LoaderEntryLike>();
  for (const entry of loader.entries()) byId.set(entry.id, entry);
  /**
   * 条目 id 带组路径前缀，例如 bundle 行落在 `include:widgets`。
   * 先按完整 id 查，再按最后一段匹配。
   */
  const find = (rowId: string): LoaderEntryLike | undefined => {
    const exact = byId.get(rowId);
    if (exact !== undefined) return exact;
    for (const [id, entry] of byId) if (id.endsWith(`:${rowId}`)) return entry;
    return undefined;
  };
  const officialEntry = find(ROW_IDS.officialFeatures);
  const agentEntry = find(ROW_IDS.agentOptimization);
  const experienceEntry = find(ROW_IDS.experienceOptimization);
  const widgetsEntry = find(ROW_IDS.widgets);
  return {
    officialFeatures: isAvailable(officialEntry),
    agentOptimization: isAvailable(agentEntry),
    experienceOptimization: isAvailable(experienceEntry),
    widgets: isAvailable(widgetsEntry),
    sidebarFileTools: readSwitch(experienceEntry, 'sidebarFileTools'),
    keepTerminalMounted: readSwitch(experienceEntry, 'keepTerminalMounted'),
    disableTransitions: readSwitch(experienceEntry, 'disableTransitions'),
    claudeSkills: readSwitch(experienceEntry, 'claudeSkills'),
    reasoningReset: readSwitch(experienceEntry, 'reasoningReset'),
    extendTurnFork: readSwitch(experienceEntry, 'extendTurnFork'),
    restart: readSwitch(widgetsEntry, 'restart'),
    sweeper: readSwitch(widgetsEntry, 'sweeper'),
  };
}
