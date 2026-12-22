/** 侧栏 Shell 卡片剪贴板快捷键纯逻辑判定、平台检测与选区清除修饰键单元测试。 */
import { describe, expect, it } from 'vitest';
import {
  charDisplayWidth,
  charIndexToDisplayCol,
  decideBackspaceGuard,
  decideSelectionKeyInteraction,
  decideTerminalUndoShortcut,
  detectTerminalPrompt,
  displayColToCharIndex,
  extractCommandTextAndCursor,
  matchShellPromptPrefix,
  planLineNavigation,
  planSelectionDeleteSequence,
  planTextDiffSequence,
  sliceByDisplayCols,
  stringDisplayWidth,
  TerminalUndoDispatcher,
  TerminalUndoStack,
  validateEditableSelection,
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
  it('Ctrl+C 有选区时复制并保留选区，无选区时放行中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'copy' });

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
    ).toEqual({ kind: 'copy' });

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

  it('Ctrl+V 与 Ctrl+Shift+V 在可写态含 repeat 允许原生优先粘贴，只读态抑制', () => {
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
    ).toEqual({ kind: 'paste', allowNativePaste: true });

    expect(
      decideTerminalClipboardShortcut(
        makeInput({
          code: 'KeyV',
          key: 'V',
          ctrlKey: true,
          shiftKey: true,
          writable: true,
          repeat: true,
        }),
      ),
    ).toEqual({ kind: 'paste', allowNativePaste: true });
  });

  it('只读或已退出终端仍允许复制已选文本并保留选区', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ code: 'KeyC', key: 'c', ctrlKey: true, hasSelection: true, writable: false }),
      ),
    ).toEqual({ kind: 'copy' });
  });
});

