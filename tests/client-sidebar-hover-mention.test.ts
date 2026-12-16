// 「右侧文件栏增强」悬停 @ 单元测试：覆盖提及拼写、宿主引用写入与不可用分支。
import { describe, expect, it, vi } from 'vitest';

import {
  baseNameOf,
  buildMentionReference,
  canInsertMention,
  formatPathMention,
  type HostServicesLike,
  insertMention,
  type MentionReference,
  notifyMentionFailure,
  parseEntryKind,
  resolveSessionInput,
  resolveSidebarSessionId,
  type SessionInputLike,
} from '../src/client/sidebar-file-tools/hover-mention.ts';

/** 构造最小宿主输入框桩。 */
function makeInput(options: { canInsert?: boolean; inserted?: boolean; throws?: boolean } = {}) {
  const calls: { references: MentionReference[][]; focus: number; notices: [string, string][] } = {
    references: [],
    focus: 0,
    notices: [],
  };
  const input: SessionInputLike = {
    canInsertReferences: () => {
      if (options.throws === true) throw new Error('locked');
      return options.canInsert ?? true;
    },
    addReferences: (references) => {
      if (options.throws === true) throw new Error('failed');
      calls.references.push([...references]);
      return options.inserted ?? true;
    },
    focus: () => {
      calls.focus += 1;
    },
    notify: (level, text) => {
      calls.notices.push([level, text]);
    },
  };
  return { input, calls };
}

/** 构造只提供所需服务的宿主桩。 */
function makeHost(
  overrides: {
    input?: SessionInputLike | null;
    binding?: { ctx: unknown } | undefined;
    mounted?: string;
    notify?: (text: string, success?: boolean) => void;
  } = {},
) {
  const binding = 'binding' in overrides ? overrides.binding : { ctx: { scope: 'session' } };
  const input = 'input' in overrides ? overrides.input : undefined;
  const services: Record<string, unknown> = {
    sessions: {
      binding: () => binding,
    },
    conversation: {
      input: {
        for: () => input,
      },
    },
    sidebarRight: {
      mounted: { getSnapshot: () => overrides.mounted },
    },
    contextMenus: {
      notify: overrides.notify,
    },
  };
  const host: HostServicesLike = {
    get: (name) => services[name],
  };
  return { host, services };
}

