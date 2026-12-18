/**
 * 工具变更协调器：合并行内三个工具能力共用宿主级 `tools/change` 订阅，
 * 将同一轮外部事件合批为微任务刷新，并屏蔽影子写入同步发出的事件。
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
type EventListenerRegistrar = (
  event: string,
  listener: (...args: never[]) => unknown,
) => unknown;

/** 单个宿主实例的协调状态。 */
interface CoordinatorState {
  readonly listeners: Set<() => void>;
  suppressDepth: number;
  dirty: boolean;
  scheduled: boolean;
}

/** 按宿主 `agents` 服务对象隔离的协调状态。 */
const states = new WeakMap<object, CoordinatorState>();

/** 读取或创建宿主对应的协调状态。 */
function stateFor(host: ToolsChangeHost): CoordinatorState {
  let state = states.get(host.agents);
  if (state === undefined) {
    state = { listeners: new Set(), suppressDepth: 0, dirty: false, scheduled: false };
    states.set(host.agents, state);
  }
  return state;
}

/** 在微任务中刷新待处理的合批事件。 */
function scheduleFlush(state: CoordinatorState): void {
  state.scheduled = true;
  queueMicrotask(() => {
    state.scheduled = false;
    if (!state.dirty) return;
    state.dirty = false;
    let hasError = false;
    let firstError: unknown;
    for (const listener of [...state.listeners]) {
      if (!state.listeners.has(listener)) continue;
      try {
        listener();
      } catch (error) {
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
      }
    }
    if (hasError) throw firstError;
  });
}

/** 处理一次宿主 `tools/change` 事件：屏蔽区间内忽略，其余合批到微任务。 */
function handleChange(state: CoordinatorState): void {
  if (state.suppressDepth > 0) return;
  state.dirty = true;
  if (!state.scheduled) scheduleFlush(state);
}

/**
 * 订阅宿主 `tools/change`，同一轮同步事件只在微任务刷新时回调一次。
 * @param host - 提供 `agents` 服务与事件监听的宿主上下文。
 * @param listener - 批次刷新时调用的同步回调。
 * @returns 释放订阅与对应宿主监听的函数。
 */
export function subscribeToolsChange(host: ToolsChangeEventHost, listener: () => void): () => void {
  const state = stateFor(host);
  state.listeners.add(listener);
  const on = host.on as EventListenerRegistrar;
  const off = on('tools/change', (() => handleChange(state)) as (...args: never[]) => unknown);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    state.listeners.delete(listener);
    if (typeof off === 'function') off();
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
