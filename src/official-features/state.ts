/**
 * 官方功能状态推导：结合宿主 loader 真实运行状态与 profile 显式禁用集合，
 * 给出每项功能的开关状态、各受管宿主行明细以及全部已禁用受管行列表。
 */
import { FEATURES, type FeatureId, type FeatureSpec } from './catalog.ts';
import { findEntry, isEntryRunning, type LoaderLike } from './loader.ts';

/** 单条受管宿主行的状态分类。 */
export type ManagedRowStatus = 'active' | 'disabled' | 'conditional-off' | 'missing';

/** 面板展示的一条受管宿主行状态。 */
export interface ManagedRowState {
  /** 宿主行 id。 */
  readonly id: string;
  /** 真实状态：运行中、已禁用、环境条件未启用、或当前部署缺失。 */
  readonly status: ManagedRowStatus;
  /** 是否在当前 profile `cordis.patch.yml` 中显式禁用了该行。 */
  readonly profileDisabled: boolean;
}

/** 一个官方功能在面板上的完整状态。 */
export interface FeatureState {
  /** 功能标识。 */
  readonly id: FeatureId;
  /** 至少有一条受管宿主行处于运行中即为 `true`。 */
  readonly on: boolean;
  /** 受管宿主行明细，顺序与清单一致。 */
  readonly rows: readonly ManagedRowState[];
  /** 全部受管行均为条件未启用或缺失时为 `true`（当前环境不可切换）。 */
  readonly unavailable: boolean;
}

/** 一次完整状态快照。 */
export interface FeaturesSnapshot {
  readonly features: FeatureState[];
  /** 当前处于禁用状态（`status === 'disabled'`）的受管宿主行 id 汇总。 */
  readonly disabledRows: string[];
}

/** 推导单条受管宿主行的状态。 */
function inspectHostRow(
  loader: LoaderLike,
  rowId: string,
  conditional: boolean,
  profileDisabledIds: ReadonlySet<string>,
): ManagedRowState {
  const entry = findEntry(loader, rowId);
  const profileDisabled = profileDisabledIds.has(rowId);
  if (entry === undefined) {
    return { id: rowId, status: 'missing', profileDisabled };
  }
  if (isEntryRunning(entry)) {
    return { id: rowId, status: 'active', profileDisabled };
  }
  if (conditional && !profileDisabled) {
    return { id: rowId, status: 'conditional-off', profileDisabled: false };
  }
  return { id: rowId, status: 'disabled', profileDisabled };
}

/** 汇总单项官方功能的状态。 */
export function inspectFeature(
  loader: LoaderLike,
  feature: FeatureSpec,
  profileDisabledIds: ReadonlySet<string>,
): FeatureState {
  const conditional = feature.conditional === true;
  const rows = feature.hostRows.map((rowId) =>
    inspectHostRow(loader, rowId, conditional, profileDisabledIds),
  );
  const on = rows.some((row) => row.status === 'active');
  const unavailable = rows.every(
    (row) => row.status === 'conditional-off' || row.status === 'missing',
  );
  return { id: feature.id, on, rows, unavailable };
}

/**
 * 读取全部六项官方功能状态与已禁用行汇总。
 * @param loader - 宿主 loader。
 * @param profileDisabledIds - profile `cordis.patch.yml` 中显式禁用的行 id 集合。
 */
export function readFeaturesSnapshot(
  loader: LoaderLike,
  profileDisabledIds: ReadonlySet<string> = new Set(),
): FeaturesSnapshot {
  const features = FEATURES.map((feature) => inspectFeature(loader, feature, profileDisabledIds));
  const disabledRows: string[] = [];
  for (const feature of features) {
    for (const row of feature.rows) {
      if (row.status === 'disabled' && !disabledRows.includes(row.id)) {
        disabledRows.push(row.id);
      }
    }
  }
  return { features, disabledRows };
}