describe('hover-mention 提及拼写与引用载荷', () => {
  it('取路径末段兼容正反斜杠与结尾分隔符', () => {
    expect(baseNameOf('/repo/src/app.ts')).toBe('app.ts');
    expect(baseNameOf('C:\\repo\\docs\\')).toBe('docs');
    expect(baseNameOf('C:\\repo/src/nested/')).toBe('nested');
  });

  it('生成文件与文件夹提及并按空白闭合引号', () => {
    expect(formatPathMention('/repo/src/app.ts', 'file')).toBe('@/repo/src/app.ts');
    expect(formatPathMention('/repo/docs', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('/repo/docs/', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('/repo/my docs/a b.md', 'file')).toBe('@"/repo/my docs/a b.md"');
    expect(formatPathMention('/repo/my docs', 'directory')).toBe('@"/repo/my docs/"');
  });

  it('拒绝空路径、引号与控制字符', () => {
    expect(formatPathMention('', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a"b.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\nb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\u007fb.ts', 'file')).toBeUndefined();
  });

  it('构造与宿主原生引用一致的文件与文件夹芯片载荷', () => {
    expect(buildMentionReference('/repo/src/app.ts', 'file')).toEqual({
      source: 'reference',
      ref: '@/repo/src/app.ts',
      label: 'app.ts',
      appearance: 'file',
      clipboardText: '@/repo/src/app.ts',
    });
    expect(buildMentionReference('/repo/docs', 'directory')).toEqual({
      source: 'reference',
      ref: '@/repo/docs/',
      label: 'docs/',
      appearance: 'folder',
      clipboardText: '@/repo/docs/',
    });
    expect(buildMentionReference('/repo/a"b', 'file')).toBeUndefined();
  });

  it('只接受文件与文件夹条目类型', () => {
    expect(parseEntryKind('file')).toBe('file');
    expect(parseEntryKind('directory')).toBe('directory');
    expect(parseEntryKind('other')).toBeUndefined();
    expect(parseEntryKind(null)).toBeUndefined();
  });
});

describe('hover-mention 宿主会话与引用写入', () => {
  it('从行祖先读取所属会话，缺失时回退当前挂载会话', () => {
    const holder = { getAttribute: () => 'session-a' };
    const row = {
      closest: (selector: string) => (selector === '[data-sidebar-right-session]' ? holder : null),
    } as unknown as Element;
    const { host } = makeHost({ mounted: 'session-b' });
    expect(resolveSidebarSessionId(row, host)).toBe('session-a');

    const orphan = { closest: () => null } as unknown as Element;
    expect(resolveSidebarSessionId(orphan, host)).toBe('session-b');
  });

  it('服务缺失或绑定失效时无法解析输入框', () => {
    const { host } = makeHost({ input: null, binding: undefined });
    expect(resolveSessionInput(host, 'session-a')).toBeUndefined();
    expect(canInsertMention(host, 'session-a', '/repo/app.ts', 'file')).toBe(false);
  });

  it('按宿主原生引用载荷写入文件与文件夹并聚焦输入框', () => {
    const { input, calls } = makeInput();
    const { host } = makeHost({ input });
    const result = insertMention(host, 'session-a', '/repo/src/app.ts', 'file');
    expect(result.ok).toBe(true);
    expect(calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@/repo/src/app.ts',
          label: 'app.ts',
          appearance: 'file',
          clipboardText: '@/repo/src/app.ts',
        },
      ],
    ]);
    expect(calls.focus).toBe(1);

    insertMention(host, 'session-a', '/repo/docs', 'directory');
    expect(calls.references[1]).toEqual([
      {
        source: 'reference',
        ref: '@/repo/docs/',
        label: 'docs/',
        appearance: 'folder',
        clipboardText: '@/repo/docs/',
      },
    ]);
  });

  it('输入框不可写或宿主拒绝时不修改草稿', () => {
    const locked = makeInput({ canInsert: false });
    const lockedHost = makeHost({ input: locked.input }).host;
    const lockedResult = insertMention(lockedHost, 'session-a', '/repo/app.ts', 'file');
    expect(lockedResult).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(locked.calls.references).toEqual([]);
    expect(locked.calls.focus).toBe(0);

    const rejected = makeInput({ inserted: false });
    const rejectedHost = makeHost({ input: rejected.input }).host;
    const rejectedResult = insertMention(rejectedHost, 'session-a', '/repo/app.ts', 'file');
    expect(rejectedResult.ok).toBe(false);
    if (!rejectedResult.ok) expect(rejectedResult.reason).toBe('rejected');
    expect(rejected.calls.focus).toBe(0);
  });

  it('非法路径与前缀校验失败不调用宿主写入', () => {
    const { input, calls } = makeInput();
    const { host } = makeHost({ input });
    const invalid = insertMention(host, 'session-a', '/repo/a"b', 'file');
    expect(invalid).toMatchObject({ ok: false, reason: 'invalid-path' });
    expect(calls.references).toEqual([]);

    const missing = makeHost({ input, binding: undefined }).host;
    const unavailable = insertMention(missing, 'session-a', '/repo/app.ts', 'file');
    expect(unavailable).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('宿主抛错时返回失败并保留输入框提示通道', () => {
    const { input } = makeInput({ throws: true });
    const host = makeHost({ input }).host;
    const result = insertMention(host, 'session-a', '/repo/app.ts', 'file');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('error');
      expect(result.input).toBe(input);
    }
  });

  it('失败提示优先走输入框，缺失时回退宿主菜单通知', () => {
    const { input, calls } = makeInput();
    const host = makeHost({ input }).host;
    notifyMentionFailure(host, input, '失败提示');
    expect(calls.notices).toEqual([['error', '失败提示']]);

    const menuNotices: [string, boolean | undefined][] = [];
    const fallbackHost = makeHost({
      notify: (text, success) => menuNotices.push([text, success]),
    }).host;
    const notify = vi.fn();
    const noInput: SessionInputLike = {
      canInsertReferences: () => false,
      addReferences: () => false,
      focus: notify,
    };
    notifyMentionFailure(fallbackHost, noInput, '回退提示');
    expect(menuNotices).toEqual([['回退提示', false]]);
  });
});