describe('decideTerminalClipboardShortcut - macOS', () => {
  it('Cmd+C 有选区复制、无选区抑制，Ctrl+C 无论有无选区始终放行中断', () => {
    expect(
      decideTerminalClipboardShortcut(
        makeInput({ platform: 'macos', code: 'KeyC', key: 'c', metaKey: true, hasSelection: true }),
      ),
    ).toEqual({ kind: 'copy' });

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

  it('Cmd+V 可写态含 repeat 粘贴、只读抑制，Ctrl+V 与 Cmd+Shift+V 放行', () => {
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
    ).toEqual({ kind: 'paste', allowNativePaste: true });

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

    // 长路径提示符自身发生软折行跨行时（如 cmd.exe 窄视口），解析出实际续行提示符列边界
    expect(
      detectTerminalPrompt({
        rows: ['C:\\Users\\admin\\AppData\\Local\\Temp\\rdt\\', 'test-workspace>echo hello'],
        cols: 38,
        cursor: { row: 1, col: 20, visible: true },
        awaitingNewPrompt: false,
      }),
    ).toEqual({
      startRow: 1,
      endRow: 1,
      promptEndCol: 15,
      promptPrefix: 'test-workspace>',
      shellKind: 'cmd',
    });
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

describe('validateEditableSelection 与 planSelectionDeleteSequence', () => {
  const prompt = {
    startRow: 1,
    endRow: 1,
    promptEndCol: 2,
    promptPrefix: '$ ',
    shellKind: 'posix' as const,
  };

  it('校验单行、多行及含宽字符选区偏移，并拒绝越界提示符或历史输出选区', () => {
    // 单行选中 "hello"
    expect(
      validateEditableSelection(['prev output', '$ echo hello world'], 80, prompt, {
        startRow: 1,
        startCol: 7,
        endRow: 1,
        endCol: 12,
        text: 'hello',
      }),
    ).toEqual({ startOffset: 5, endOffset: 10 });

    // 选区包含宽字符 "你好"（列 7..11）
    expect(
      validateEditableSelection(['prev', '$ echo 你好 world'], 80, prompt, {
        startRow: 1,
        startCol: 7,
        endRow: 1,
        endCol: 11,
        text: '你好',
      }),
    ).toEqual({ startOffset: 5, endOffset: 7 });

    // 选区超出末尾空白时安全裁剪到命令末尾
    expect(
      validateEditableSelection(['prev', '$ echo hi'], 80, prompt, {
        startRow: 1,
        startCol: 7,
        endRow: 1,
        endCol: 30,
        text: 'hi',
      }),
    ).toEqual({ startOffset: 5, endOffset: 7 });

    // 多行命令跨行选区
    expect(
      validateEditableSelection(
        ['prev', '$ echo 1', 'echo 2', 'echo 3'],
        80,
        { ...prompt, endRow: 3 },
        {
          startRow: 1,
          startCol: 7,
          endRow: 2,
          endCol: 4,
          text: '1\necho',
        },
      ),
    ).toEqual({ startOffset: 5, endOffset: 11 });

    // 选区命中提示符 "$ " 时拒绝
    expect(
      validateEditableSelection(['prev', '$ echo hi'], 80, prompt, {
        startRow: 1,
        startCol: 0,
        endRow: 1,
        endCol: 5,
        text: '$ ech',
      }),
    ).toBeUndefined();

    // 选区命中历史输出行时拒绝
    expect(
      validateEditableSelection(['prev output', '$ echo hi'], 80, prompt, {
        startRow: 0,
        startCol: 0,
        endRow: 0,
        endCol: 4,
        text: 'prev',
      }),
    ).toBeUndefined();

    // 空选区返回 undefined
    expect(
      validateEditableSelection(['prev', '$ echo hi'], 80, prompt, {
        startRow: 1,
        startCol: 3,
        endRow: 1,
        endCol: 3,
        text: '',
      }),
    ).toBeUndefined();
  });

  it('根据光标在选区前、中、后规划准确的左右移动与退格步骤', () => {
    // 光标在末尾（offset=16），删除 "hello"（5..10）
    expect(planSelectionDeleteSequence('echo hello world', 16, 5, 10)).toEqual([
      { kind: 'move-left', count: 6 },
      { kind: 'backspace', count: 5 },
    ]);

    // 光标在选区前（offset=0），删除 "hello"（5..10）
    expect(planSelectionDeleteSequence('echo hello world', 0, 5, 10)).toEqual([
      { kind: 'move-right', count: 10 },
      { kind: 'backspace', count: 5 },
    ]);

    // 光标正好在选区末尾（offset=10），直接退格 5 次
    expect(planSelectionDeleteSequence('echo hello world', 10, 5, 10)).toEqual([
      { kind: 'backspace', count: 5 },
    ]);

    // 含宽字符 / 代理对 Emoji（按码点计数而非 UTF-16 长度）
    expect(planSelectionDeleteSequence('echo 🚀 ok', 10, 5, 7)).toEqual([
      { kind: 'move-left', count: 3 },
      { kind: 'backspace', count: 1 },
    ]);
  });
});

describe('decideSelectionKeyInteraction', () => {
  it('覆盖可编辑选区删除/替换、不可编辑选区仅清选区、IME 与只读放行', () => {
    expect(
      decideSelectionKeyInteraction({
        writable: true,
        isComposing: false,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'Backspace',
        code: 'Backspace',
        hasSelection: true,
        selectionEditable: true,
      }),
    ).toEqual({ kind: 'delete-selection' });

    expect(
      decideSelectionKeyInteraction({
        writable: true,
        isComposing: false,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'Delete',
        code: 'Delete',
        hasSelection: true,
        selectionEditable: false,
      }),
    ).toEqual({ kind: 'clear-selection-only' });

    expect(
      decideSelectionKeyInteraction({
        writable: true,
        isComposing: false,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'x',
        code: 'KeyX',
        hasSelection: true,
        selectionEditable: true,
      }),
    ).toEqual({ kind: 'replace-selection-char', char: 'x' });

    expect(
      decideSelectionKeyInteraction({
        writable: true,
        isComposing: false,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'x',
        code: 'KeyX',
        hasSelection: true,
        selectionEditable: false,
      }),
    ).toEqual({ kind: 'clear-and-passthrough' });

    expect(
      decideSelectionKeyInteraction({
        writable: true,
        isComposing: true,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'Backspace',
        code: 'Backspace',
        hasSelection: true,
        selectionEditable: true,
      }),
    ).toEqual({ kind: 'passthrough' });

    expect(
      decideSelectionKeyInteraction({
        writable: false,
        isComposing: false,
        altGraph: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        key: 'Backspace',
        code: 'Backspace',
        hasSelection: true,
        selectionEditable: true,
      }),
    ).toEqual({ kind: 'passthrough' });
  });
});

describe('planLineNavigation - 多行与折行上下键导航', () => {
  const multilinePrompt = {
    startRow: 0,
    endRow: 2,
    promptEndCol: 2,
    promptPrefix: '$ ',
    shellKind: 'posix' as const,
  };

  it('在硬换行多行命令中间行按上下键时先跨行移动并保持粘性列号', () => {
    const rows = ['$ echo 123456', 'a', 'echo abcdef'];
    // 第 2 行 col=6 按 ↑ 到第 1 行短行 "a"（钳制到 col=1），stickyCol=6
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows,
        cols: 40,
        prompt: multilinePrompt,
        cursor: { row: 2, col: 6, visible: true },
        preferredCol: null,
      }),
    ).toEqual({
      kind: 'move',
      steps: [{ kind: 'move-left', count: 7 }],
      preferredCol: 6,
    });

    // 第 1 行 col=1 带 stickyCol=6 继续按 ↑ 到第 0 行（含 "$ "），落到 col=6
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows,
        cols: 40,
        prompt: multilinePrompt,
        cursor: { row: 1, col: 1, visible: true },
        preferredCol: 6,
      }),
    ).toEqual({
      kind: 'move',
      steps: [{ kind: 'move-left', count: 9 }],
      preferredCol: 6,
    });

    // 第 0 行 col=6 按 ↓ 到第 1 行 col=1
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'down',
        rows,
        cols: 40,
        prompt: multilinePrompt,
        cursor: { row: 0, col: 6, visible: true },
        preferredCol: null,
      }),
    ).toEqual({
      kind: 'move',
      steps: [{ kind: 'move-right', count: 9 }],
      preferredCol: 6,
    });
  });

  it('在软折行长命令内按上下键不计硬换行步数', () => {
    const rows = ['$ 12345678', '90abcdef'];
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows,
        cols: 10,
        prompt: { ...multilinePrompt, endRow: 1 },
        cursor: { row: 1, col: 4, visible: true },
        preferredCol: null,
      }),
    ).toEqual({
      kind: 'move',
      steps: [{ kind: 'move-left', count: 10 }],
      preferredCol: 4,
    });
  });

  it('到达首行按 ↑、到达末行按 ↓、单行命令、PowerShell >> 续行及不可编辑态一律放行', () => {
    const rows = ['$ echo 1', 'echo 2'];
    // 首行按 ↑ 放行切历史
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows,
        cols: 40,
        prompt: { ...multilinePrompt, endRow: 1 },
        cursor: { row: 0, col: 4, visible: true },
        preferredCol: null,
      }),
    ).toEqual({ kind: 'passthrough' });

    // 末行按 ↓ 放行切历史
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'down',
        rows,
        cols: 40,
        prompt: { ...multilinePrompt, endRow: 1 },
        cursor: { row: 1, col: 4, visible: true },
        preferredCol: null,
      }),
    ).toEqual({ kind: 'passthrough' });

    // 单行命令放行
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows: ['$ echo 1'],
        cols: 40,
        prompt: { ...multilinePrompt, endRow: 0 },
        cursor: { row: 0, col: 4, visible: true },
        preferredCol: null,
      }),
    ).toEqual({ kind: 'passthrough' });

    // PowerShell >> 原生续行放行
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows: ['PS D:\\> echo 1', '>> echo 2'],
        cols: 40,
        prompt: {
          startRow: 0,
          endRow: 1,
          promptEndCol: 8,
          promptPrefix: 'PS D:\\> ',
          shellKind: 'powershell',
        },
        cursor: { row: 1, col: 4, visible: true },
        preferredCol: null,
      }),
    ).toEqual({ kind: 'passthrough' });

    // 无提示符或隐藏光标放行
    expect(
      planLineNavigation({
        writable: true,
        isComposing: false,
        altGraph: false,
        hasModifier: false,
        direction: 'up',
        rows: ['vim', 'line'],
        cols: 40,
        prompt: undefined,
        cursor: { row: 1, col: 2, visible: true },
        preferredCol: null,
      }),
    ).toEqual({ kind: 'passthrough' });
  });
});

