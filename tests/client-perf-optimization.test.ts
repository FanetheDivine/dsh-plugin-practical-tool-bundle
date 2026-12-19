// 「性能优化」纯终端 Tab 保留逻辑与边界测试：keepMounted 写入、恢复、描述符还原与防护。
import { describe, expect, it, vi } from 'vitest';

import {
  retainTerminalTabs,
  TERMINAL_TAB_KIND,
  type TerminalTabDefinitionLike,
} from '../src/client/perf-optimization.ts';

/** 假宿主注册表：记录订阅者并在注册新定义时通知。 */
function makeTerminalRegistry(initial?: TerminalTabDefinitionLike) {
  let definition = initial;
  const listeners = new Set<() => void>();
  return {
    get(kind: string): TerminalTabDefinitionLike | undefined {
      return kind === TERMINAL_TAB_KIND ? definition : undefined;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    register(next: TerminalTabDefinitionLike) {
      definition = next;
      for (const listener of [...listeners]) listener();
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

describe('retainTerminalTabs', () => {
  it('启用时为 terminal 定义写入 keepMounted，停用时取消订阅并删除属性', () => {
    const definition: TerminalTabDefinitionLike = {};
    const registry = makeTerminalRegistry(definition);
    const warn = vi.fn();
    const restore = retainTerminalTabs(registry, warn);

    expect(definition.keepMounted).toBe(true);
    expect(registry.listenerCount).toBe(1);
    expect(warn).not.toHaveBeenCalled();

    restore();
    expect('keepMounted' in definition).toBe(false);
    expect(registry.listenerCount).toBe(0);
  });

  it('终端类型晚注册时通过订阅补写 keepMounted', () => {
    const registry = makeTerminalRegistry();
    const warn = vi.fn();
    const restore = retainTerminalTabs(registry, warn);

    expect(warn).toHaveBeenCalledWith(
      'terminal tab type is not registered; terminal tab retention skipped',
    );
    const definition: TerminalTabDefinitionLike = {};
    registry.register(definition);
    expect(definition.keepMounted).toBe(true);
    restore();
    expect('keepMounted' in definition).toBe(false);
  });

  it('注册表接口缺失、定义冻结或属性不可写时跳过并告警', () => {
    const warn = vi.fn();
    expect(retainTerminalTabs({}, warn)).toBeTypeOf('function');
    expect(warn).toHaveBeenCalledWith(
      'sidebarRightTabs unavailable; terminal tab retention skipped',
    );

    const frozen = Object.freeze({}) as TerminalTabDefinitionLike;
    const frozenRegistry = makeTerminalRegistry(frozen);
    retainTerminalTabs(frozenRegistry, warn)();
    expect(frozen.keepMounted).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      'terminal tab definition is not extensible; terminal tab retention skipped',
    );

    const locked: TerminalTabDefinitionLike = {};
    Object.defineProperty(locked, 'keepMounted', {
      value: false,
      configurable: false,
      writable: false,
      enumerable: true,
    });
    const lockedRegistry = makeTerminalRegistry(locked);
    retainTerminalTabs(lockedRegistry, warn)();
    expect(locked.keepMounted).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'terminal tab definition is not modifiable; terminal tab retention skipped',
    );
  });

  it('停用时恢复原有 keepMounted 描述符与属性标志', () => {
    const definition: TerminalTabDefinitionLike = {};
    Object.defineProperty(definition, 'keepMounted', {
      value: false,
      configurable: true,
      writable: false,
      enumerable: false,
    });
    const registry = makeTerminalRegistry(definition);
    const restore = retainTerminalTabs(registry, vi.fn());
    expect(definition.keepMounted).toBe(true);

    restore();
    expect(definition.keepMounted).toBe(false);
    expect(Object.getOwnPropertyDescriptor(definition, 'keepMounted')).toEqual({
      value: false,
      configurable: true,
      writable: false,
      enumerable: false,
    });
  });

  it('宿主已设置 keepMounted 为 true 时保持原状且停用后不删除', () => {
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
  });

  it('停用后不再补写新注册的定义，重新启用后再次生效', () => {
    const registry = makeTerminalRegistry();
    const first = retainTerminalTabs(registry, vi.fn());
    first();
    const afterDisable: TerminalTabDefinitionLike = {};
    registry.register(afterDisable);
    expect(afterDisable.keepMounted).toBeUndefined();

    const second = retainTerminalTabs(registry, vi.fn());
    expect(afterDisable.keepMounted).toBe(true);
    const reenabled: TerminalTabDefinitionLike = {};
    registry.register(reenabled);
    expect(reenabled.keepMounted).toBe(true);
    second();
    expect('keepMounted' in afterDisable).toBe(false);
    expect('keepMounted' in reenabled).toBe(false);
  });

  it('重复调用恢复函数只清理一次', () => {
    const definition: TerminalTabDefinitionLike = {};
    const registry = makeTerminalRegistry(definition);
    const restore = retainTerminalTabs(registry, vi.fn());
    restore();
    expect(() => restore()).not.toThrow();
    expect('keepMounted' in definition).toBe(false);
  });
});
