// 「右侧文件栏增强」前端单元测试：覆盖隐藏项默认开启、手动关闭记忆、隐藏文件夹透明度标记与卸载。
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  HIDDEN_DIR_ATTR,
  HIDDEN_DIR_STYLE_CSS,
  HIDDEN_DIR_STYLE_ID,
  HOST_SEARCH_PREFERENCES_KEY,
  installHiddenFilesEnhancement,
  isHiddenFolderPath,
  MANUAL_HIDDEN_OFF_KEY,
  readManualHiddenOff,
  recordManualHiddenToggle,
  type StorageLike,
  seedWorkspaceShowHidden,
  syncHiddenDirMarks,
  workspaceKey,
} from '../src/client/sidebar-file-tools/hidden-files.ts';

/** 构造内存 Storage 实现，模拟 localStorage。 */
function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map),
  };
}

/** 构造最小 DOM 元素桩，支持属性读写与简单查询。 */
function makeFakeElement(tag: string, attrs: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(attrs));
  let removed = false;
  return {
    tagName: tag.toUpperCase(),
    id: attrs.id ?? '',
    textContent: '',
    getAttribute: (name: string) => map.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      map.set(name, value);
    },
    hasAttribute: (name: string) => map.has(name),
    removeAttribute: (name: string) => {
      map.delete(name);
    },
    remove: () => {
      removed = true;
    },
    isRemoved: () => removed,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sidebar-file-tools 隐藏项与隐藏文件夹透明度', () => {
  it('规范化工作区根路径键与宿主保持一致', () => {
    expect(workspaceKey('/repo/app/')).toBe('/repo/app');
    expect(workspaceKey('/')).toBe('/');
    expect(workspaceKey('D:\\repo\\app\\')).toBe('D:\\repo\\app');
    expect(workspaceKey('C:\\')).toBe('C:\\');
  });

  it('仅识别末段以 . 开头的隐藏文件夹，不误伤嵌套常规子目录', () => {
    expect(isHiddenFolderPath('/repo/.git')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude/')).toBe(true);
    expect(isHiddenFolderPath('D:\\repo/.claude/skills')).toBe(false);
    expect(isHiddenFolderPath('D:\\repo/src')).toBe(false);
    expect(isHiddenFolderPath('/repo/.')).toBe(false);
    expect(isHiddenFolderPath('/repo/..')).toBe(false);
  });

  it('为未手动关闭的工作区预置 showHidden 并保留已有规则，尊重单工作区手动关闭', () => {
    const storage = makeMemoryStorage({
      [HOST_SEARCH_PREFERENCES_KEY]: JSON.stringify({
        '/repo/a': { respectGitignore: false },
      }),
    });

    expect(seedWorkspaceShowHidden(storage, ['/repo/a/', '/repo/b'])).toBe(2);
    const prefsAfterSeed = JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}');
    expect(prefsAfterSeed['/repo/a']).toEqual({ respectGitignore: false, showHidden: true });
    expect(prefsAfterSeed['/repo/b']).toEqual({ showHidden: true });

    // 用户手动关闭 /repo/a 的隐藏项后，再次 seed 不再覆盖
    recordManualHiddenToggle(storage, '/repo/a', false);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(true);
    storage.setItem(
      HOST_SEARCH_PREFERENCES_KEY,
      JSON.stringify({ '/repo/a': { respectGitignore: false } }),
    );
    expect(seedWorkspaceShowHidden(storage, ['/repo/a'])).toBe(0);
    expect(JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}')['/repo/a']).toEqual({
      respectGitignore: false,
    });

    // 用户重新手动开启 /repo/a 后，移出手动关闭名单
    recordManualHiddenToggle(storage, '/repo/a', true);
    expect(readManualHiddenOff(storage).has('/repo/a')).toBe(false);
    expect(JSON.parse(storage.getItem(MANUAL_HIDDEN_OFF_KEY) ?? '[]')).toEqual([]);
  });

  it('精确标记隐藏文件夹节点且样式仅作用于目录行自身与悬停恢复', () => {
    const hiddenDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.specify',
    });
    const nestedNormalDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.specify/memory',
    });
    const root = {
      querySelectorAll: () => [hiddenDir, nestedNormalDir],
    } as unknown as ParentNode;

    syncHiddenDirMarks(root);
    expect(hiddenDir.getAttribute(HIDDEN_DIR_ATTR)).toBe('true');
    expect(nestedNormalDir.hasAttribute(HIDDEN_DIR_ATTR)).toBe(false);

    expect(HIDDEN_DIR_STYLE_CSS).toContain('opacity: 0.55;');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('> div:hover');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('aria-current="true"');
    expect(HIDDEN_DIR_STYLE_CSS).toContain('opacity: 1;');
  });

  it('安装时注入样式与预置存储，卸载时彻底移除样式与属性标记', () => {
    const storage = makeMemoryStorage();
    const hiddenDir = makeFakeElement('li', {
      'data-files-entry': 'directory',
      'data-files-path': '/repo/.claude',
    });
    let injectedStyle: ReturnType<typeof makeFakeElement> | null = null;
    const listeners = new Map<string, (...args: unknown[]) => void>();

    vi.stubGlobal('document', {
      head: {
        appendChild: (node: ReturnType<typeof makeFakeElement>) => {
          injectedStyle = node;
        },
      },
      body: null,
      getElementById: (id: string) =>
        id === HIDDEN_DIR_STYLE_ID && injectedStyle && !injectedStyle.isRemoved()
          ? injectedStyle
          : null,
      createElement: (tag: string) => makeFakeElement(tag),
      querySelectorAll: (selector: string) => {
        if (selector.includes('data-files-entry="directory"')) return [hiddenDir];
        if (selector === `[${HIDDEN_DIR_ATTR}]`) {
          return hiddenDir.hasAttribute(HIDDEN_DIR_ATTR) ? [hiddenDir] : [];
        }
        return [];
      },
      addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
    });

    const dispose = installHiddenFilesEnhancement({
      storage,
      getKnownCwds: () => ['/repo'],
    });

    expect(injectedStyle).not.toBeNull();
    expect(hiddenDir.getAttribute(HIDDEN_DIR_ATTR)).toBe('true');
    expect(JSON.parse(storage.getItem(HOST_SEARCH_PREFERENCES_KEY) ?? '{}')['/repo']).toEqual({
      showHidden: true,
    });
    expect(listeners.has('click')).toBe(true);

    dispose();
    expect(injectedStyle!.isRemoved()).toBe(true);
    expect(hiddenDir.hasAttribute(HIDDEN_DIR_ATTR)).toBe(false);
    expect(listeners.has('click')).toBe(false);
  });
});
