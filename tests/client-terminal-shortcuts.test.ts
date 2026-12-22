/** 侧栏 Shell 卡片剪贴板快捷键纯逻辑判定、平台检测与选区清除修饰键单元测试。 */
import { describe, expect, it } from 'vitest';
import {
  charDisplayWidth,
  charIndexToDisplayCol,
  decideBackspaceGuard,
  detectTerminalPrompt,
  displayColToCharIndex,
  extractCommandTextAndCursor,
  matchShellPromptPrefix,
  sliceByDisplayCols,
  stringDisplayWidth,
} from '../src/client/sidebar-file-tools/terminal-input-model.ts';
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
        planTerminalPasteCompletion(makePasteInput({ nativePasteSeen: false, clipboardText })),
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

describe('Unicode 显示宽度与行列映射', () => {
  it('正确计算 ASCII、中文宽字符、零宽组合符与 Emoji 显示列宽', () => {
    expect(charDisplayWidth('a'.codePointAt(0) ?? 0)).toBe(1);
    expect(charDisplayWidth('你'.codePointAt(0) ?? 0)).toBe(2);
    expect(charDisplayWidth(0x0301)).toBe(0);
    expect(charDisplayWidth('🚀'.codePointAt(0) ?? 0)).toBe(2);
    expect(charDisplayWidth(0)).toBe(0);

    expect(stringDisplayWidth('')).toBe(0);
    expect(stringDisplayWidth('abc')).toBe(3);
    expect(stringDisplayWidth('你好')).toBe(4);
    expect(stringDisplayWidth('a你b好')).toBe(6);
    expect(stringDisplayWidth('e\u0301')).toBe(1);
  });

  it('displayColToCharIndex 与 charIndexToDisplayCol 在含宽字符与边界值下互逆且安全钳制', () => {
    const sample = 'a你b好c';
    expect(displayColToCharIndex(sample, -3)).toBe(0);
    expect(displayColToCharIndex(sample, 0)).toBe(0);
    expect(displayColToCharIndex(sample, 1)).toBe(1);
    expect(displayColToCharIndex(sample, 2)).toBe(1);
    expect(displayColToCharIndex(sample, 3)).toBe(2);
    expect(displayColToCharIndex(sample, 4)).toBe(3);
    expect(displayColToCharIndex(sample, 6)).toBe(4);
    expect(displayColToCharIndex(sample, 99)).toBe(sample.length);

    expect(charIndexToDisplayCol(sample, -1)).toBe(0);
    expect(charIndexToDisplayCol(sample, 0)).toBe(0);
    expect(charIndexToDisplayCol(sample, 1)).toBe(1);
    expect(charIndexToDisplayCol(sample, 2)).toBe(3);
    expect(charIndexToDisplayCol(sample, 3)).toBe(4);
    expect(charIndexToDisplayCol(sample, 99)).toBe(7);

    expect(sliceByDisplayCols('$ echo 你好', 2)).toBe('echo 你好');
    expect(sliceByDisplayCols('$ echo 你好', 2, 7)).toBe('echo ');
  });
});

