/**
 * 目录浏览顶栏扩展纯逻辑单元测试：
 * 覆盖外部应用打开目录解析与偏好存储边界。
 */
import { describe, expect, it } from 'vitest';
import { type PracticalToolKey, zh } from '../src/client/locales.ts';
import {
  OPEN_IN_APP_CHOICE_STORAGE_KEY,
  readOpenInAppChoice,
  resolveOpenInAppCatalog,
  writeOpenInAppChoice,
} from '../src/client/sidebar-file-tools/dir-open-in-app.tsx';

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