describe('decideTerminalUndoShortcut', () => {
  it('覆盖 Windows/Linux 与 macOS 撤销重做键位及运行态/只读放行', () => {
    expect(
      decideTerminalUndoShortcut({
        platform: 'other',
        code: 'KeyZ',
        key: 'z',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: true,
      }),
    ).toBe('undo');

    expect(
      decideTerminalUndoShortcut({
        platform: 'other',
        code: 'KeyY',
        key: 'y',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: true,
      }),
    ).toBe('redo');

    expect(
      decideTerminalUndoShortcut({
        platform: 'other',
        code: 'KeyZ',
        key: 'Z',
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: true,
      }),
    ).toBe('redo');

    expect(
      decideTerminalUndoShortcut({
        platform: 'macos',
        code: 'KeyZ',
        key: 'z',
        ctrlKey: false,
        metaKey: true,
        shiftKey: false,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: true,
      }),
    ).toBe('undo');

    expect(
      decideTerminalUndoShortcut({
        platform: 'macos',
        code: 'KeyZ',
        key: 'z',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: true,
      }),
    ).toBe('passthrough');

    // 前台程序运行态（hasActivePrompt: false）放行原生 ^Z
    expect(
      decideTerminalUndoShortcut({
        platform: 'other',
        code: 'KeyZ',
        key: 'z',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        altGraph: false,
        isComposing: false,
        writable: true,
        hasActivePrompt: false,
      }),
    ).toBe('passthrough');
  });
});

