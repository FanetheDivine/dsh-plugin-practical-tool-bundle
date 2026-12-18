/**
 * 工具变更协调器：合并行内三个工具能力共用宿主级 `tools/change` 订阅，
 * 将同一轮外部事件合批为微任务刷新，并屏蔽影子写入同步发出的事件。
 * 同时按宿主 `agents` 服务维护有界探针计数，供实机测试读取性能与功能数据。
 */

/** 协调器所需的宿主上下文最小结构。 */
export interface ToolsChangeHost {
  readonly agents: object;
}

/** 可注册事件监听的宿主上下文。 */
export interface ToolsChangeEventHost extends ToolsChangeHost {
  readonly on: unknown;
}

/** 宿主 `on` 方法的最小调用签名。 */
type EventListenerRegistrar = (event: string, listener: (...args: never[]) => unknown) => unknown;

/** 单个宿主实例的性能与功能探针快照。 */
export interface ToolChangeProbeSnapshot {
  readonly activeListeners: number;
  readonly toolsChangeEvents: number;
  readonly suppressedEvents: number;
  readonly batchesScheduled: number;
  readonly batchesFlushed: number;
  readonly listenerRuns: number;
  readonly maxListenersPerBatch: number;
  readonly flushDurationTotalMs: number;
  readonly flushDurationMaxMs: number;
  readonly syncDurationTotalMs: number;
  readonly syncDurationMaxMs: number;
  readonly errors: number;
  readonly lastFlushAt: number | null;
  readonly syncs: Readonly<Record<string, number>>;
  readonly features: Readonly<Record<string, number>>;
}

/** 协调器内部可变探针状态。 */
interface ProbeCounters {
  toolsChangeEvents: number;
  suppressedEvents: number;
  batchesScheduled: number;
  batchesFlushed: number;
  listenerRuns: number;
  maxListenersPerBatch: number;
  flushDurationTotalMs: number;
  flushDurationMaxMs: number;
  syncDurationTotalMs: number;
  syncDurationMaxMs: number;
  errors: number;
  lastFlushAt: number | null;
  syncs: Record<string, number>;
  features: Record<string, number>;
}

/** 支持共享 `bash`/`pwsh` 影子协调的能力名。 */
export type ShellShadowCapability = 'slimToolSchema' | 'changeWorkdir';

/** 共享工具影子同步与释放回调。 */
export interface ShellShadowCallbacks {
  readonly onSync?: (agent?: object) => void;
  readonly onReleaseTool?: (agent: object, toolName: string) => void;
}

/** 单个宿主实例的协调状态。 */
interface CoordinatorState {
  readonly listeners: Map<() => void, string | undefined>;
  /** 根行持有宿主监听的绑定数；大于 0 时能力子插件重建不会释放宿主监听。 */
  hostBindings: number;
  suppressDepth: number;
  dirty: boolean;
  scheduled: boolean;
  offHost: (() => void) | undefined;
  readonly shadowCapabilities: Record<ShellShadowCapability, boolean>;
  readonly shadowHandlers: Map<ShellShadowCapability, ShellShadowCallbacks>;
  probe: ProbeCounters;
}

/** 按宿主 `agents` 服务对象隔离的协调状态。 */
const states = new WeakMap<object, CoordinatorState>();

/** Cordis 可追踪代理暴露原始对象的符号；普通对象没有该属性。 */
const ORIGINAL_SYMBOL = Symbol.for('cordis.original');

/** 取代理背后的稳定对象，避免同一服务每次访问生成新代理导致状态键漂移。 */
function stableKey(value: object): object {
  let current = value;
  for (let depth = 0; depth < 4; depth += 1) {
    const next = (current as Record<symbol, unknown>)[ORIGINAL_SYMBOL];
    if (typeof next !== 'object' || next === null || next === current) break;
    current = next;
  }
  return current;
}

/** 创建空探针计数。 */
function emptyProbe(): ProbeCounters {
  return {
    toolsChangeEvents: 0,
    suppressedEvents: 0,
    batchesScheduled: 0,
    batchesFlushed: 0,
    listenerRuns: 0,
    maxListenersPerBatch: 0,
    flushDurationTotalMs: 0,
    flushDurationMaxMs: 0,
    syncDurationTotalMs: 0,
    syncDurationMaxMs: 0,
    errors: 0,
    lastFlushAt: null,
    syncs: {},
    features: {},
  };
}

/** 读取或创建宿主对应的协调状态。 */
function stateFor(host: ToolsChangeHost): CoordinatorState {
  const key = stableKey(host.agents);
  let state = states.get(key);
  if (state === undefined) {
    state = {
      listeners: new Map(),
      hostBindings: 0,
      suppressDepth: 0,
      dirty: false,
      scheduled: false,
      offHost: undefined,
      shadowCapabilities: {
        slimToolSchema: false,
        changeWorkdir: false,
      },
      shadowHandlers: new Map(),
      probe: emptyProbe(),
    };
    states.set(key, state);
  }
  return state;
}

