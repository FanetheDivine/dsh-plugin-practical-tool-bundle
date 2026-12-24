/**
 * 目录浏览顶栏扩展纯逻辑单元测试：
 * 覆盖外部应用打开目录解析与偏好存储边界。
 */
import { describe, expect, it } from 'vitest';
import { type PracticalToolKey, zh } from '../src/client/locales.ts';
import { buildDirBrowseTreeState } from '../src/client/sidebar-file-tools/dir-browser-tab.tsx';
import {
  OPEN_IN_APP_CHOICE_STORAGE_KEY,
  readOpenInAppChoice,
  resolveOpenInAppCatalog,
  writeOpenInAppChoice,
} from '../src/client/sidebar-file-tools/dir-open-in-app.tsx';
import {
  addRule,
  buildDirSearchTree,
  DIR_SEARCH_PREFERENCES_KEY,
  defaultDirSearchPreferences,
  defaultRules,
  enabledPaths,
  isDefaultRules,
  normalizeRulePath,
  readDirSearchPreferences,
  removeRule,
  resolveEmptyHintKey,
  setRuleEnabled,
  writeDirSearchPreferences,
} from '../src/client/sidebar-file-tools/dir-search-model.ts';
import {
  classifyFileSearchShortcutTarget,
  type FileSearchTargetFlags,
  isFileSearchShortcut,
} from '../src/client/sidebar-file-tools/file-shortcuts.ts';

const t = (key: PracticalToolKey): string => zh[key];

/** 构造内存 Storage 替身供确定性测试。 */
function makeMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('dir-open-in-app catalog & choice helpers', () => {
  it('resolveOpenInAppCatalog 仅保留受支持应用、去重并优先命中有效默认偏好', () => {
    const catalog = resolveOpenInAppCatalog(
      ['explorer', 'unknown-app', 'vscode', 'explorer', 'windowsterminal'],
      'vscode',
      t,
    );
    expect(catalog.apps.map((item) => item.id)).toEqual(['explorer', 'vscode', 'windowsterminal']);
    expect(catalog.apps[0]?.icon).toBe('open-in-app/icon/explorer');
    expect(catalog.preferred?.id).toBe('vscode');
    expect(catalog.preferred?.name).toBe('VS Code');
  });

  it('resolveOpenInAppCatalog 在偏好失效或缺失时回退首项，空列表返回 undefined', () => {
    const fallback = resolveOpenInAppCatalog(['finder', 'cursor'], 'missing', t);
    expect(fallback.preferred?.id).toBe('finder');

    const empty = resolveOpenInAppCatalog(['unsupported-1', 'unsupported-2'], 'explorer', t);
    expect(empty.apps).toEqual([]);
    expect(empty.preferred).toBeUndefined();
  });

  it('readOpenInAppChoice 与 writeOpenInAppChoice 正确读写存储并在异常时安全降级', () => {
    const storage = makeMemoryStorage();
    expect(readOpenInAppChoice(storage)).toBe('');
    writeOpenInAppChoice('cursor', storage);
    expect(readOpenInAppChoice(storage)).toBe('cursor');
    expect(storage.dump()[OPEN_IN_APP_CHOICE_STORAGE_KEY]).toBe('cursor');

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readOpenInAppChoice(broken)).toBe('');
    expect(() => writeOpenInAppChoice('vscode', broken)).not.toThrow();
    expect(readOpenInAppChoice(null)).toBe('');
  });
});

