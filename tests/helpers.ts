// 单元测试公共设施：最小可编程 ctx 桩，供后端逻辑与工具注册测试复用。
import type { Context } from '../src/types.ts';

/**
 * 极简可编程 ctx 模拟：记录 tools.register / ctx.on / logger 调用与真实注销，
 * 供纯逻辑与工具注册测试断言。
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
      if (typeof disposer === 'function') {
        const clean = disposer as () => void;
        effectDisposers.push(clean);
        return () => {
          const index = effectDisposers.indexOf(clean);
          if (index >= 0) {
            effectDisposers.splice(index, 1);
            clean();
          }
          return true;
        };
      }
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
        const current = onCallbacks.get(type);
        if (!current) return false;
        const index = current.indexOf(fn);
        if (index < 0) return false;
        current.splice(index, 1);
        return true;
      };
    },
    _onCallbacks: onCallbacks,
    _registeredTools: registeredTools,
    _activeTools: activeTools,
    /** 触发某事件的全部监听。 */
    _emit: (type: string, ...args: unknown[]) => {
      for (const fn of [...(onCallbacks.get(type) ?? [])]) fn(...args);
    },
    /** 模拟插件卸载：按逆序执行全部 effect 清理函数。 */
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
