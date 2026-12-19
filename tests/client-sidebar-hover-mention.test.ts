// 「右侧文件栏增强」悬停 @ 纯逻辑测试：提及拼写、引号转义、引用载荷、会话解析与输入框写入分支。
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
    const { host } = makeHost({ mounted: 'session-fallback' });
    expect(resolveSidebarSessionId(row, host)).toBe('session-a');

    const detached = { closest: () => null } as unknown as Element;
    expect(resolveSidebarSessionId(detached, host)).toBe('session-fallback');
  });

  it('解析有效输入框并拒绝缺失或接口不完整的绑定', () => {
    const { input } = makeInput();
    expect(resolveSessionInput(makeHost({ input }).host, 's1')).toBe(input);
    expect(resolveSessionInput(makeHost({ binding: undefined, input }).host, 's1')).toBeUndefined();
    expect(resolveSessionInput(makeHost({ input: null }).host, 's1')).toBeUndefined();
  });

  it('按会话输入框能力报告可插入状态', () => {
    const ready = makeInput({ canInsert: true });
    expect(
      canInsertMention(makeHost({ input: ready.input }).host, 's1', '/repo/a.ts', 'file'),
    ).toBe(true);
    const locked = makeInput({ canInsert: false });
    expect(
      canInsertMention(makeHost({ input: locked.input }).host, 's1', '/repo/a.ts', 'file'),
    ).toBe(false);
    expect(
      canInsertMention(makeHost({ input: ready.input }).host, 's1', '/repo/a"b.ts', 'file'),
    ).toBe(false);
  });

  it('写入成功时插入单个引用并聚焦输入框', () => {
    const { input, calls } = makeInput({ canInsert: true, inserted: true });
    const result = insertMention(makeHost({ input }).host, 's1', '/repo/src/index.ts', 'file');
    expect(result).toEqual({ ok: true, input });
    expect(calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@/repo/src/index.ts',
          label: 'index.ts',
          appearance: 'file',
          clipboardText: '@/repo/src/index.ts',
        },
      ],
    ]);
    expect(calls.focus).toBe(1);
  });

  it('不可用、拒绝与抛错分支返回对应原因且不聚焦', () => {
    const locked = makeInput({ canInsert: false });
    expect(insertMention(makeHost({ input: locked.input }).host, 's1', '/repo/a', 'file')).toEqual({
      ok: false,
      reason: 'unavailable',
      input: locked.input,
    });
    expect(locked.calls.focus).toBe(0);

    const rejected = makeInput({ canInsert: true, inserted: false });
    expect(
      insertMention(makeHost({ input: rejected.input }).host, 's1', '/repo/a', 'file'),
    ).toEqual({
      ok: false,
      reason: 'rejected',
      input: rejected.input,
    });
    expect(rejected.calls.focus).toBe(0);

    const broken = makeInput({ throws: true });
    expect(insertMention(makeHost({ input: broken.input }).host, 's1', '/repo/a', 'file')).toEqual({
      ok: false,
      reason: 'error',
      input: broken.input,
    });

    expect(insertMention(makeHost({ input: locked.input }).host, 's1', '', 'file')).toEqual({
      ok: false,
      reason: 'invalid-path',
    });
  });

  it('失败提示优先使用输入框通知并回退到宿主菜单通知', () => {
    const { input, calls } = makeInput();
    const notify = vi.fn();
    const { host } = makeHost({ input, notify });
    notifyMentionFailure(host, input, 'failed');
    expect(calls.notices).toEqual([['error', 'failed']]);
    expect(notify).not.toHaveBeenCalled();

    notifyMentionFailure(host, undefined, 'fallback');
    expect(notify).toHaveBeenCalledWith('fallback', false);
  });
});