describe('dir-search-model pure logic', () => {
  it('normalizeRulePath 规范化相对路径并拒绝空值、NUL、绝对路径、越界段与通配符', () => {
    expect(normalizeRulePath(' ./dist// ')).toEqual({ kind: 'ok', path: 'dist' });
    expect(normalizeRulePath('packages\\app\\out/')).toEqual({
      kind: 'ok',
      path: 'packages/app/out',
    });
    expect(normalizeRulePath('   ')).toEqual({ kind: 'invalid', reason: 'empty' });
    expect(normalizeRulePath('a\0b')).toEqual({ kind: 'invalid', reason: 'nul' });
    expect(normalizeRulePath('/etc/passwd')).toEqual({ kind: 'invalid', reason: 'absolute' });
    expect(normalizeRulePath('C:/temp')).toEqual({ kind: 'invalid', reason: 'absolute' });
    expect(normalizeRulePath('~/docs')).toEqual({ kind: 'invalid', reason: 'absolute' });
    expect(normalizeRulePath('a/../b')).toEqual({ kind: 'invalid', reason: 'parent' });
    expect(normalizeRulePath('*.log')).toEqual({ kind: 'invalid', reason: 'glob' });
  });

  it('addRule / removeRule / setRuleEnabled / enabledPaths / isDefaultRules 维护规则列表边界', () => {
    const base = defaultRules();
    expect(isDefaultRules(base)).toBe(true);

    const added = addRule(base, 'tmp/cache');
    expect(added.kind).toBe('ok');
    if (added.kind !== 'ok') return;
    expect(added.rules[0]).toEqual({ path: 'tmp/cache', enabled: true });
    expect(isDefaultRules(added.rules)).toBe(false);

    const disabled = setRuleEnabled(added.rules, 'tmp/cache', false);
    expect(enabledPaths(disabled)).not.toContain('tmp/cache');

    // 重新添加已存在且被禁用的规则：去重、置顶并启用
    const reAdded = addRule(disabled, 'tmp/cache/');
    expect(reAdded.kind).toBe('ok');
    if (reAdded.kind !== 'ok') return;
    expect(reAdded.rules[0]).toEqual({ path: 'tmp/cache', enabled: true });
    expect(reAdded.rules.filter((r) => r.path === 'tmp/cache')).toHaveLength(1);

    const removed = removeRule(reAdded.rules, 'tmp/cache');
    expect(isDefaultRules(removed)).toBe(true);
  });

  it('readDirSearchPreferences 与 writeDirSearchPreferences 共享键持久化且新目录默认显示隐藏项', () => {
    const storage = makeMemoryStorage();
    const initial = readDirSearchPreferences('D:/work/proj/', storage);
    expect(initial.showHidden).toBe(true);
    expect(initial.respectGitignore).toBe(true);
    expect(isDefaultRules(initial.rules)).toBe(true);

    writeDirSearchPreferences(
      'D:/work/proj/',
      { showHidden: false, respectGitignore: false },
      storage,
    );
    const reloaded = readDirSearchPreferences('D:/work/proj', storage);
    expect(reloaded.showHidden).toBe(false);
    expect(reloaded.respectGitignore).toBe(false);

    // 写入另一目录不影响已有目录条目
    writeDirSearchPreferences('/opt/other', { showHidden: true }, storage);
    expect(readDirSearchPreferences('D:/work/proj', storage).showHidden).toBe(false);
    expect(readDirSearchPreferences('/opt/other', storage).showHidden).toBe(true);

    // 损坏 JSON 安全回退默认值
    const corrupted = makeMemoryStorage({ [DIR_SEARCH_PREFERENCES_KEY]: '{not-json' });
    expect(readDirSearchPreferences('D:/work/proj', corrupted)).toEqual(
      defaultDirSearchPreferences(),
    );
  });

  it('buildDirSearchTree 自动补齐祖先目录、默认展开并标记无子项命中目录，且省略 meta.hidden', () => {
    const tree = buildDirSearchTree('D:/work/proj/', [
      { path: 'src/a/index.ts', type: 'file' },
      { path: 'docs', type: 'directory' },
      { path: '.claude/rule.md', type: 'file' },
      { path: '.env', type: 'file' },
    ]);
    expect(tree.entries.map((e) => `${e.path}:${e.meta.kind}`)).toEqual([
      'D:/work/proj/src:directory',
      'D:/work/proj/src/a:directory',
      'D:/work/proj/src/a/index.ts:file',
      'D:/work/proj/docs:directory',
      'D:/work/proj/.claude:directory',
      'D:/work/proj/.claude/rule.md:file',
      'D:/work/proj/.env:file',
    ]);
    const hiddenDir = tree.entries.find((e) => e.name === '.claude');
    const hiddenFile = tree.entries.find((e) => e.name === '.env');
    expect(hiddenDir?.meta).toEqual({ kind: 'directory' });
    expect(hiddenFile?.meta).toEqual({ kind: 'file' });
    expect('hidden' in (hiddenDir?.meta ?? {})).toBe(false);
    expect('hidden' in (hiddenFile?.meta ?? {})).toBe(false);
    expect(tree.expanded).toEqual([
      'D:/work/proj/src',
      'D:/work/proj/src/a',
      'D:/work/proj/docs',
      'D:/work/proj/.claude',
    ]);
    expect(tree.directories['D:/work/proj/docs']).toEqual({ omitted: 'unmatched' });
    expect(tree.directories['D:/work/proj/src']).toEqual({});

    const emptyTree = buildDirSearchTree('/tmp/root', []);
    expect(emptyTree.entries).toEqual([]);
    expect(emptyTree.directories['/tmp/root']).toEqual({ omitted: 'unmatched' });
  });

  it('buildDirBrowseTreeState 保留 showHidden 过滤语义且不向树条目传递 meta.hidden', () => {
    const levels = {
      'D:/work/proj': {
        kind: 'ready' as const,
        truncated: false,
        entries: [
          {
            name: '.claude',
            path: 'D:/work/proj/.claude',
            type: 'directory' as const,
            isSymlink: false,
            hidden: true,
          },
          {
            name: '.env',
            path: 'D:/work/proj/.env',
            type: 'file' as const,
            isSymlink: false,
            hidden: true,
          },
          {
            name: 'src',
            path: 'D:/work/proj/src',
            type: 'directory' as const,
            isSymlink: false,
            hidden: false,
          },
        ],
      },
      'D:/work/proj/.only-hidden': {
        kind: 'ready' as const,
        truncated: false,
        entries: [
          {
            name: '.keep',
            path: 'D:/work/proj/.only-hidden/.keep',
            type: 'file' as const,
            isSymlink: false,
            hidden: true,
          },
        ],
      },
    };

    const shown = buildDirBrowseTreeState({
      dir: 'D:/work/proj',
      expanded: ['D:/work/proj/.only-hidden'],
      levels,
      showHidden: true,
      rootKey: 'D:/work/proj',
    });
    expect(shown.treeEntries).toEqual([
      { path: 'D:/work/proj/.claude', name: '.claude', meta: { kind: 'directory' } },
      { path: 'D:/work/proj/.env', name: '.env', meta: { kind: 'file' } },
      { path: 'D:/work/proj/src', name: 'src', meta: { kind: 'directory' } },
      { path: 'D:/work/proj/.only-hidden/.keep', name: '.keep', meta: { kind: 'file' } },
    ]);
    expect(shown.treeDirectories['D:/work/proj/.only-hidden']).toEqual({});

    const hiddenOff = buildDirBrowseTreeState({
      dir: 'D:/work/proj',
      expanded: ['D:/work/proj/.only-hidden'],
      levels,
      showHidden: false,
      rootKey: 'D:/work/proj',
    });
    expect(hiddenOff.treeEntries).toEqual([
      { path: 'D:/work/proj/src', name: 'src', meta: { kind: 'directory' } },
    ]);
    expect(hiddenOff.treeDirectories['D:/work/proj/.only-hidden']).toEqual({ omitted: 'hidden' });
  });

  it('resolveEmptyHintKey 准确映射 8 种过滤开关组合', () => {
    const noRules: readonly { path: string; enabled: boolean }[] = [];
    const oneRule = [{ path: 'dist', enabled: true }];

    expect(
      resolveEmptyHintKey({ rules: noRules, showHidden: true, respectGitignore: false }),
    ).toBeUndefined();
    expect(
      resolveEmptyHintKey({ rules: noRules, showHidden: false, respectGitignore: false }),
    ).toBe('sidebarFileTools.ops.dirBrowser.search.emptyHint.hidden');
    expect(resolveEmptyHintKey({ rules: oneRule, showHidden: true, respectGitignore: false })).toBe(
      'sidebarFileTools.ops.dirBrowser.search.emptyHint.excluded',
    );
    expect(resolveEmptyHintKey({ rules: noRules, showHidden: true, respectGitignore: true })).toBe(
      'sidebarFileTools.ops.dirBrowser.search.emptyHint.ignored',
    );
    expect(
      resolveEmptyHintKey({ rules: oneRule, showHidden: false, respectGitignore: false }),
    ).toBe('sidebarFileTools.ops.dirBrowser.search.emptyHint.both');
    expect(resolveEmptyHintKey({ rules: noRules, showHidden: false, respectGitignore: true })).toBe(
      'sidebarFileTools.ops.dirBrowser.search.emptyHint.hiddenIgnored',
    );
    expect(resolveEmptyHintKey({ rules: oneRule, showHidden: true, respectGitignore: true })).toBe(
      'sidebarFileTools.ops.dirBrowser.search.emptyHint.excludedIgnored',
    );
    expect(resolveEmptyHintKey({ rules: oneRule, showHidden: false, respectGitignore: true })).toBe(
      'sidebarFileTools.ops.dirBrowser.search.emptyHint.all',
    );
  });
});

