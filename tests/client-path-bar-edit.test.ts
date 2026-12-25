// 顶部路径栏纯状态逻辑与 Tab 匹配测试：焦点/失焦值重置、提交状态迁移与来源 Tab 查找。
import { describe, expect, it, vi } from 'vitest';

import {
  executePathBarSubmit,
  findOriginTab,
  normalizePathBarDisplayPath,
  resolvePathBarBlurValue,
  resolvePathBarFocusValue,
} from '../src/client/sidebar-file-tools/path-bar-edit.tsx';
import { DIR_BROWSER_KIND } from '../src/client/sidebar-file-tools/sft-styles.ts';

describe('路径栏状态重置与提交纯逻辑', () => {
  it('resolvePathBarFocusValue 在值一致或忙态时保留原值，偏离时重置为当前路径', () => {
    expect(resolvePathBarFocusValue('/d/work/repo', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
  });

  it('resolvePathBarBlurValue 在非忙态下将值重置为当前路径', () => {
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
  });

  it('executePathBarSubmit 在空输入、同路径、成功、异常与忙态下的状态迁移', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true }));
    const setBusy = vi.fn();
    const setValue = vi.fn();
    const blur = vi.fn();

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

  it('findOriginTab 按预览文本 Tab 与目录浏览/文件树 Tab 精确匹配', () => {
    const tabs = [
      { id: 't-files', kind: 'files', contentId: '' },
      { id: 't-dir', kind: DIR_BROWSER_KIND, contentId: '', params: { dir: '/opt/docs' } },
      { id: 't-text', kind: 'text', contentId: 'dsh-resource://file/session/s1/src/app.ts' },
    ];
    const sidebarRight = { tabsIn: () => tabs };

    expect(findOriginTab(sidebarRight, 's1', 'preview', '/repo/src/app.ts', '/repo')?.id).toBe(
      't-text',
    );
    expect(
      findOriginTab(sidebarRight, 's1', 'preview', '/repo/missing.ts', '/repo'),
    ).toBeUndefined();
    expect(findOriginTab(sidebarRight, 's1', 'files', '/opt/docs', '/repo')?.id).toBe('t-dir');
    expect(findOriginTab(sidebarRight, 's1', 'files', '/repo', '/repo')?.id).toBe('t-files');
    expect(findOriginTab(undefined, 's1', 'files', '/repo', '/repo')).toBeUndefined();
  });

  it('normalizePathBarDisplayPath 统一规范 Windows 盘符与 UNC 路径为反斜杠并保留 POSIX 与相对路径', () => {
    expect(normalizePathBarDisplayPath('C:/work/repo/.specify/constitution.md')).toBe(
      'C:\\work\\repo\\.specify\\constitution.md',
    );
    expect(normalizePathBarDisplayPath('C:\\work\\repo/.specify\\constitution.md')).toBe(
      'C:\\work\\repo\\.specify\\constitution.md',
    );
    expect(normalizePathBarDisplayPath('D:/')).toBe('D:\\');
    expect(normalizePathBarDisplayPath('//server/share/sub/file.md')).toBe(
      '\\\\server\\share\\sub\\file.md',
    );
    expect(normalizePathBarDisplayPath('\\\\server\\share/sub/file.md')).toBe(
      '\\\\server\\share\\sub\\file.md',
    );

    // POSIX 绝对路径、相对路径与空字符串保持原样
    expect(normalizePathBarDisplayPath('/opt/docs/guide.md')).toBe('/opt/docs/guide.md');
    expect(normalizePathBarDisplayPath('src/app.ts')).toBe('src/app.ts');
    expect(normalizePathBarDisplayPath('')).toBe('');
    expect(normalizePathBarDisplayPath('   ')).toBe('   ');
  });
});