describe('matchShellPromptPrefix 与 detectTerminalPrompt', () => {
  it('识别 Git Bash、PowerShell、cmd.exe 与 POSIX 提示符并排除次级续行提示符', () => {
    expect(matchShellPromptPrefix('$ echo hi')).toEqual({ prefix: '$ ', shellKind: 'posix' });
    expect(matchShellPromptPrefix('bash-5.2$ ls')).toEqual({
      prefix: 'bash-5.2$ ',
      shellKind: 'posix',
    });
    expect(matchShellPromptPrefix('admin@host:~/repo$ git status')).toEqual({
      prefix: 'admin@host:~/repo$ ',
      shellKind: 'posix',
    });
    expect(matchShellPromptPrefix('root@box:/# id')).toEqual({
      prefix: 'root@box:/# ',
      shellKind: 'posix',
    });
    expect(matchShellPromptPrefix('❯ pnpm check')).toEqual({ prefix: '❯ ', shellKind: 'posix' });
    expect(matchShellPromptPrefix('PS D:\\Git\\repo> dir')).toEqual({
      prefix: 'PS D:\\Git\\repo> ',
      shellKind: 'powershell',
    });
    expect(matchShellPromptPrefix('>> echo 2')).toEqual({ prefix: '>> ', shellKind: 'powershell' });
    expect(matchShellPromptPrefix('D:\\Git\\repo>dir')).toEqual({
      prefix: 'D:\\Git\\repo>',
      shellKind: 'cmd',
    });

    expect(matchShellPromptPrefix('> continuation')).toBeUndefined();
    expect(matchShellPromptPrefix('plain output')).toBeUndefined();
    expect(matchShellPromptPrefix('')).toBeUndefined();
  });

  it('在单行、多行及含 $ 变量命令中准确推导 startRow、endRow 与 promptEndCol', () => {
    expect(
      detectTerminalPrompt({
        rows: ['admin@WIN MINGW64 /d/repo', '$ echo $PATH', ''],
        cols: 80,
        cursor: { row: 1, col: 12, visible: true },
        awaitingNewPrompt: false,
      }),
    ).toEqual({
      startRow: 1,
      endRow: 1,
      promptEndCol: 2,
      promptPrefix: '$ ',
      shellKind: 'posix',
    });

    expect(
      detectTerminalPrompt({
        rows: ['$ ls', 'file.ts', '$ echo 1', 'echo 2', 'echo 3', ''],
        cols: 80,
        cursor: { row: 3, col: 2, visible: true },
        awaitingNewPrompt: false,
      }),
    ).toEqual({
      startRow: 2,
      endRow: 4,
      promptEndCol: 2,
      promptPrefix: '$ ',
      shellKind: 'posix',
    });

    // 锁定提示符优先：即使命令内含有匹配片段，仍沿用已锁定前缀
    expect(
      detectTerminalPrompt({
        rows: ['$ echo $HOME'],
        cols: 80,
        cursor: { row: 0, col: 12, visible: true },
        awaitingNewPrompt: false,
        lockedPrompt: { startRow: 0, prefix: '$ ', shellKind: 'posix' },
      }),
    ).toEqual({
      startRow: 0,
      endRow: 0,
      promptEndCol: 2,
      promptPrefix: '$ ',
      shellKind: 'posix',
    });
  });

  it('光标隐藏、等待新提示符或无提示符时返回 undefined', () => {
    expect(
      detectTerminalPrompt({
        rows: ['$ sleep 10', ''],
        cols: 80,
        cursor: { row: 1, col: 0, visible: false },
        awaitingNewPrompt: false,
      }),
    ).toBeUndefined();

    expect(
      detectTerminalPrompt({
        rows: ['$ sleep 10', ''],
        cols: 80,
        cursor: { row: 1, col: 0, visible: true },
        awaitingNewPrompt: true,
      }),
    ).toBeUndefined();

    expect(
      detectTerminalPrompt({
        rows: ['vim buffer line'],
        cols: 80,
        cursor: { row: 0, col: 3, visible: true },
        awaitingNewPrompt: false,
      }),
    ).toBeUndefined();
  });

  it('extractCommandTextAndCursor 正确区分软折行与硬换行并计算字符偏移', () => {
    const prompt = {
      startRow: 0,
      endRow: 2,
      promptEndCol: 2,
      promptPrefix: '$ ',
      shellKind: 'posix' as const,
    };
    // 硬换行（每行长度远小于 cols=40）
    expect(
      extractCommandTextAndCursor(['$ echo 1', 'echo 2', 'echo 3'], 40, prompt, {
        row: 1,
        col: 4,
        visible: true,
      }),
    ).toEqual({
      text: 'echo 1\necho 2\necho 3',
      cursorOffset: 11,
    });

    // 软折行（第 0 行占满 cols=10）
    expect(
      extractCommandTextAndCursor(
        ['$ 12345678', '90ab'],
        10,
        { ...prompt, endRow: 1 },
        { row: 1, col: 2, visible: true },
      ),
    ).toEqual({
      text: '1234567890ab',
      cursorOffset: 10,
    });
  });
});

describe('decideBackspaceGuard - 提示符边界保护', () => {
  const prompt = {
    startRow: 2,
    endRow: 2,
    promptEndCol: 2,
    promptPrefix: '$ ',
    shellKind: 'posix' as const,
  };

  it('位于提示符起点边界时阻断 Backspace，防止删除 $ 符号', () => {
    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt,
        cursor: { row: 2, col: 2, visible: true },
      }),
    ).toBe('suppress');

    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt,
        cursor: { row: 2, col: 1, visible: true },
      }),
    ).toBe('suppress');
  });

  it('位于提示符后输入区、跨行第 2 行、只读或无提示符时放行', () => {
    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt,
        cursor: { row: 2, col: 5, visible: true },
      }),
    ).toBe('passthrough');

    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt: { ...prompt, endRow: 3 },
        cursor: { row: 3, col: 0, visible: true },
      }),
    ).toBe('passthrough');

    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt: undefined,
        cursor: { row: 2, col: 2, visible: true },
      }),
    ).toBe('passthrough');

    expect(
      decideBackspaceGuard({
        writable: false,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt,
        cursor: { row: 2, col: 2, visible: true },
      }),
    ).toBe('passthrough');

    expect(
      decideBackspaceGuard({
        writable: true,
        isComposing: true,
        altGraph: false,
        hasModifier: false,
        key: 'Backspace',
        code: 'Backspace',
        prompt,
        cursor: { row: 2, col: 2, visible: true },
      }),
    ).toBe('passthrough');
  });
});
