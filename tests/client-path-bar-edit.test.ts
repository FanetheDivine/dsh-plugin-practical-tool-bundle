/**
 * 顶部路径栏常驻输入与选区复制单元测试：
 * 覆盖常驻 Input 渲染、Enter/Escape/Blur/Focus 重置逻辑、作用域 DOM 观察同步、
 * 卸载清理以及文件树快捷键对路径输入框 Ctrl/Cmd+C 的放行。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

interface MockRootRecord {
  readonly container: FakePathNode;
  renders: ReactElement[];
  unmounted: boolean;
}

const mockRoots: MockRootRecord[] = [];

vi.mock('react-dom/client', () => ({
  createRoot: (container: FakePathNode) => {
    const rec: MockRootRecord = { container, renders: [], unmounted: false };
    mockRoots.push(rec);
    return {
      render: (el: ReactElement) => {
        rec.renders.push(el);
      },
      unmount: () => {
        rec.unmounted = true;
      },
    };
  },
}));

import { zh } from '../src/client/locales.ts';
import { installFileShortcuts } from '../src/client/sidebar-file-tools/file-shortcuts.ts';
import {
  executePathBarSubmit,
  installPathBarEdit,
  PathBarEditor,
  resolvePathBarBlurValue,
  resolvePathBarFocusValue,
  resolvePathBarLabelText,
} from '../src/client/sidebar-file-tools/path-bar-edit.tsx';

const translate = (key: keyof typeof zh): string => zh[key];

class FakeElementBase {}

interface FakePathNode {
  tagName: string;
  id?: string;
  attrs: Record<string, string>;
  style: { display: string };
  parentElement: FakePathNode | null;
  children: FakePathNode[];
  isConnected: boolean;
  textContent: string;
  isContentEditable: boolean;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  hasAttribute(name: string): boolean;
  closest(selector: string): FakePathNode | null;
  matches(selector: string): boolean;
  querySelector(selector: string): FakePathNode | null;
  querySelectorAll(selector: string): FakePathNode[];
  insertBefore(newNode: FakePathNode, refNode: FakePathNode | null): FakePathNode;
  appendChild(child: FakePathNode): FakePathNode;
  remove(): void;
}

function matchesSelector(node: FakePathNode, selector: string): boolean {
  const parts = selector.split(',').map((s) => s.trim());
  for (const part of parts) {
    if (part === '[data-rightbar-col]' && node.hasAttribute('data-rightbar-col')) return true;
    if (part === '[data-dsh-sft-path-edit]' && node.hasAttribute('data-dsh-sft-path-edit')) {
      return true;
    }
    if (part === '[data-dsh-sft-dir-root]' && node.hasAttribute('data-dsh-sft-dir-root')) {
      return true;
    }
    if (
      part === '[data-sidebar-right-session]' &&
      node.hasAttribute('data-sidebar-right-session')
    ) {
      return true;
    }
    if (
      part === '[data-files-path]:not([data-files-entry])' &&
      node.hasAttribute('data-files-path') &&
      !node.hasAttribute('data-files-entry')
    ) {
      return true;
    }
    if (part === '[data-textpreview-path]' && node.hasAttribute('data-textpreview-path')) {
      return true;
    }
    if (
      part.includes('input') &&
      (node.tagName === 'INPUT' || node.hasAttribute('data-dsh-sft-path-edit'))
    ) {
      return true;
    }
  }
  return false;
}

function makeFakeNode(
  tagName: string,
  attrs: Record<string, string> = {},
  initialDisplay = '',
): FakePathNode {
  const node: FakePathNode = {
    tagName: tagName.toUpperCase(),
    attrs: { ...attrs },
    style: { display: initialDisplay },
    parentElement: null,
    children: [],
    isConnected: true,
    textContent: '',
    isContentEditable: false,
    getAttribute(name: string) {
      return name in node.attrs ? node.attrs[name]! : null;
    },
    setAttribute(name: string, value: string) {
      node.attrs[name] = value;
    },
    hasAttribute(name: string) {
      return name in node.attrs;
    },
    closest(selector: string) {
      let cur: FakePathNode | null = node;
      while (cur !== null) {
        if (matchesSelector(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    matches(selector: string) {
      return matchesSelector(node, selector);
    },
    querySelector(selector: string) {
      return node.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector: string) {
      const out: FakePathNode[] = [];
      const walk = (cur: FakePathNode) => {
        for (const child of cur.children) {
          if (matchesSelector(child, selector)) out.push(child);
          walk(child);
        }
      };
      walk(node);
      return out;
    },
    insertBefore(newNode: FakePathNode, refNode: FakePathNode | null) {
      newNode.parentElement = node;
      newNode.isConnected = node.isConnected;
      if (refNode === null) {
        node.children.push(newNode);
        return newNode;
      }
      const idx = node.children.indexOf(refNode);
      if (idx === -1) node.children.push(newNode);
      else node.children.splice(idx, 0, newNode);
      return newNode;
    },
    appendChild(child: FakePathNode) {
      return node.insertBefore(child, null);
    },
    remove() {
      if (node.parentElement !== null) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx !== -1) node.parentElement.children.splice(idx, 1);
      }
      node.parentElement = null;
      node.isConnected = false;
    },
  };
  Object.setPrototypeOf(node, FakeElementBase.prototype);
  return node;
}

afterEach(() => {
  mockRoots.length = 0;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PathBarEditor 组件与状态重置逻辑', () => {
  it('直接渲染常驻可编辑 input 并携带当前路径与提示', () => {
    const html = renderToStaticMarkup(
      createElement(PathBarEditor, {
        currentPath: '/d/work/repo/src/index.ts',
        t: translate,
        onSubmit: async () => ({ ok: true }),
      }),
    );

    expect(html).toContain('<input');
    expect(html).toContain('value="/d/work/repo/src/index.ts"');
    expect(html).toContain('title="/d/work/repo/src/index.ts"');
    expect(html).toContain('data-dsh-sft-path-input="true"');
    expect(html).not.toContain('readonly');
  });

  it('resolvePathBarFocusValue 在值一致时不改写（保留选区），偏离时重置为当前路径', () => {
    expect(resolvePathBarFocusValue('/d/work/repo', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
  });

  it('resolvePathBarBlurValue 在非忙态下将值重置为当前路径', () => {
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
  });

  it('executePathBarSubmit 在空输入、同路径、成功、失败与异常后均重置为当前路径并失焦', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true }));
    const setBusy = vi.fn();
    const setValue = vi.fn();
    const blur = vi.fn();

    // 空输入与同路径不调用 onSubmit，直接重置并失焦
    await executePathBarSubmit({
      value: '   ',
      currentPath: '/d/work/repo',
      busy: false,
      onSubmit,
      setBusy,
      setValue,
      blur,
    });
    await executePathBarSubmit({
      value: '/d/work/repo',
      currentPath: '/d/work/repo',
      busy: false,
      onSubmit,
      setBusy,
      setValue,
      blur,
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(setValue).toHaveBeenCalledTimes(2);
    expect(setValue).toHaveBeenLastCalledWith('/d/work/repo');
    expect(blur).toHaveBeenCalledTimes(2);

    // 有效路径提交成功后重置并失焦
    setValue.mockClear();
    blur.mockClear();
    setBusy.mockClear();
    await executePathBarSubmit({
      value: '  /d/work/other  ',
      currentPath: '/d/work/repo',
      busy: false,
      onSubmit,
      setBusy,
      setValue,
      blur,
    });
    expect(onSubmit).toHaveBeenCalledWith('/d/work/other');
    expect(setBusy).toHaveBeenNthCalledWith(1, true);
    expect(setBusy).toHaveBeenNthCalledWith(2, false);
    expect(setValue).toHaveBeenCalledWith('/d/work/repo');
    expect(blur).toHaveBeenCalledTimes(1);

    // 提交失败或抛错同样复位 busy、重置路径并失焦
    const failingSubmit = vi.fn(async () => {
      throw new Error('network error');
    });
    setValue.mockClear();
    blur.mockClear();
    setBusy.mockClear();
    await expect(
      executePathBarSubmit({
        value: '/bad/path',
        currentPath: '/d/work/repo',
        busy: false,
        onSubmit: failingSubmit,
        setBusy,
        setValue,
        blur,
      }),
    ).rejects.toThrow('network error');
    expect(setBusy).toHaveBeenNthCalledWith(1, true);
    expect(setBusy).toHaveBeenNthCalledWith(2, false);
    expect(setValue).toHaveBeenCalledWith('/d/work/repo');
    expect(blur).toHaveBeenCalledTimes(1);

    // busy 为 true 时阻止重复提交
    onSubmit.mockClear();
    await executePathBarSubmit({
      value: '/d/work/other',
      currentPath: '/d/work/repo',
      busy: true,
      onSubmit,
      setBusy,
      setValue,
      blur,
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('resolvePathBarLabelText 按 title、dir-root、textContent 顺序读取路径', () => {
    const elTitle = makeFakeNode('span', { title: '/a/b' });
    expect(resolvePathBarLabelText(elTitle as never)).toBe('/a/b');

    const dirRoot = makeFakeNode('div', { 'data-dsh-sft-dir-root': '/dir/root' });
    const elNoTitle = makeFakeNode('span', {});
    dirRoot.appendChild(elNoTitle);
    expect(resolvePathBarLabelText(elNoTitle as never)).toBe('/dir/root');

    const elText = makeFakeNode('span', {});
    elText.textContent = '  /fallback/path  ';
    expect(resolvePathBarLabelText(elText as never)).toBe('/fallback/path');
  });
});

describe('installPathBarEdit 常驻挂载、观察作用域与清理', () => {
  it('挂载即直接展示 input（无点击拦截），排除树行，支持路径更新、节点移除与卸载还原', async () => {
    const observerCalls: Array<{
      observer: SpyObserver;
      target: unknown;
      options: Record<string, unknown>;
    }> = [];
    const observers: SpyObserver[] = [];

    class SpyObserver {
      readonly callback: (records: readonly unknown[]) => void;
      disconnected = false;
      constructor(callback: (records: readonly unknown[]) => void) {
        this.callback = callback;
        observers.push(this);
      }
      observe(target: unknown, options: Record<string, unknown>) {
        this.disconnected = false;
        observerCalls.push({ observer: this, target, options });
      }
      disconnect() {
        this.disconnected = true;
      }
      trigger(records: readonly unknown[]) {
        if (!this.disconnected) this.callback(records);
      }
    }

    const head = makeFakeNode('head');
    const body = makeFakeNode('body');
    const frame = makeFakeNode('div');
    const rightbar = makeFakeNode('div', { 'data-rightbar-col': '' });
    const filesHeader = makeFakeNode('div');
    const filesLabel = makeFakeNode('span', { 'data-files-path': '', title: '/repo' }, 'flex');
    const treeRow = makeFakeNode('li', {
      'data-files-path': '/repo/src',
      'data-files-entry': 'directory',
    });
    const previewHeader = makeFakeNode('div');
    const previewLabel = makeFakeNode(
      'span',
      { 'data-textpreview-path': '', title: '/repo/README.md' },
      'block',
    );

    filesHeader.appendChild(filesLabel);
    filesHeader.appendChild(treeRow);
    previewHeader.appendChild(previewLabel);
    rightbar.appendChild(filesHeader);
    rightbar.appendChild(previewHeader);
    frame.appendChild(rightbar);
    body.appendChild(frame);

    const docAddListener = vi.fn();
    const docRoot = makeFakeNode('html');
    docRoot.appendChild(head);
    docRoot.appendChild(body);

    vi.stubGlobal('Element', FakeElementBase);
    vi.stubGlobal('MutationObserver', SpyObserver);
    vi.stubGlobal('document', {
      head,
      body,
      documentElement: docRoot,
      getElementById: (id: string) =>
        head.children.find((c) => (c.id ?? c.getAttribute('id')) === id) ?? null,
      createElement: (tag: string) => makeFakeNode(tag),
      querySelector: (sel: string) => docRoot.querySelector(sel),
      querySelectorAll: (sel: string) => docRoot.querySelectorAll(sel),
      addEventListener: docAddListener,
      removeEventListener: vi.fn(),
    });

    const dispose = installPathBarEdit({
      getSessionCwd: () => '/repo',
      getSidebarRight: () => ({ mounted: { getSnapshot: () => 's1' } }),
      getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
      t: translate,
    });

    // 不再注册全局 click 拦截器
    expect(docAddListener).not.toHaveBeenCalled();

    // 观察器严格收敛至 [data-rightbar-col]，不对 document.body 注册 subtree: true
    expect(observerCalls.some((c) => c.target === body && c.options.subtree === true)).toBe(false);
    expect(observerCalls.some((c) => c.target === rightbar && c.options.subtree === true)).toBe(
      true,
    );

    // 挂载瞬间即渲染 files 与 preview 两个常驻路径输入框，树行 li 被排除
    expect(mockRoots).toHaveLength(2);
    expect(filesLabel.style.display).toBe('none');
    expect(previewLabel.style.display).toBe('none');
    expect(filesHeader.children[0]?.getAttribute('data-dsh-sft-path-edit')).toBe('files');
    expect(previewHeader.children[0]?.getAttribute('data-dsh-sft-path-edit')).toBe('preview');
    expect(
      (mockRoots[0]?.renders[0]?.props as { currentPath: string } | undefined)?.currentPath,
    ).toBe('/repo');
    expect(
      (mockRoots[1]?.renders[0]?.props as { currentPath: string } | undefined)?.currentPath,
    ).toBe('/repo/README.md');

    // 属性变更（如预览路径更新）触发重渲染并同步新 currentPath
    previewLabel.setAttribute('title', '/repo/CHANGELOG.md');
    const rightbarObs = observerCalls.find((c) => c.target === rightbar)?.observer;
    rightbarObs?.trigger([{ type: 'attributes', target: previewLabel }]);
    await Promise.resolve();
    expect(mockRoots[1]?.renders).toHaveLength(2);
    expect(
      (mockRoots[1]?.renders[1]?.props as { currentPath: string } | undefined)?.currentPath,
    ).toBe('/repo/CHANGELOG.md');

    // 输入框内部变动不会触发冗余同步
    const innerInput = makeFakeNode('input');
    mockRoots[1]?.container.appendChild(innerInput);
    rightbarObs?.trigger([{ type: 'attributes', target: innerInput }]);
    await Promise.resolve();
    expect(mockRoots[1]?.renders).toHaveLength(2);

    // 标签移除后自动销毁对应 React 根与宿主容器
    previewLabel.remove();
    rightbarObs?.trigger([
      { type: 'childList', target: previewHeader, addedNodes: [], removedNodes: [previewLabel] },
    ]);
    await Promise.resolve();
    expect(mockRoots[1]?.unmounted).toBe(true);
    expect(previewHeader.children).toHaveLength(0);

    // 停用清理：销毁剩余实例、恢复原标签 display、断开所有观察器并移除样式
    dispose();
    expect(mockRoots[0]?.unmounted).toBe(true);
    expect(filesLabel.style.display).toBe('flex');
    expect(head.children).toHaveLength(0);
    expect(observers.every((o) => o.disconnected)).toBe(true);
  });

  it('焦点位于常驻路径输入框内时，Ctrl/Cmd+C 不被文件树快捷键拦截', () => {
    const listeners = new Map<string, Array<(e: unknown) => void>>();
    const pathEditHost = makeFakeNode('div', { 'data-dsh-sft-path-edit': 'files' });
    const pathInput = makeFakeNode('input', { 'data-dsh-sft-path-input': 'true' });
    pathEditHost.appendChild(pathInput);

    vi.stubGlobal('Element', FakeElementBase);
    vi.stubGlobal('document', {
      activeElement: pathInput,
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('window', {
      getSelection: () => ({ toString: () => '' }),
    });

    const dispose = installFileShortcuts({
      getSessionCwd: () => '/repo',
      getSidebarRight: () => ({ mounted: { getSnapshot: () => 's1' } }),
      getContextMenus: () => ({ register: () => () => {}, notify: vi.fn() }),
      t: translate,
    });

    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    for (const fn of listeners.get('keydown') ?? []) {
      fn({
        key: 'c',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target: pathInput,
        preventDefault,
        stopPropagation,
      });
    }

    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
    dispose();
  });
});
