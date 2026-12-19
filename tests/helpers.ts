// 单元测试公共设施：极简可编程的后端 ctx 模拟、热重载引用与配置表单 scope 桩。
import type {
  SettingsFormPathOp,
  SettingsFormScope,
  SettingsFormScopeSnapshot,
} from '@deepseek-ai/dsh-client-ui-primitives';

import type { Context } from '../src/types.ts';

/**
 * 可编程后端 ctx 模拟：记录 tools.register / ctx.on / logger 调用，
 * 测试据此断言 apply 的工具注册、事件监听与日志输出。
 */
export function makeCtx() {
  const onCallbacks = new Map<string, ((...args: unknown[]) => unknown)[]>();
  const registeredTools: unknown[] = [];
  const activeTools = new Set<unknown>();
  const effectDisposers: Array<() => void> = [];
  const loggerCalls: Array<{ level: 'debug' | 'info' | 'warn'; args: unknown[] }> = [];
  const logger = {
    debug: (...args: unknown[]) => {
      loggerCalls.push({ level: 'debug', args });
    },
    info: (...args: unknown[]) => {
      loggerCalls.push({ level: 'info', args });
    },
    warn: (...args: unknown[]) => {
      loggerCalls.push({ level: 'warn', args });
    },
  };
  const ctx = {
    logger,
    tools: {
      register: (def: unknown) => {
        registeredTools.push(def);
        activeTools.add(def);
        return () => {
          activeTools.delete(def);
        };
      },
    },
    effect(fn: () => unknown) {
      const disposer = fn();
      if (typeof disposer === 'function') effectDisposers.push(disposer as () => void);
      return () => true;
    },
    on(type: string, fn: (...args: unknown[]) => unknown) {
      let list = onCallbacks.get(type);
      if (!list) {
        list = [];
        onCallbacks.set(type, list);
      }
      list.push(fn);
      return () => {
        const index = list.indexOf(fn);
        if (index >= 0) list.splice(index, 1);
      };
    },
    _onCallbacks: onCallbacks,
    _registeredTools: registeredTools,
    _activeTools: activeTools,
    /** 触发某事件的全部监听。 */
    _emit: (type: string, ...args: unknown[]) => {
      for (const fn of [...(onCallbacks.get(type) ?? [])]) fn(...args);
    },
    /** 模拟插件卸载：按注册逆序执行全部 effect 清理函数。 */
    _dispose: () => {
      for (const fn of effectDisposers.splice(0).reverse()) fn();
    },
    _loggerCalls: loggerCalls,
  };
  return ctx as unknown as Context & {
    _onCallbacks: Map<string, ((...args: unknown[]) => unknown)[]>;
    _registeredTools: Array<{ name?: string; description?: string }>;
    _activeTools: Set<{ name?: string; description?: string }>;
    _emit: (type: string, ...args: unknown[]) => void;
    _dispose: () => void;
    _loggerCalls: Array<{ level: 'debug' | 'info' | 'warn'; args: unknown[] }>;
  };
}

/** 热重载引用：`.get()` 读取实时值，`set` 模拟宿主写入新值。 */
export interface FakeVolatile<T> {
  get(): T;
  set(value: T): void;
}

/** 构造一个热重载引用。 */
export function volatile<T>(initial: T): FakeVolatile<T> {
  let value = initial;
  return {
    get: () => value,
    set: (next) => {
      value = next;
    },
  };
}

/** 宿主配置表单的假实现：可写入快照、记录写操作并控制提交结果。 */
export interface FakeConfigFormScope<T> {
  scope: SettingsFormScope<T>;
  /** 每次 `mutate` 提交的写操作。 */
  writes: SettingsFormPathOp[][];
  /** 替换宿主快照并通知订阅者。 */
  publish(next?: Partial<SettingsFormScopeSnapshot<T>>): void;
  /** 当前的订阅者数量。 */
  subscriberCount(): number;
}

/**
 * 构造一个宿主配置表单。
 * @param initial - 初始快照字段，`status` 默认 `ready`、`writable` 默认 `true`、`mutateResult` 默认 `true`。
 */
export function makeConfigFormScope<T>(initial: {
  value?: T | undefined;
  base?: unknown;
  user?: unknown;
  status?: 'loading' | 'ready' | 'unavailable';
  writable?: boolean;
  revision?: number | undefined;
  mutateResult?: boolean;
}): FakeConfigFormScope<T> {
  let snapshot: SettingsFormScopeSnapshot<T> = {
    status: initial.status ?? 'ready',
    value: initial.value,
    base: initial.base,
    user: initial.user,
    writable: initial.writable ?? true,
    revision: initial.revision ?? 1,
  };
  const listeners = new Set<() => void>();
  const writes: SettingsFormPathOp[][] = [];
  const mutateResult = initial.mutateResult ?? true;
  return {
    scope: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      mutate: async (ops) => {
        writes.push([...ops]);
        return mutateResult;
      },
    },
    writes,
    publish: (next) => {
      snapshot = { ...snapshot, ...next };
      for (const listener of listeners) listener();
    },
    subscriberCount: () => listeners.size,
  };
}

/** 一条假 loader 条目：`id`、`disabled`、`fiber` 与 `options` 都可在测试中改动。 */
export interface FakeLoaderEntry {
  id: string;
  disabled: boolean;
  fiber?: { state: number } | undefined;
  options?: { name?: string; config?: unknown } | undefined;
}

/** 一次 `update` 调用。 */
export interface FakeLoaderUpdate {
  id: string;
  options: { disabled?: boolean; config?: unknown };
}

/** 宿主 loader 的假实现：记录每次 `update`，并就地更新被改的条目。 */
export interface FakeLoader {
  entries(): FakeLoaderEntry[];
  update(id: string, options: { disabled?: boolean; config?: unknown }): Promise<void>;
  await(): Promise<void>;
  /** 依次记录的 `update` 调用。 */
  calls: FakeLoaderUpdate[];
  /** 按 id 取条目，便于断言最终状态。 */
  entry(id: string): FakeLoaderEntry | undefined;
}

/**
 * 构造假 loader。
 * `update` 只接受已存在条目的 id，与宿主一致：找不到条目时抛错。
 * @param entries - 初始条目；测试保留引用可继续读取。
 */
export function makeLoader(entries: FakeLoaderEntry[]): FakeLoader {
  const calls: FakeLoaderUpdate[] = [];
  const list = entries;
  return {
    entries: () => list,
    calls,
    async update(id, options) {
      const target = list.find((item) => item.id === id);
      if (target === undefined) throw new Error(`loader entry not found: ${id}`);
      calls.push({ id, options });
      if (options.disabled !== undefined) target.disabled = options.disabled;
      if (options.config !== undefined) {
        target.options = { ...target.options, config: options.config };
      }
      target.fiber = { state: options.disabled === true ? 4 : 2 };
    },
    async await() {},
    entry: (id) => list.find((item) => item.id === id),
  };
}
