// 「Worktree 配置」区块前端测试：词条、路径校验、默认 worktrees 渲染、未启用提示与无恢复默认按钮。
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { en, type PracticalToolKey, zh } from '../src/client/locales.ts';
import {
  DEFAULT_WORKTREE_DIRECTORY,
  parseDraftWorktreeDirectory,
  WorktreeConfigView,
  type WorktreeConfigViewProps,
  worktreeErrorKey,
} from '../src/client/worktree-config.tsx';

/** 用真实中文字典回答文案键。 */
const t = ((key: string) =>
  (zh as Record<string, string>)[key] ?? key) as WorktreeConfigViewProps['t'];

/** 构造默认展示属性。 */
function viewProps(overrides: Partial<WorktreeConfigViewProps> = {}): WorktreeConfigViewProps {
  return {
    t,
    state: 'ready',
    available: true,
    hostRowActive: true,
    writable: true,
    directoryDraft: DEFAULT_WORKTREE_DIRECTORY,
    busy: false,
    saved: false,
    error: null,
    onDirectoryChange: () => undefined,
    onSave: () => undefined,
    onRetry: () => undefined,
    ...overrides,
  };
}

describe('Worktree 配置字典与校验', () => {
  it('中英文键集一致且包含核心词条', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    const keys: PracticalToolKey[] = [
      'worktreeConfig.title',
      'worktreeConfig.hint',
      'worktreeConfig.directoryLabel',
      'worktreeConfig.directoryHint',
      'worktreeConfig.save',
      'worktreeConfig.saved',
      'worktreeConfig.hostInactiveTag',
      'worktreeConfig.error.invalid',
    ];
    for (const key of keys) {
      expect(zh[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });

  it('校验合法与非法目录草稿，并正确映射错误码', () => {
    expect(parseDraftWorktreeDirectory('worktrees')).toEqual({ directory: 'worktrees' });
    expect(parseDraftWorktreeDirectory('  .worktrees/pool  ')).toEqual({
      directory: '.worktrees/pool',
    });
    expect(parseDraftWorktreeDirectory('')).toBeNull();
    expect(parseDraftWorktreeDirectory('../bad')).toBeNull();
    expect(parseDraftWorktreeDirectory('a\\b')).toBeNull();
    expect(parseDraftWorktreeDirectory('D:wt')).toBeNull();

    expect(worktreeErrorKey('invalid-request')).toBe('worktreeConfig.error.invalid');
    expect(worktreeErrorKey('unavailable')).toBe('worktreeConfig.error.unavailable');
    expect(worktreeErrorKey('apply-failed')).toBe('worktreeConfig.error.apply');
    expect(worktreeErrorKey(undefined)).toBe('worktreeConfig.error.unknown');
  });
});

describe('WorktreeConfigView 渲染', () => {
  it('默认展示 worktrees、使用 DSH 原生组件且不含恢复默认按钮', () => {
    const html = renderToStaticMarkup(createElement(WorktreeConfigView, viewProps()));
    expect(html).toContain(zh['worktreeConfig.title']);
    expect(html).toContain('value="worktrees"');
    expect(html).toContain('data-dsh-primitive="input"');
    expect(html).toContain('data-dsh-primitive="button"');
    expect(html).not.toContain('恢复默认');
  });

  it('宿主未启用 worktree 行时展示状态标签与说明', () => {
    const html = renderToStaticMarkup(
      createElement(WorktreeConfigView, viewProps({ hostRowActive: false })),
    );
    expect(html).toContain(zh['worktreeConfig.hostInactiveTag']);
    expect(html).toContain(zh['worktreeConfig.hostInactiveHint']);
    expect(html).toContain('data-dsh-primitive="tag"');
  });

  it('非法路径或只读环境时禁用保存并显示提示', () => {
    const invalidHtml = renderToStaticMarkup(
      createElement(WorktreeConfigView, viewProps({ directoryDraft: '../escape' })),
    );
    expect(invalidHtml).toContain(zh['worktreeConfig.error.invalid']);
    expect(invalidHtml).toMatch(
      /<button\b(?=[^>]*\bdata-worktree-save="true")(?=[^>]*\bdisabled="")[^>]*>/,
    );

    const readonlyHtml = renderToStaticMarkup(
      createElement(WorktreeConfigView, viewProps({ writable: false })),
    );
    expect(readonlyHtml).toContain(zh['worktreeConfig.readOnly']);
    expect(readonlyHtml).toMatch(/<input\b(?=[^>]*\bname="directory")(?=[^>]*\bdisabled="")[^>]*>/);
  });
});
