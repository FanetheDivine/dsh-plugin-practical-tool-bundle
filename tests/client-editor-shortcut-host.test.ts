/**
 * 编辑态注释快捷键与宿主快捷键集成单测：覆盖内容区目标桥接、宿主 shortcuts.open 命令包装/还原、
 * 只读与输入框边界、绑定变化及宿主重注册。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isPluginEditorContentTarget,
  registerEditorCommentToggle,
  triggerEditorCommentToggle,
} from '../src/client/sidebar-file-tools/editor-shortcut-bridge.ts';
import {
  type HostShortcutCatalogRowLike,
  type HostShortcutCommandLike,
  type HostShortcutContextLike,
  type HostShortcutResolutionLike,
  installHostShortcutBridge,
  isCommentShortcutBinding,
} from '../src/client/sidebar-file-tools/host-shortcut-bridge.ts';

class FakeElement {}

interface FakeEl extends FakeElement {
  readonly classList: Set<string>;
  readonly parentElement: FakeEl | null;
  closest(selector: string): FakeEl | null;
}

function makeEl(classes: readonly string[], parent: FakeEl | null = null): FakeEl {
  const el = Object.create(FakeElement.prototype) as FakeEl;
  const classList = new Set(classes);
  el.classList = classList;
  el.parentElement = parent;
  el.closest = (selector: string): FakeEl | null => {
    const className = selector.startsWith('.') ? selector.slice(1) : selector;
    let current: FakeEl | null = el;
    while (current !== null) {
      if (current.classList.has(className)) return current;
      current = current.parentElement;
    }
    return null;
  };
  return el;
}

interface FakeHostShortcutStore {
  readonly service: unknown;
  readonly command: HostShortcutCommandLike;
  readonly commands: Map<string, HostShortcutCommandLike>;
  readonly originalResolve: ReturnType<typeof vi.fn>;
  readonly setBinding: (binding: HostShortcutCatalogRowLike['binding']) => void;
  readonly setCommand: (command: HostShortcutCommandLike) => void;
  readonly emit: () => void;
  readonly listenerCount: () => number;
}

function createHostStore(binding: HostShortcutCatalogRowLike['binding']): FakeHostShortcutStore {
  const originalResolve = vi.fn(
    (_context: HostShortcutContextLike): HostShortcutResolutionLike => ({ status: 'pass' }),
  );
  const command: HostShortcutCommandLike = { id: 'shortcuts.open', resolve: originalResolve };
  const commands = new Map<string, HostShortcutCommandLike>([['shortcuts.open', command]]);
  const listeners = new Set<() => void>();
  let snapshot: readonly HostShortcutCatalogRowLike[] = [{ id: 'shortcuts.open', binding }];
  const service = {
    registry: { commands },
    catalog: {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
  };
  return {
    service,
    command,
    commands,
    originalResolve,
    setBinding: (next) => {
      snapshot = [{ id: 'shortcuts.open', binding: next }];
    },
    setCommand: (next) => {
      commands.set('shortcuts.open', next);
    },
    emit: () => {
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('编辑器正文桥接', () => {
  it('以 .cm-content 元素注册与注销注释切换回调，并识别内部子节点目标', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const child = makeEl(['cm-line'], content);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);

    expect(isPluginEditorContentTarget(content)).toBe(true);
    expect(isPluginEditorContentTarget(child)).toBe(true);
    expect(triggerEditorCommentToggle(child)).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(1);

    unregister();
    expect(isPluginEditorContentTarget(content)).toBe(false);
    expect(triggerEditorCommentToggle(content)).toBe(false);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('忽略未注册编辑器正文、查找面板输入框与非元素目标', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const registered = makeEl(['cm-content']);
    const unregister = registerEditorCommentToggle(registered, () => true);
    const search = makeEl(['cm-search']);
    const input = makeEl([], search);
    const toggle = vi.fn(() => true);

    expect(isPluginEditorContentTarget(content)).toBe(false);
    expect(isPluginEditorContentTarget(input)).toBe(false);
    expect(isPluginEditorContentTarget(null)).toBe(false);
    expect(triggerEditorCommentToggle(input)).toBe(false);
    expect(triggerEditorCommentToggle(null)).toBe(false);
    expect(toggle).not.toHaveBeenCalled();

    unregister();
  });

  it('正文元素缺失时注册安全降级为空操作', () => {
    const toggle = vi.fn(() => true);
    expect(() => registerEditorCommentToggle(undefined, toggle)).not.toThrow();
    expect(() => registerEditorCommentToggle(null, toggle)).not.toThrow();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('回调返回 false 时仍视为已消费且内容不变', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const toggle = vi.fn(() => false);
    const unregister = registerEditorCommentToggle(content, toggle);

    expect(triggerEditorCommentToggle(content)).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(1);
    unregister();
    expect(triggerEditorCommentToggle(content)).toBe(false);
  });
});

describe('宿主注释快捷键绑定识别', () => {
  it('识别 Slash 配单个主修饰键与可选 Shift 的绑定位', () => {
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['control'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['control', 'shift'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['meta'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['meta', 'shift'] })).toBe(true);

    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['shift'] })).toBe(false);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['control', 'alt'] })).toBe(false);
    expect(isCommentShortcutBinding({ code: 'KeyH', modifiers: ['control'] })).toBe(false);
    expect(isCommentShortcutBinding(null)).toBe(false);
  });
});

describe('宿主 shortcuts.open 命令包装', () => {
  it('编辑器正文聚焦时返回 handled 并在 run 中执行注释切换，不调用原命令', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const child = makeEl(['cm-line'], content);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const result = store.command.resolve({ target: child, modal: null });
      expect(result.status).toBe('handled');
      expect(toggle).not.toHaveBeenCalled();
      if (result.status === 'handled') result.run();
      expect(toggle).toHaveBeenCalledTimes(1);
      expect(store.originalResolve).not.toHaveBeenCalled();
    } finally {
      dispose();
      unregister();
    }
  });

  it('只读或无注释语法回调返回 false 时仍消费按键且不调用原命令', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const toggle = vi.fn(() => false);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control', 'shift'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const result = store.command.resolve({ target: content, modal: null });
      expect(result.status).toBe('handled');
      if (result.status === 'handled') result.run();
      expect(toggle).toHaveBeenCalledTimes(1);
      expect(store.originalResolve).not.toHaveBeenCalled();
    } finally {
      dispose();
      unregister();
    }
  });

  it('焦点在编辑器外或存在模态弹窗时委派原命令', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const outside = makeEl(['files-tree']);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const outsideResult = store.command.resolve({ target: outside, modal: null });
      expect(outsideResult.status).toBe('pass');
      expect(store.originalResolve).toHaveBeenCalledTimes(1);

      const modalResult = store.command.resolve({ target: content, modal: 'settings' });
      expect(modalResult.status).toBe('pass');
      expect(store.originalResolve).toHaveBeenCalledTimes(2);
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      dispose();
      unregister();
    }
  });

  it('编辑器查找输入框与外部输入框目标不命中正文桥接并保持宿主默认', () => {
    vi.stubGlobal('Element', FakeElement);
    const editor = makeEl(['cm-editor']);
    const content = makeEl(['cm-content'], editor);
    const search = makeEl(['cm-search'], editor);
    const searchInput = makeEl([], search);
    const externalInput = makeEl(['dsh-input']);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      expect(isPluginEditorContentTarget(searchInput)).toBe(false);
      expect(store.command.resolve({ target: searchInput, modal: null }).status).toBe('pass');
      expect(isPluginEditorContentTarget(externalInput)).toBe(false);
      expect(store.command.resolve({ target: externalInput, modal: null }).status).toBe('pass');
      expect(store.originalResolve).toHaveBeenCalledTimes(2);
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      dispose();
      unregister();
    }
  });

  it('宿主命令有效绑定不是注释键位时不包装，改绑后自动包装并在改回时还原', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const unregister = registerEditorCommentToggle(content, () => true);
    const store = createHostStore({ code: 'KeyH', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const original = store.command.resolve;
      expect(store.command.resolve).toBe(original);

      store.setBinding({ code: 'Slash', modifiers: ['control'] });
      store.emit();
      expect(store.command.resolve).not.toBe(original);
      expect(store.command.resolve({ target: content, modal: null }).status).toBe('handled');

      store.setBinding({ code: 'KeyH', modifiers: ['control'] });
      store.emit();
      expect(store.command.resolve).toBe(original);
    } finally {
      dispose();
      unregister();
    }
  });

  it('resolve 仅返回执行回调且不直接切换，重复按键由宿主跳过 run', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const first = store.command.resolve({ target: content, modal: null });
      const second = store.command.resolve({ target: content, modal: null });
      expect(first.status).toBe('handled');
      expect(second.status).toBe('handled');
      expect(toggle).not.toHaveBeenCalled();
      if (first.status === 'handled') first.run();
      expect(toggle).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
      unregister();
    }
  });

  it('停用时还原原命令并断开目录订阅', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const unregister = registerEditorCommentToggle(content, () => true);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    const original = store.originalResolve;
    expect(store.command.resolve).not.toBe(original);
    expect(store.listenerCount()).toBe(1);

    dispose();
    expect(store.command.resolve).toBe(original);
    expect(store.listenerCount()).toBe(0);
    expect(store.command.resolve({ target: content, modal: null }).status).toBe('pass');
    expect(store.originalResolve).toHaveBeenCalledTimes(1);
    unregister();
  });

  it('宿主重新注册命令对象后自动包装新命令并在停用时还原', () => {
    vi.stubGlobal('Element', FakeElement);
    const content = makeEl(['cm-content']);
    const toggle = vi.fn(() => true);
    const unregister = registerEditorCommentToggle(content, toggle);
    const store = createHostStore({ code: 'Slash', modifiers: ['control'] });
    const dispose = installHostShortcutBridge(store.service);
    try {
      const replacementResolve = vi.fn((): HostShortcutResolutionLike => ({ status: 'pass' }));
      const replacement: HostShortcutCommandLike = {
        id: 'shortcuts.open',
        resolve: replacementResolve,
      };
      store.setCommand(replacement);
      store.emit();
      expect(replacement.resolve).not.toBe(replacementResolve);
      const result = replacement.resolve({ target: content, modal: null });
      expect(result.status).toBe('handled');
      if (result.status === 'handled') result.run();
      expect(toggle).toHaveBeenCalledTimes(1);

      dispose();
      expect(replacement.resolve).toBe(replacementResolve);
    } finally {
      unregister();
    }
  });

  it('宿主快捷键服务或内部结构缺失时安全降级且不抛错', () => {
    for (const value of [undefined, null, {}, { registry: {} }, { catalog: {} }]) {
      const dispose = installHostShortcutBridge(value);
      expect(() => dispose()).not.toThrow();
    }
  });
});