describe('TerminalUndoStack 与 planTextDiffSequence', () => {
  it('合并同组连续键入并在空白、超时、粘贴与删除时生成原子检查点，支持多步撤销与重做', () => {
    const stack = new TerminalUndoStack();
    stack.recordBeforeEdit({ text: '', cursorOffset: 0 }, 'typing', 100);
    stack.recordBeforeEdit({ text: 'e', cursorOffset: 1 }, 'typing', 150);
    stack.recordBeforeEdit({ text: 'ec', cursorOffset: 2 }, 'typing', 200);
    // 空格或原子粘贴强制分段
    stack.recordBeforeEdit({ text: 'echo', cursorOffset: 4 }, 'atomic', 250);
    stack.recordBeforeEdit({ text: 'echo ', cursorOffset: 5 }, 'atomic', 300);

    expect(stack.undoEntries).toEqual([
      { text: '', cursorOffset: 0 },
      { text: 'echo', cursorOffset: 4 },
      { text: 'echo ', cursorOffset: 5 },
    ]);

    expect(stack.undo({ text: 'echo world', cursorOffset: 10 })).toEqual({
      text: 'echo ',
      cursorOffset: 5,
    });
    expect(stack.undo({ text: 'echo ', cursorOffset: 5 })).toEqual({
      text: 'echo',
      cursorOffset: 4,
    });
    expect(stack.redoEntries.length).toBe(2);

    expect(stack.redo({ text: 'echo', cursorOffset: 4 })).toEqual({
      text: 'echo ',
      cursorOffset: 5,
    });

    // 新编辑清空 redo 栈
    stack.recordBeforeEdit({ text: 'echo ', cursorOffset: 5 }, 'typing', 2000);
    expect(stack.redoEntries).toEqual([]);
  });

  it('栈条目超过上限 100 时裁剪最旧记录，空栈返回 undefined', () => {
    const stack = new TerminalUndoStack();
    expect(stack.undo({ text: '', cursorOffset: 0 })).toBeUndefined();
    expect(stack.redo({ text: '', cursorOffset: 0 })).toBeUndefined();

    for (let i = 0; i < 120; i += 1) {
      stack.recordBeforeEdit({ text: `cmd-${i}`, cursorOffset: i }, 'atomic', i * 1000);
    }
    expect(stack.undoEntries.length).toBe(100);
    expect(stack.undoEntries[0]).toEqual({ text: 'cmd-20', cursorOffset: 20 });

    stack.reset();
    expect(stack.undoEntries).toEqual([]);
    expect(stack.redoEntries).toEqual([]);
  });

  it('planTextDiffSequence 生成最小差分步骤并对含换行多行插入启用括号粘贴', () => {
    expect(
      planTextDiffSequence(
        { text: 'echo world', cursorOffset: 10 },
        { text: 'echo ', cursorOffset: 5 },
      ),
    ).toEqual([{ kind: 'backspace', count: 5 }]);

    expect(
      planTextDiffSequence(
        { text: 'echo ', cursorOffset: 5 },
        { text: 'echo world', cursorOffset: 10 },
      ),
    ).toEqual([{ kind: 'insert-text', text: 'world', bracketed: false }]);

    expect(
      planTextDiffSequence(
        { text: 'one\nthree', cursorOffset: 9 },
        { text: 'one\nalpha\nthree', cursorOffset: 11 },
      ),
    ).toEqual([
      { kind: 'move-left', count: 5 },
      { kind: 'insert-text', text: 'alpha\n', bracketed: true },
      { kind: 'move-right', count: 1 },
    ]);

    expect(
      planTextDiffSequence({ text: 'abc', cursorOffset: 3 }, { text: 'abc', cursorOffset: 1 }),
    ).toEqual([{ kind: 'move-left', count: 2 }]);

    expect(
      planTextDiffSequence({ text: 'abc', cursorOffset: 1 }, { text: 'abc', cursorOffset: 1 }),
    ).toEqual([]);
  });
});

