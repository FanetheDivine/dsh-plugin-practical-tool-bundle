/**
 * 「性能优化」前端纯逻辑测试：验证 retainTerminalTabs 对象属性改写、原描述符还原与只读安全降级。
 */
import { describe, expect, it, vi } from 'vitest';

import {
  retainTerminalTabs,
  TERMINAL_TAB_KIND,
  type TerminalTabDefinitionLike,
} from '../src/client/perf-optimization.ts';

/** 构造记录订阅者并支持动态替换定义的测试注册表。 */
function makeTerminalRegistry(initial?: unknown) {
  let definition = initial;
  const listeners = new Set<() => void>();
  let unsubscribeCalls = 0;
  return {
    get(kind: string): unknown {
      return kind === TERMINAL_TAB_KIND ? definition : undefined;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        unsubscribeCalls += 1;
        listeners.delete(listener);
      };
    },
    register(next: unknown) {
      definition = next;
      for (const listener of [...listeners]) listener();
    },
    get listenerCount() {
      return listeners.size;
    },
    get unsubscribeCalls() {
      return unsubscribeCalls;
    },
  };
}

describe('retainTerminalTabs 属性改写与还原', () => {
  it('启用时为 terminal 定义写入 keepMounted，还原时取消订阅并删除新增自有属性', () => {
    const definition: TerminalTabDefinitionLike = {};
    const registry = makeTerminalRegistry(definition);
    const warn = vi.fn();

    const restore = retainTerminalTabs(registry, warn);

    expect(definition.keepMounted).toBe(true);
    expect(registry.listenerCount).toBe(1);
    expect(warn).not.toHaveBeenCalled();

    restore();
    expect(Object.hasOwn(definition, 'keepMounted')).toBe(false);
    expect(registry.listenerCount).toBe(0);
    expect(registry.unsubscribeCalls).toBe(1);
  });

  it('还原时完整恢复原有 keepMounted 描述符与属性标志', () => {
    const definition: TerminalTabDefinitionLike = {};
    const original: PropertyDescriptor = {
      value: false,
      configurable: true,
      writable: false,
      enumerable: false,
    };
    Object.defineProperty(definition, 'keepMounted', original);

    const registry = makeTerminalRegistry(definition);
    const warn = vi.fn();
    const restore = retainTerminalTabs(registry, warn);

    expect(definition.keepMounted).toBe(true);
    expect(warn).not.toHaveBeenCalled();

    restore();
    expect(Object.getOwnPropertyDescriptor(definition, 'keepMounted')).toEqual(original);
  });

  it('原属性已是 keepMounted: true 时不修改、不告警且还原时不删除', () => {
    const definition: TerminalTabDefinitionLike = {};
    Object.defineProperty(definition, 'keepMounted', {
      value: true,
      configurable: false,
      writable: false,
      enumerable: true,
    });

    const registry = makeTerminalRegistry(definition);
    const warn = vi.fn();
    const restore = retainTerminalTabs(registry, warn);

    expect(definition.keepMounted).toBe(true);
    expect(warn).not.toHaveBeenCalled();

    restore();
    expect(definition.keepMounted).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('晚注册的定义通过订阅自动补写，且连续缺失只告警一次', () => {
    const registry = makeTerminalRegistry();
    const warn = vi.fn();

    const restore = retainTerminalTabs(registry, warn);
    expect(warn).toHaveBeenCalledTimes(1);

    registry.register(undefined);
    expect(warn).toHaveBeenCalledTimes(1);

    const definition: TerminalTabDefinitionLike = {};
    registry.register(definition);
    expect(definition.keepMounted).toBe(true);

    restore();
    expect(Object.hasOwn(definition, 'keepMounted')).toBe(false);
  });

  it('还原后不再影响新注册定义，重新启用后可再次生效并支持幂等还原', () => {
    const registry = makeTerminalRegistry();
    const warn = vi.fn();

    const first = retainTerminalTabs(registry, warn);
    first();
    first();
    expect(registry.unsubscribeCalls).toBe(1);

    const afterDisable: TerminalTabDefinitionLike = {};
    registry.register(afterDisable);
    expect(afterDisable.keepMounted).toBeUndefined();

    const second = retainTerminalTabs(registry, vi.fn());
    expect(afterDisable.keepMounted).toBe(true);
    const reenabled: TerminalTabDefinitionLike = {};
    registry.register(reenabled);
    expect(reenabled.keepMounted).toBe(true);

    second();
    expect(Object.hasOwn(afterDisable, 'keepMounted')).toBe(false);
    expect(Object.hasOwn(reenabled, 'keepMounted')).toBe(false);
  });
});

describe('retainTerminalTabs 非法对象与不可写边界安全降级', () => {
  it('注册表缺失或接口不兼容时安全跳过并告警', () => {
    for (const invalid of [
      null,
      undefined,
      {},
      { get: () => undefined },
      { subscribe: () => undefined },
    ]) {
      const warn = vi.fn();
      const restore = retainTerminalTabs(invalid, warn);
      expect(typeof restore).toBe('function');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(() => restore()).not.toThrow();
    }
  });

  it('冻结对象、不可扩展对象、不可写不可配置属性与非对象定义均无副作用降级', () => {
    const frozen = Object.freeze({}) as TerminalTabDefinitionLike;
    const frozenWarn = vi.fn();
    retainTerminalTabs(makeTerminalRegistry(frozen), frozenWarn)();
    expect(frozen.keepMounted).toBeUndefined();
    expect(frozenWarn).toHaveBeenCalledTimes(1);

    const sealed = Object.preventExtensions({}) as TerminalTabDefinitionLike;
    const sealedWarn = vi.fn();
    retainTerminalTabs(makeTerminalRegistry(sealed), sealedWarn)();
    expect(sealed.keepMounted).toBeUndefined();
    expect(sealedWarn).toHaveBeenCalledTimes(1);

    const locked: TerminalTabDefinitionLike = {};
    Object.defineProperty(locked, 'keepMounted', {
      value: false,
      configurable: false,
      writable: false,
      enumerable: true,
    });
    const lockedWarn = vi.fn();
    retainTerminalTabs(makeTerminalRegistry(locked), lockedWarn)();
    expect(locked.keepMounted).toBe(false);
    expect(lockedWarn).toHaveBeenCalledTimes(1);

    const primitiveWarn = vi.fn();
    retainTerminalTabs(makeTerminalRegistry('not-an-object'), primitiveWarn)();
    expect(primitiveWarn).toHaveBeenCalledTimes(1);
  });

  it('注册表查询、订阅、退订或还原阶段抛错时均捕获并安全降级', () => {
    const getWarn = vi.fn();
    const throwingGetRegistry = {
      get: () => {
        throw new Error('lookup failed');
      },
      subscribe: () => () => undefined,
    };
    expect(() => retainTerminalTabs(throwingGetRegistry, getWarn)()).not.toThrow();
    expect(getWarn).toHaveBeenCalledTimes(1);

    const definition: TerminalTabDefinitionLike = {};
    const subWarn = vi.fn();
    const throwingSubRegistry = {
      get: () => definition,
      subscribe: () => {
        throw new Error('subscribe failed');
      },
    };
    const restoreAfterSubFail = retainTerminalTabs(throwingSubRegistry, subWarn);
    expect(definition.keepMounted).toBe(true);
    expect(subWarn).toHaveBeenCalledTimes(1);
    restoreAfterSubFail();
    expect(Object.hasOwn(definition, 'keepMounted')).toBe(false);

    const unsubWarn = vi.fn();
    const throwingUnsubRegistry = {
      get: () => ({}),
      subscribe: () => () => {
        throw new Error('unsubscribe failed');
      },
    };
    expect(() => retainTerminalTabs(throwingUnsubRegistry, unsubWarn)()).not.toThrow();
    expect(unsubWarn).toHaveBeenCalledTimes(1);

    const lockedAfterPatch: TerminalTabDefinitionLike = {};
    const restoreWarn = vi.fn();
    const restoreLocked = retainTerminalTabs(makeTerminalRegistry(lockedAfterPatch), restoreWarn);
    Object.defineProperty(lockedAfterPatch, 'keepMounted', {
      value: true,
      configurable: false,
      writable: false,
    });
    expect(() => restoreLocked()).not.toThrow();
    expect(restoreWarn).toHaveBeenCalledTimes(1);
  });
});