/** 高精度单调时钟，缺失时退回毫秒时间戳。 */
function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** 生成探针快照副本。 */
function snapshot(state: CoordinatorState): ToolChangeProbeSnapshot {
  const probe = state.probe;
  return {
    activeListeners: state.listeners.size,
    toolsChangeEvents: probe.toolsChangeEvents,
    suppressedEvents: probe.suppressedEvents,
    batchesScheduled: probe.batchesScheduled,
    batchesFlushed: probe.batchesFlushed,
    listenerRuns: probe.listenerRuns,
    maxListenersPerBatch: probe.maxListenersPerBatch,
    flushDurationTotalMs: probe.flushDurationTotalMs,
    flushDurationMaxMs: probe.flushDurationMaxMs,
    syncDurationTotalMs: probe.syncDurationTotalMs,
    syncDurationMaxMs: probe.syncDurationMaxMs,
    errors: probe.errors,
    lastFlushAt: probe.lastFlushAt,
    syncs: { ...probe.syncs },
    features: { ...probe.features },
  };
}

/** 在微任务中刷新待处理的合批事件。 */
function scheduleFlush(state: CoordinatorState): void {
  state.scheduled = true;
  state.probe.batchesScheduled += 1;
  queueMicrotask(() => {
    state.scheduled = false;
    if (!state.dirty) return;
    state.dirty = false;
    const flushStarted = nowMs();
    let listenerCount = 0;
    let hasError = false;
    let firstError: unknown;
    for (const [listener, label] of [...state.listeners]) {
      if (!state.listeners.has(listener)) continue;
      listenerCount += 1;
      state.probe.listenerRuns += 1;
      if (label !== undefined) state.probe.syncs[label] = (state.probe.syncs[label] ?? 0) + 1;
      const syncStarted = nowMs();
      try {
        listener();
      } catch (error) {
        state.probe.errors += 1;
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
      }
      const syncElapsed = nowMs() - syncStarted;
      state.probe.syncDurationTotalMs += syncElapsed;
      if (syncElapsed > state.probe.syncDurationMaxMs) {
        state.probe.syncDurationMaxMs = syncElapsed;
      }
    }
    const flushElapsed = nowMs() - flushStarted;
    state.probe.flushDurationTotalMs += flushElapsed;
    if (flushElapsed > state.probe.flushDurationMaxMs) {
      state.probe.flushDurationMaxMs = flushElapsed;
    }
    state.probe.batchesFlushed += 1;
    state.probe.lastFlushAt = Date.now();
    if (listenerCount > state.probe.maxListenersPerBatch) {
      state.probe.maxListenersPerBatch = listenerCount;
    }
    if (hasError) throw firstError;
  });
}

/** 处理一次宿主 `tools/change` 事件：屏蔽区间内忽略，其余合批到微任务。 */
function handleChange(state: CoordinatorState): void {
  state.probe.toolsChangeEvents += 1;
  if (state.suppressDepth > 0) {
    state.probe.suppressedEvents += 1;
    return;
  }
  state.dirty = true;
  if (!state.scheduled) scheduleFlush(state);
}

/** 确保宿主 `tools/change` 监听已挂载在当前绑定上下文。 */
function ensureHostListener(host: ToolsChangeEventHost, state: CoordinatorState): void {
  if (state.offHost !== undefined) return;
  const on = host.on as EventListenerRegistrar;
  const off = on('tools/change', (() => handleChange(state)) as (...args: never[]) => unknown);
  state.offHost = typeof off === 'function' ? (off as () => void) : () => undefined;
}

/** 在没有根行绑定且没有能力订阅时释放宿主监听。 */
function releaseHostListenerIfIdle(state: CoordinatorState): void {
  if (state.hostBindings > 0 || state.listeners.size > 0 || state.offHost === undefined) return;
  const offHost = state.offHost;
  state.offHost = undefined;
  state.dirty = false;
  offHost();
}

/**
 * 在根行上下文绑定宿主 `tools/change` 监听，使其生命周期覆盖能力子插件的热切换。
 * @param host - 根行宿主上下文。
 * @returns 释放根行绑定的函数；最后一个能力订阅与根行绑定都释放后监听才移除。
 */
export function bindToolsChangeHost(host: ToolsChangeEventHost): () => void {
  const state = stateFor(host);
  state.hostBindings += 1;
  ensureHostListener(host, state);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    state.hostBindings = Math.max(0, state.hostBindings - 1);
    releaseHostListenerIfIdle(state);
  };
}

/**
 * 订阅宿主 `tools/change`，同一轮同步事件只在微任务刷新时回调一次。
 * @param host - 提供 `agents` 服务与事件监听的宿主上下文。
 * @param listener - 批次刷新时调用的同步回调。
 * @param label - 能力标签，用于探针同步计数。
 * @returns 释放订阅与对应宿主监听的函数。
 */
