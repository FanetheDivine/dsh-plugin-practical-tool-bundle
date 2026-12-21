/** 侧栏 Shell 卡片剪贴板快捷键纯逻辑判定、平台检测与选区清除修饰键单元测试。 */
import { describe, expect, it } from 'vitest';
import {
  decideTerminalClipboardShortcut,
  detectTerminalPlatform,
  normalizeShortcutKey,
  planTerminalPasteCompletion,
  resolveClearSelectionMouseModifiers,
  type TerminalPasteCompletionInput,
  type TerminalShortcutInput,
} from '../src/client/sidebar-file-tools/terminal-shortcuts.ts';

/** 构造默认非 macOS、无修饰键、可写且无选区的终端按键输入。 */
function makeInput(overrides: Partial<TerminalShortcutInput> = {}): TerminalShortcutInput {
  return {
    platform: 'other',
    code: 'KeyC',
    key: 'c',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    altGraph: false,
    isComposing: false,
    repeat: false,
    hasSelection: false,
    writable: true,
    copyHoldActive: false,
    ...overrides,
  };
}

describe('detectTerminalPlatform', () => {
  it('将 macOS 与 Apple 平台标识识别为 macos', () => {
    expect(detectTerminalPlatform('MacIntel')).toBe('macos');
    expect(detectTerminalPlatform('darwin')).toBe('macos');
    expect(detectTerminalPlatform('', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(
      'macos',
    );
    expect(detectTerminalPlatform('iPad')).toBe('macos');
  });

  it('将 Windows、Linux 与空值回退识别为 other', () => {
    expect(detectTerminalPlatform('Win32')).toBe('other');
    expect(detectTerminalPlatform('Linux x86_64')).toBe('other');
    expect(detectTerminalPlatform('', '')).toBe('other');
    expect(detectTerminalPlatform(undefined, undefined)).toBe('other');
  });
});

describe('normalizeShortcutKey', () => {
  it('优先使用物理键码并在空键码时按逻辑键名回退', () => {
    expect(normalizeShortcutKey('KeyC', 'с')).toBe('c');
    expect(normalizeShortcutKey('KeyV', 'м')).toBe('v');
    expect(normalizeShortcutKey('', 'C')).toBe('c');
    expect(normalizeShortcutKey('', 'V')).toBe('v');
    expect(normalizeShortcutKey('', 'c')).toBe('c');
    expect(normalizeShortcutKey('', 'v')).toBe('v');
  });

  it('对非 C/V 按键与空输入返回 null', () => {
    expect(normalizeShortcutKey('KeyA', 'a')).toBeNull();
    expect(normalizeShortcutKey('KeyZ', 'z')).toBeNull();
    expect(normalizeShortcutKey('KeyX', 'x')).toBeNull();
    expect(normalizeShortcutKey('', '')).toBeNull();
    expect(normalizeShortcutKey('Enter', 'Enter')).toBeNull();
  });
});

describe('decideTerminalClipboardShortcut - Windows/Linux', () => {
  it('Ctrl+C 有选区时复制并清除选区，无选区时放行中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'copy', clearSelection: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: false }),
      ),
    ).toEqual({ kind: 'passthrough' });
  });

  it('Ctrl+C 复制按住未松键时的 repeat 事件抑制，避免误发中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          code: 'KeyC',
          key: 'c',
          ctrlKey: true,
          hasSelection: false,
          repeat: true,
          copyHoldActive: true,
        }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          code: 'KeyC',
          key: 'c',
          ctrlKey: true,
          hasSelection: true,
          repeat: true,
        }),
      ),
    ).toEqual({ kind: 'suppress' });

    // 原本无选区长按 Ctrl+C 保持放行，允许连续发送中断信号
    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          code: 'KeyC',
          key: 'c',
          ctrlKey: true,
          hasSelection: false,
          repeat: true,
          copyHoldActive: false,
        }),
      ),
    ).toEqual({ kind: 'passthrough' });
  });

  it('Ctrl+Shift+C 有选区复制、无选区与 repeat 均抑制而不发中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'C', ctrlKey: true, shiftKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'copy', clearSelection: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'C', ctrlKey: true, shiftKey: true, hasSelection: false }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          code: 'KeyC',
          key: 'C',
          ctrlKey: true,
          shiftKey: true,
          hasSelection: true,
          repeat: true,
        }),
      ),
    ).toEqual({ kind: 'suppress' });
  });

  it('Ctrl+V 与 Ctrl+Shift+V 在可写态允许原生优先粘贴，只读态与 repeat 抑制', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'v', ctrlKey: true, writable: true }),
      ),
    ).toEqual({ kind: 'paste', allowNativePaste: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'V', ctrlKey: true, shiftKey: true, writable: true }),
      ),
    ).toEqual({ kind: 'paste', allowNativePaste: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'v', ctrlKey: true, writable: false }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'V', ctrlKey: true, shiftKey: true, writable: false }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'v', ctrlKey: true, writable: true, repeat: true }),
      ),
    ).toEqual({ kind: 'suppress' });
  });

  it('只读或已退出终端仍允许复制已选文本', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true, writable: false }),
      ),
    ).toEqual({ kind: 'copy', clearSelection: true });
  });
});

