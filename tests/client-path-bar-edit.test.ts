/**
 * 顶部路径栏编辑纯函数与提交状态机单元测试：
 * 覆盖聚焦/失焦值复位、标签文本读取优先级与提交防重入/异常恢复边界。
 */
import { describe, expect, it, vi } from 'vitest';

import {
  executePathBarSubmit,
  resolvePathBarBlurValue,
  resolvePathBarFocusValue,
  resolvePathBarLabelText,
} from '../src/client/sidebar-file-tools/path-bar-edit.tsx';

describe('path-bar-edit 纯函数输入输出与边界', () => {
  it('resolvePathBarFocusValue 在值一致或忙态时保持原值，偏离时重置为当前路径', () => {
    expect(resolvePathBarFocusValue('/d/work/repo', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarFocusValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
    expect(resolvePathBarFocusValue('', '', false)).toBe('');
  });

  it('resolvePathBarBlurValue 在非忙态下重置为当前路径，忙态下保持当前输入', () => {
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarBlurValue('/d/work/repo', '/d/work/repo', false)).toBe('/d/work/repo');
    expect(resolvePathBarBlurValue('/d/work/edited', '/d/work/repo', true)).toBe('/d/work/edited');
  });

  it('resolvePathBarLabelText 按 title、祖先 dir-root、textContent(trim) 优先级读取路径', () => {
    const makeLabel = (opts: {
      title?: string | null;
      dirRoot?: string | null;
      textContent?: string | null;
    }) =>
      ({
        getAttribute: (name: string) => (name === 'title' ? (opts.title ?? null) : null),
        closest: (selector: string) =>
          selector === '[data-dsh-sft-dir-root]' && opts.dirRoot !== undefined
            ? {
                getAttribute: (attr: string) =>
                  attr === 'data-dsh-sft-dir-root' ? opts.dirRoot : null,
              }
            : null,
        textContent: opts.textContent ?? null,
      }) as unknown as HTMLElement;

    expect(
      resolvePathBarLabelText(
        makeLabel({ title: '/a/b', dirRoot: '/dir/root', textContent: '/text' }),
      ),
    ).toBe('/a/b');
    expect(
      resolvePathBarLabelText(
        makeLabel({ title: null, dirRoot: '/dir/root', textContent: '/text' }),
      ),
    ).toBe('/dir/root');
    expect(resolvePathBarLabelText(makeLabel({ textContent: '  /fallback/path  ' }))).toBe(
      '/fallback/path',
    );
    expect(
      resolvePathBarLabelText(makeLabel({ title: null, dirRoot: null, textContent: null })),
    ).toBe('');
  });

  it('executePathBarSubmit 处理空输入、同路径、有效提交、失败结果、异常与忙态防重入', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true }));
    const setBusy = vi.fn();
    const setValue = vi.fn();
    const blur = vi.fn();

    // 空白与 trim 后同路径直接复位并失焦，不调用 onSubmit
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
      value: '  /d/work/repo  ',
      currentPath: '/d/work/repo',
      busy: false,
      onSubmit,
      setBusy,
      setValue,
      blur,
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(setBusy).not.toHaveBeenCalled();
    expect(setValue).toHaveBeenCalledTimes(2);
    expect(setValue).toHaveBeenLastCalledWith('/d/work/repo');
    expect(blur).toHaveBeenCalledTimes(2);

    // 有效路径提交前裁剪前后空白，完成后依次释放 busy、重置路径并失焦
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

    // 业务返回失败仍恢复 busy、重置值并失焦
    const failedResult = vi.fn(async () => ({ ok: false }));
    setValue.mockClear();
    blur.mockClear();
    setBusy.mockClear();
    await executePathBarSubmit({
      value: '/d/work/missing',
      currentPath: '/d/work/repo',
      busy: false,
      onSubmit: failedResult,
      setBusy,
      setValue,
      blur,
    });
    expect(failedResult).toHaveBeenCalledWith('/d/work/missing');
    expect(setBusy).toHaveBeenNthCalledWith(1, true);
    expect(setBusy).toHaveBeenNthCalledWith(2, false);
    expect(setValue).toHaveBeenCalledWith('/d/work/repo');
    expect(blur).toHaveBeenCalledTimes(1);

    // 抛出异常时同样确保 finally 复位 busy、重置路径并失焦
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

    // busy 为 true 时阻止重复提交与任何状态改写
    onSubmit.mockClear();
    setValue.mockClear();
    blur.mockClear();
    setBusy.mockClear();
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
    expect(setBusy).not.toHaveBeenCalled();
    expect(setValue).not.toHaveBeenCalled();
    expect(blur).not.toHaveBeenCalled();
  });
});
