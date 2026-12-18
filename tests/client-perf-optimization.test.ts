// 「性能优化」前端分包测试：注入禁用右侧栏过渡动画的样式并在停用时完整移除。
import type { Context } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  installPerfOptimization,
  PERF_OPTIMIZATION_CSS,
  PERF_OPTIMIZATION_STYLE_ID,
  retainTerminalTabs,
  TERMINAL_TAB_KIND,
  type TerminalTabDefinitionLike,
} from '../src/client/perf-optimization.ts';

/** 最小 style 元素桩。 */
interface FakeStyleElement {
  tagName: string;
  textContent: string;
  attributes: Map<string, string>;
  setAttribute(name: string, value: string): void;
  remove(): void;
}

/** 构造仅含 head、createElement、getElementById 的最小 document 桩。 */
function makeDocument() {
  const children: FakeStyleElement[] = [];
  const head = {
    children,
    appendChild(element: FakeStyleElement) {
      children.push(element);
    },
  };
  const createElement = (tagName: string): FakeStyleElement => {
    const element: FakeStyleElement = {
      tagName,
      textContent: '',
      attributes: new Map(),
      setAttribute(name, value) {
        element.attributes.set(name, value);
      },
      remove() {
        const index = children.indexOf(element);
        if (index >= 0) children.splice(index, 1);
      },
    };
    return element;
  };
  const getElementById = (id: string): FakeStyleElement | null =>
    children.find((item) => item.attributes.get('id') === id) ?? null;

  return { head, createElement, getElementById };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('installPerfOptimization', () => {
  it('挂载时向 head 注入禁用右侧栏过渡动画的样式，卸载时完整清理', () => {
    const doc = makeDocument();
    vi.stubGlobal('document', doc);

    const disposers: Array<() => void> = [];
    const ctx = {
      effect(fn: () => unknown) {
        const disposer = fn();
        if (typeof disposer === 'function') disposers.push(disposer as () => void);
        return () => undefined;
      },
    };

    installPerfOptimization(ctx as unknown as Context);

    expect(doc.head.children).toHaveLength(1);
    const style = doc.head.children[0];
    expect(style?.tagName).toBe('style');
    expect(style?.attributes.get('id')).toBe(PERF_OPTIMIZATION_STYLE_ID);
    expect(style?.textContent).toBe(PERF_OPTIMIZATION_CSS);
    expect(style?.textContent).toContain('[data-rightbar-col]');
    expect(style?.textContent).toContain('[data-animating]');
    expect(style?.textContent).toContain('transition: none !important;');

    for (const dispose of disposers.splice(0)) dispose();
    expect(doc.head.children).toHaveLength(0);
  });

  it('重复挂载复用已有 style 元素不产生重复标签', () => {
    const doc = makeDocument();
    vi.stubGlobal('document', doc);

    const disposers: Array<() => void> = [];
    const ctx = {
      effect(fn: () => unknown) {
        const disposer = fn();
        if (typeof disposer === 'function') disposers.push(disposer as () => void);
        return () => undefined;
      },
    };

    installPerfOptimization(ctx as unknown as Context);
    installPerfOptimization(ctx as unknown as Context);

    expect(doc.head.children).toHaveLength(1);

    for (const dispose of disposers.splice(0)) dispose();
    expect(doc.head.children).toHaveLength(0);
  });
});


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

/** 假前端上下文：`inject` 立即以提供的注册表调用回调。 */
function makeInjectedCtx(registry: unknown) {
  const disposers: Array<() => void> = [];
  const injected: string[][] = [];
  const effect = (fn: () => unknown) => {
    const disposer = fn();
    if (typeof disposer === 'function') disposers.push(disposer as () => void);
    return () => undefined;
  };
  const ctx = {
    effect,
    inject(services: string[], callback: (subCtx: unknown) => void) {
      injected.push(services);
      callback({ effect, sidebarRightTabs: registry });
    },
  };
  return {
    ctx: ctx as unknown as Context,
    injected,
    dispose() {
      for (const dispose of disposers.splice(0)) dispose();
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

  it('通过 ctx.inject 订阅可选的 sidebarRightTabs 服务并写入 keepMounted', () => {
    const doc = makeDocument();
    vi.stubGlobal('document', doc);
    const definition: TerminalTabDefinitionLike = {};
    const registry = makeTerminalRegistry(definition);
    const { ctx, injected, dispose } = makeInjectedCtx(registry);

    installPerfOptimization(ctx);

    expect(injected).toEqual([['sidebarRightTabs']]);
    expect(definition.keepMounted).toBe(true);
    dispose();
    expect('keepMounted' in definition).toBe(false);
  });
});


describe('retainTerminalTabs 恢复与边界', () => {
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
    const warn = vi.fn();
    const restore = retainTerminalTabs(registry, warn);
    restore();
    restore();
    expect('keepMounted' in definition).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});
