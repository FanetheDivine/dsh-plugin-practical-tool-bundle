// 编辑器注释快捷键纯规则测试：覆盖宿主注释快捷键绑定判定及无 DOM/服务缺失安全降级边界（DOM 焦点与宿主拦截交由隔离 DSH 实机测试）。
import { describe, expect, it, vi } from 'vitest';
import {
  isPluginEditorContentTarget,
  registerEditorCommentToggle,
  triggerEditorCommentToggle,
} from '../src/client/sidebar-file-tools/editor-shortcut-bridge.ts';
import {
  installHostShortcutBridge,
  isCommentShortcutBinding,
} from '../src/client/sidebar-file-tools/host-shortcut-bridge.ts';

describe('isCommentShortcutBinding', () => {
  it('接受 Slash 搭配单个主修饰键与可选 Shift（不依赖修饰键顺序）', () => {
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['control'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['meta'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['control', 'shift'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['shift', 'control'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['meta', 'shift'] })).toBe(true);
    expect(isCommentShortcutBinding({ code: 'Slash', modifiers: ['shift', 'meta'] })).toBe(true);
  });

  it('拒绝空绑定、非 Slash 键位、缺失主修饰键及多余/重复修饰键', () => {
    const rejected = [
      null,
      { code: 'KeyH', modifiers: ['control'] },
      { code: 'Backslash', modifiers: ['control'] },
      { code: 'slash', modifiers: ['control'] },
      { code: '', modifiers: ['control'] },
      { code: 'Slash', modifiers: [] },
      { code: 'Slash', modifiers: ['shift'] },
      { code: 'Slash', modifiers: ['alt'] },
      { code: 'Slash', modifiers: ['control', 'meta'] },
      { code: 'Slash', modifiers: ['control', 'alt'] },
      { code: 'Slash', modifiers: ['meta', 'alt'] },
      { code: 'Slash', modifiers: ['shift', 'shift'] },
      { code: 'Slash', modifiers: ['control', 'control'] },
      { code: 'Slash', modifiers: ['control', 'shift', 'alt'] },
      { code: 'Slash', modifiers: ['control', 'meta', 'shift'] },
    ] as const;

    for (const binding of rejected) {
      expect(isCommentShortcutBinding(binding), JSON.stringify(binding)).toBe(false);
    }
  });
});

describe('无 DOM 与服务缺失时的安全降级边界', () => {
  it('正文元素缺失时注册返回空注销函数且不触发回调', () => {
    const toggle = vi.fn(() => true);
    const offUndefined = registerEditorCommentToggle(undefined, toggle);
    const offNull = registerEditorCommentToggle(null, toggle);
    expect(() => offUndefined()).not.toThrow();
    expect(() => offNull()).not.toThrow();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('无 DOM 环境中目标判定与触发返回 false', () => {
    expect(isPluginEditorContentTarget(null)).toBe(false);
    expect(triggerEditorCommentToggle(null)).toBe(false);
    expect(isPluginEditorContentTarget({} as EventTarget)).toBe(false);
    expect(triggerEditorCommentToggle({} as EventTarget)).toBe(false);
  });

  it('宿主快捷键服务或内部结构缺失时安全降级且可重复释放', () => {
    for (const value of [undefined, null, 0, 'invalid', {}, { registry: {} }, { catalog: {} }]) {
      const dispose = installHostShortcutBridge(value);
      expect(() => dispose()).not.toThrow();
      expect(() => dispose()).not.toThrow();
    }
  });
});