describe('decideTerminalClipboardShortcut - macOS', () => {
  it('Cmd+C 有选区复制、无选区抑制，Ctrl+C 无论有无选区始终放行中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyC', key: 'c', metaKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'copy', clearSelection: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          platform: 'macos',
          code: 'KeyC',
          key: 'c',
          metaKey: true,
          hasSelection: false,
        }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          platform: 'macos',
          code: 'KeyC',
          key: 'c',
          ctrlKey: true,
          hasSelection: false,
        }),
      ),
    ).toEqual({ kind: 'passthrough' });
  });

  it('Cmd+V 可写态粘贴、只读与 repeat 抑制，Ctrl+V 与 Cmd+Shift+V 放行', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyV', key: 'v', metaKey: true, writable: true }),
      ),
    ).toEqual({ kind: 'paste', allowNativePaste: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyV', key: 'v', metaKey: true, writable: false }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          platform: 'macos',
          code: 'KeyV',
          key: 'v',
          metaKey: true,
          writable: true,
          repeat: true,
        }),
      ),
    ).toEqual({ kind: 'suppress' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyV', key: 'v', ctrlKey: true, writable: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          platform: 'macos',
          code: 'KeyV',
          key: 'V',
          metaKey: true,
          shiftKey: true,
          writable: true,
        }),
      ),
    ).toEqual({ kind: 'passthrough' });
  });
});

describe('decideTerminalClipboardShortcut - 通用边界', () => {
  it('IME 组合态、AltGraph、附加 Alt/Meta 组合与非目标键一律放行', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true, isComposing: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'v', ctrlKey: true, altGraph: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, altKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyV', key: 'v', ctrlKey: true, metaKey: true }),
      ),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(makeInput({ code: 'KeyZ', key: 'z', ctrlKey: true })),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideTerminalClipboardShortcut(makeInput({ code: 'KeyA', key: 'a', ctrlKey: true })),
    ).toEqual({ kind: 'passthrough' });
  });
});

describe('planTerminalPasteCompletion', () => {
  /** 构造默认目标可用、原生粘贴已发生的粘贴完成输入。 */
  function makePasteInput(
    overrides: Partial<TerminalPasteCompletionInput> = {},
  ): TerminalPasteCompletionInput {
    return {
      nativePasteSeen: true,
      clipboardText: null,
      targetReady: true,
      ...overrides,
    };
  }

  it('目标不可用时返回空计划', () => {
    expect(planTerminalPasteCompletion(makePasteInput({ targetReady: false }))).toEqual([]);
    expect(
      planTerminalPasteCompletion(
        makePasteInput({ targetReady: false, nativePasteSeen: false, clipboardText: 'echo HI' }),
      ),
    ).toEqual([]);
  });

  it('原生粘贴已发生时只清除高亮，不重复写入文本', () => {
    expect(planTerminalPasteCompletion(makePasteInput())).toEqual(['clear-selection-highlight']);
    expect(
      planTerminalPasteCompletion(
        makePasteInput({ nativePasteSeen: true, clipboardText: 'should-not-paste' }),
      ),
    ).toEqual(['clear-selection-highlight']);
  });

  it('原生粘贴缺失且剪贴板非空时先回退粘贴再清除高亮', () => {
    for (const clipboardText of ['echo ONE', 'echo ONE\necho TWO', '   ', '\n']) {
      expect(
        planTerminalPasteCompletion(
          makePasteInput({ nativePasteSeen: false, clipboardText }),
        ),
      ).toEqual(['paste-clipboard', 'clear-selection-highlight']);
    }
  });

  it('原生粘贴缺失且剪贴板为空或不可读时返回空计划', () => {
    expect(
      planTerminalPasteCompletion(makePasteInput({ nativePasteSeen: false, clipboardText: null })),
    ).toEqual([]);
    expect(
      planTerminalPasteCompletion(makePasteInput({ nativePasteSeen: false, clipboardText: '' })),
    ).toEqual([]);
  });
});

describe('resolveClearSelectionMouseModifiers', () => {
  it('普通模式无修饰键，鼠标上报模式下按平台附带强制选择修饰键', () => {
    expect(resolveClearSelectionMouseModifiers('other', false)).toEqual({
      shiftKey: false,
      altKey: false,
    });
    expect(resolveClearSelectionMouseModifiers('macos', false)).toEqual({
      shiftKey: false,
      altKey: false,
    });
    expect(resolveClearSelectionMouseModifiers('other', true)).toEqual({
      shiftKey: true,
      altKey: false,
    });
    expect(resolveClearSelectionMouseModifiers('macos', true)).toEqual({
      shiftKey: false,
      altKey: true,
    });
  });
});