describe('TerminalUndoDispatcher - 连续撤销预期快照推进', () => {
  it('DOM 未回显时连续撤销与重做基于上一目标快照依次推进', () => {
    const stack = new TerminalUndoStack();
    stack.recordBeforeEdit({ text: '', cursorOffset: 0 }, 'atomic', 1);
    stack.recordBeforeEdit({ text: 'ab', cursorOffset: 2 }, 'atomic', 2);

    const dispatcher = new TerminalUndoDispatcher();
    const stale = { text: 'abcd', cursorOffset: 4 };

    expect(dispatcher.plan(stack, 'undo', stale)).toEqual({
      current: { text: 'abcd', cursorOffset: 4 },
      target: { text: 'ab', cursorOffset: 2 },
    });
    expect(dispatcher.plan(stack, 'undo', stale)).toEqual({
      current: { text: 'ab', cursorOffset: 2 },
      target: { text: '', cursorOffset: 0 },
    });
    expect(dispatcher.plan(stack, 'undo', stale)).toBeUndefined();

    expect(dispatcher.plan(stack, 'redo', stale)).toEqual({
      current: { text: '', cursorOffset: 0 },
      target: { text: 'ab', cursorOffset: 2 },
    });
    expect(dispatcher.plan(stack, 'redo', stale)).toEqual({
      current: { text: 'ab', cursorOffset: 2 },
      target: { text: 'abcd', cursorOffset: 4 },
    });
  });

  it('invalidate 后丢弃预期快照并基于最新 DOM 状态计算', () => {
    const stack = new TerminalUndoStack();
    stack.recordBeforeEdit({ text: '', cursorOffset: 0 }, 'atomic', 1);
    stack.recordBeforeEdit({ text: 'ab', cursorOffset: 2 }, 'atomic', 2);

    const dispatcher = new TerminalUndoDispatcher();
    const stale = { text: 'abcd', cursorOffset: 4 };
    expect(dispatcher.plan(stack, 'undo', stale)?.target).toEqual({ text: 'ab', cursorOffset: 2 });

    dispatcher.invalidate();
    const edited = { text: 'xz', cursorOffset: 2 };
    expect(dispatcher.plan(stack, 'undo', edited)).toEqual({
      current: { text: 'xz', cursorOffset: 2 },
      target: { text: '', cursorOffset: 0 },
    });
  });

  it('空历史栈返回 undefined 并保留当前预期供随后重做使用', () => {
    const dispatcher = new TerminalUndoDispatcher();
    const emptyStack = new TerminalUndoStack();
    expect(dispatcher.plan(emptyStack, 'undo', { text: 'cmd', cursorOffset: 3 })).toBeUndefined();

    const stack = new TerminalUndoStack();
    stack.recordBeforeEdit({ text: '', cursorOffset: 0 }, 'atomic', 1);
    const stale = { text: 'cmd', cursorOffset: 3 };
    expect(dispatcher.plan(stack, 'undo', stale)?.target).toEqual({ text: '', cursorOffset: 0 });
    expect(dispatcher.plan(stack, 'undo', stale)).toBeUndefined();
    expect(dispatcher.plan(stack, 'redo', stale)?.target).toEqual({ text: 'cmd', cursorOffset: 3 });
  });
});
