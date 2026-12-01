/**
 * 宿主 loader 的最小结构与查找规则：只读取条目状态，不通过 loader.update 改写运行期配置。
 * 与 `src/row-status.ts` 一样按完整 id、再按组路径末段匹配。
 */
import type { Context } from '../types.ts';

/** `FiberState.ACTIVE`：cordis 里是 const enum，运行时按序号比较。 */
export const FIBER_ACTIVE = 2;

/** `FiberState.LOADING`：正在装载也计为运行中。 */
export const FIBER_LOADING = 1;

/** loader 条目的最小结构。 */
export interface LoaderEntryLike {
  readonly id: string;
  readonly disabled: boolean;
  readonly fiber?: { readonly state: number } | undefined;
}

/** 宿主 loader 的最小结构（只读）。 */
export interface LoaderLike {
  entries(): Iterable<LoaderEntryLike>;
}

/** 读取宿主 loader；服务缺失时返回 undefined。 */
export function readLoader(ctx: Context): LoaderLike | undefined {
  const loader = ctx.get('loader') as LoaderLike | undefined;
  if (loader === undefined || typeof loader.entries !== 'function') return undefined;
  return loader;
}

/**
 * 按行 id 找条目：先完整 id，再组路径末段。
 * @param loader - 宿主 loader。
 * @param rowId - 声明表里的宿主行 id。
 * @returns 命中的条目，或 undefined。
 */
export function findEntry(loader: LoaderLike, rowId: string): LoaderEntryLike | undefined {
  for (const entry of loader.entries()) {
    if (entry.id === rowId) return entry;
  }
  for (const entry of loader.entries()) {
    if (entry.id.endsWith(`:${rowId}`)) return entry;
  }
  return undefined;
}

/** 一条条目是否正在运行：未停用且 fiber 处于 ACTIVE 或 LOADING。 */
export function isEntryRunning(entry: LoaderEntryLike): boolean {
  if (entry.disabled) return false;
  const state = entry.fiber?.state;
  return state === FIBER_ACTIVE || state === FIBER_LOADING;
}