describe('file search Ctrl+F / Cmd+F shortcut pure logic', () => {
  it('isFileSearchShortcut 按平台严格匹配单修饰键 F 并忽略组合态与额外修饰键', () => {
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isMac: false,
      }),
    ).toBe(true);
    expect(
      isFileSearchShortcut({
        key: 'F',
        code: 'KeyF',
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        shiftKey: false,
        isMac: true,
      }),
    ).toBe(true);
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isMac: true,
      }),
    ).toBe(false);
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        shiftKey: false,
        isMac: false,
      }),
    ).toBe(false);
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: true,
        isMac: false,
      }),
    ).toBe(false);
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        metaKey: false,
        altKey: true,
        shiftKey: false,
        isMac: false,
      }),
    ).toBe(false);
    expect(
      isFileSearchShortcut({
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isComposing: true,
        isMac: false,
      }),
    ).toBe(false);
    expect(
      isFileSearchShortcut({
        key: 'g',
        code: 'KeyG',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isMac: false,
      }),
    ).toBe(false);
  });

  it('classifyFileSearchShortcutTarget 精准放行编辑器/终端/弹窗/对话区并在文件 Tab 内命中', () => {
    const baseFlags: FileSearchTargetFlags = {
      inDialog: false,
      inEditor: false,
      inTerminal: false,
      inInlineTreeInput: false,
      inTextInput: false,
      inFilePage: false,
      inFilePagePathBar: false,
      inFilePageSearchInput: false,
      inRightSidebarPanel: false,
      isDocumentRootFocus: false,
      lastPointerInFilePage: false,
    };

    expect(
      classifyFileSearchShortcutTarget({ ...baseFlags, inEditor: true, inFilePage: true }),
    ).toBe('ignore');
    expect(classifyFileSearchShortcutTarget({ ...baseFlags, inTerminal: true })).toBe('ignore');
    expect(
      classifyFileSearchShortcutTarget({ ...baseFlags, inDialog: true, inFilePage: true }),
    ).toBe('ignore');
    expect(
      classifyFileSearchShortcutTarget({ ...baseFlags, inInlineTreeInput: true, inFilePage: true }),
    ).toBe('ignore');
    expect(classifyFileSearchShortcutTarget({ ...baseFlags, inTextInput: true })).toBe('ignore');
    expect(
      classifyFileSearchShortcutTarget({
        ...baseFlags,
        inTextInput: true,
        inFilePage: true,
        inFilePagePathBar: true,
      }),
    ).toBe('blur-path-and-open');
    expect(
      classifyFileSearchShortcutTarget({
        ...baseFlags,
        inTextInput: true,
        inFilePage: true,
        inFilePageSearchInput: true,
      }),
    ).toBe('focus-existing-search');
    expect(classifyFileSearchShortcutTarget({ ...baseFlags, inFilePage: true })).toBe(
      'open-in-page',
    );
    expect(classifyFileSearchShortcutTarget({ ...baseFlags, inRightSidebarPanel: true })).toBe(
      'open-in-panel',
    );
    expect(
      classifyFileSearchShortcutTarget({
        ...baseFlags,
        isDocumentRootFocus: true,
        lastPointerInFilePage: true,
      }),
    ).toBe('open-in-last-page');
    expect(
      classifyFileSearchShortcutTarget({
        ...baseFlags,
        isDocumentRootFocus: true,
        lastPointerInFilePage: false,
      }),
    ).toBe('ignore');
  });
});
