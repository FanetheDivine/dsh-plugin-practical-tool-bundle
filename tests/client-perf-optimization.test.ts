// 「性能优化」前端分包测试：注入禁用右侧栏过渡动画的样式并在停用时完整移除。
import type { Context } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  installPerfOptimization,
  PERF_OPTIMIZATION_CSS,
  PERF_OPTIMIZATION_STYLE_ID,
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