export function subscribeToolsChange(
  host: ToolsChangeEventHost,
  listener: () => void,
  label?: string,
): () => void {
  const state = stateFor(host);
  state.listeners.set(listener, label);
  ensureHostListener(host, state);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    state.listeners.delete(listener);
    releaseHostListenerIfIdle(state);
  };
}

/**
 * 在屏蔽区间内执行会同步发出 `tools/change` 的工具写入。
 * @param host - 提供 `agents` 服务与事件监听的宿主上下文。
 * @param action - 注册、释放影子或调整工具限制的同步操作。
 * @returns 操作返回值。
 */
export function suppressToolsChange<T>(host: ToolsChangeHost, action: () => T): T {
  const state = stateFor(host);
  state.suppressDepth += 1;
  try {
    return action();
  } finally {
    state.suppressDepth -= 1;
  }
}

/**
 * 读取按宿主 `agents` 服务隔离的探针快照。
 * @param agents - 宿主 `agents` 服务对象。
 * @returns 快照；尚未创建协调状态时返回 `null`。
 */
export function readToolsChangeProbe(agents: object): ToolChangeProbeSnapshot | null {
  const state = states.get(stableKey(agents));
  return state === undefined ? null : snapshot(state);
}

/**
 * 清空探针计数，保留订阅、屏蔽深度与待刷新协调状态。
 * @param agents - 宿主 `agents` 服务对象。
 * @returns 重置后的快照；尚未创建协调状态时返回 `null`。
 */
export function resetToolsChangeProbe(agents: object): ToolChangeProbeSnapshot | null {
  const state = states.get(stableKey(agents));
  if (state === undefined) return null;
  state.probe = emptyProbe();
  return snapshot(state);
}

/**
 * 记录三个能力的真实副作用计数。
 * @param host - 提供 `agents` 服务的宿主上下文。
 * @param name - 计数名称。
 * @param delta - 增量，默认 1。
 */
export function recordAgentOptimizationProbe(host: ToolsChangeHost, name: string, delta = 1): void {
  const state = stateFor(host);
  state.probe.features[name] = (state.probe.features[name] ?? 0) + delta;
}

/** 读取宿主 `agents` 实例上活跃的 `bash`/`pwsh` 影子能力开关。 */
export function readShadowCapabilities(
  host: ToolsChangeHost,
): Readonly<Record<ShellShadowCapability, boolean>> {
  const state = stateFor(host);
  return { ...state.shadowCapabilities };
}

/**
 * 登记一个作用域影子能力的启用状态与同步/释放回调，并在状态变化时通知互补能力重算影子。
 * @param host - 提供 `agents` 服务的宿主上下文。
 * @param capability - 能力标识。
 * @param callbacks - 该能力的同步与单项释放回调。
 * @returns 注销该能力登记的清理函数。
 */
export function registerShadowCapability(
  host: ToolsChangeHost,
  capability: ShellShadowCapability,
  callbacks: ShellShadowCallbacks,
): () => void {
  const state = stateFor(host);
  state.shadowCapabilities[capability] = true;
  state.shadowHandlers.set(capability, callbacks);
  const peer: ShellShadowCapability =
    capability === 'slimToolSchema' ? 'changeWorkdir' : 'slimToolSchema';
  state.shadowHandlers.get(peer)?.onSync?.();

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    state.shadowCapabilities[capability] = false;
    if (state.shadowHandlers.get(capability) === callbacks) {
      state.shadowHandlers.delete(capability);
    }
    state.shadowHandlers.get(peer)?.onSync?.();
  };
}

/**
 * 通知当前负责 `bash`/`pwsh` 影子的能力同步指定会话（或全部会话）。
 * @param host - 提供 `agents` 服务的宿主上下文。
 * @param agent - 可选目标会话。
 */
export function notifyShellToolsChanged(host: ToolsChangeHost, agent?: object): void {
  const state = stateFor(host);
  if (state.shadowCapabilities.changeWorkdir) {
    state.shadowHandlers.get('changeWorkdir')?.onSync?.(agent);
    return;
  }
  if (state.shadowCapabilities.slimToolSchema) {
    state.shadowHandlers.get('slimToolSchema')?.onSync?.(agent);
  }
}

/**
 * 释放指定会话某个工具名上的已有作用域影子，防止私有工具挂载时同作用域重名冲突。
 * @param host - 提供 `agents` 服务的宿主上下文。
 * @param agent - 目标会话。
 * @param toolName - 待释放的工具名。
 */
export function releaseScopedShellShadow(
  host: ToolsChangeHost,
  agent: object,
  toolName: string,
): void {
  const state = stateFor(host);
  for (const handler of state.shadowHandlers.values()) {
    handler.onReleaseTool?.(agent, toolName);
  }
}
