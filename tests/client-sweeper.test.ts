// 清理会话前端纯 API 逻辑测试：概览计数、保留祖先链保护、自引用环保护与未就绪阻断。
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { zh } from '../src/client/locales.ts';
import { createSweepApi, describeSweepResult } from '../src/client/sweeper.tsx';
import type { Context } from '../src/types.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('清理 API', () => {
  /** 一行会话摘要；未给出的字段按普通空闲会话处理。 */
  type Row = Record<string, unknown>;

  /** 建立一个 Workspace 与 Session 快照都就绪的客户端 ctx。 */
  function readyCtx(
    options: {
      phase?: string;
      rows?: Record<string, Row>;
      ids?: string[];
      sessions?: 'missing' | 'present';
    } = {},
  ): Context {
    const snapshot = {
      phase: options.phase ?? 'ready',
      pinnedSessionIds: ['pinned'],
      archivedSessionIds: ['old'],
      items: [{ sessionIds: ['s1', 's2'] }],
    };
    const rows: Record<string, Row> = options.rows ?? {
      s1: { retainedBy: { mainView: 1 } },
      s2: {},
      pinned: {},
      old: {},
      sub: { origin: 'subagent' },
    };
    const sessions = {
      list: {
        getSnapshot: () => ({ ids: options.ids ?? Object.keys(rows), byId: rows }),
        subscribe: () => () => undefined,
      },
    };
    return {
      get: (name: string) =>
        name === 'sessions' && options.sessions !== 'missing' ? sessions : undefined,
      workspaces: {
        list: {
          getSnapshot: () => snapshot,
          subscribe: () => () => undefined,
        },
      },
    } as unknown as Context;
  }

  /** 记录一次清理请求的回答。 */
  function sweepResponse(
    body: Record<string, unknown> = {},
    status = 200,
  ): ReturnType<typeof vi.fn> {
    const mock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: status >= 200 && status < 300,
            deleted: 0,
            skipped: 0,
            deferred: 0,
            failed: 0,
            ...body,
          }),
          { status },
        ),
    );
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  /** 读出最近一次清理请求的请求体。 */
  function lastBody(mock: ReturnType<typeof vi.fn>): { ids: string[]; keepIds: string[] } {
    const init = mock.mock.calls[0]?.[1] as RequestInit | undefined;
    return JSON.parse(String(init?.body)) as { ids: string[]; keepIds: string[] };
  }

  it('提交未置顶的普通会话，并保留主对话区打开的会话', async () => {
    const fetchMock = sweepResponse({ deleted: 1, deletedIds: ['s2'] });
    const api = createSweepApi(readyCtx());

    const result = await api.sweep();

    expect(result).toEqual({ deleted: 1, skipped: 0, deferred: 0, failed: 0 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('api/dsh-practical-tools/sweep');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    expect(lastBody(fetchMock)).toEqual({ ids: ['s2'], keepIds: ['s1'] });
    expect(api.overview()).toEqual({ unpinned: 0, archived: 1, ready: true });
  });

  it('子代理聊天与右侧会话视图显示的会话同样受保护', async () => {
    const fetchMock = sweepResponse();
    const api = createSweepApi(
      readyCtx({
        rows: {
          s1: {},
          s2: {},
          pinned: {},
          old: {},
          sub: { origin: 'subagent', retainedBy: { sidebarChat: 1 } },
          side: { retainedBy: { sidebarView: 1 } },
        },
      }),
    );

    await api.sweep();

    expect(lastBody(fetchMock).keepIds.sort()).toEqual(['side', 'sub']);
    expect(lastBody(fetchMock).ids).toEqual(['s1', 's2']);
  });

  it('打开的子代理保护整条祖先链', async () => {
    const fetchMock = sweepResponse();
    const api = createSweepApi(
      readyCtx({
        rows: {
          s1: {},
          s2: {},
          pinned: {},
          old: {},
          child: { origin: 'subagent', parentId: 'parent', retainedBy: { mainView: 1 } },
          parent: { origin: 'subagent', parentId: 'root' },
          root: {},
        },
      }),
    );

    await api.sweep();

    expect(lastBody(fetchMock).keepIds.sort()).toEqual(['child', 'parent', 'root']);
    expect(lastBody(fetchMock).ids).toEqual(['s1', 's2']);
  });

  it('父级自引用不会死循环', async () => {
    const fetchMock = sweepResponse();
    const api = createSweepApi(
      readyCtx({
        rows: {
          s1: { parentId: 's1', retainedBy: { mainView: 1 } },
          s2: {},
          pinned: {},
          old: {},
        },
      }),
    );

    await api.sweep();

    expect(lastBody(fetchMock).keepIds).toEqual(['s1']);
  });

  it('会话服务缺失时按无打开会话继续清理', async () => {
    const fetchMock = sweepResponse();
    const api = createSweepApi(readyCtx({ sessions: 'missing' }));

    const result = await api.sweep();

    expect(result.failed).toBe(0);
    expect(lastBody(fetchMock)).toEqual({ ids: ['s1', 's2'], keepIds: [] });
  });

  it('面板未置顶计数扣除受保护的会话', async () => {
    sweepResponse();
    const api = createSweepApi(
      readyCtx({
        rows: {
          s1: { retainedBy: { mainView: 1 } },
          s2: {},
          s3: {},
          child: { origin: 'subagent', parentId: 's2', retainedBy: { mainView: 1 } },
          pinned: {},
          old: {},
        },
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 1, archived: 1, ready: true });
  });

  it('Workspace 快照未就绪时拒绝清理且不发请求', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const api = createSweepApi(readyCtx({ phase: 'loading' }));

    expect(await api.sweep()).toEqual({ blocked: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('HTTP 返回非成功状态时返回 failed: -1 且不清除本地会话', async () => {
    sweepResponse({ message: 'server busy' }, 500);
    const api = createSweepApi(readyCtx());

    expect(await api.sweep()).toEqual({ failed: -1 });
    expect(api.overview()).toEqual({ unpinned: 1, archived: 1, ready: true });
  });

  it('describeSweepResult 格式化直接删除、跳过、占用延后与失败摘要', () => {
    const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
      let text = zh[key];
      if (params !== undefined) {
        for (const [k, v] of Object.entries(params)) text = text.replace(`{${k}}`, String(v));
      }
      return text;
    }) as Parameters<typeof describeSweepResult>[0];

    expect(describeSweepResult(t, null)).toBeNull();
    expect(describeSweepResult(t, { blocked: true })).toBe(zh['result.notReady']);
    expect(describeSweepResult(t, { failed: -1 })).toBe(zh['result.error']);
    expect(describeSweepResult(t, { deleted: 0, skipped: 0, deferred: 0, failed: 0 })).toBe(
      zh['result.empty'],
    );
    expect(describeSweepResult(t, { deleted: 2, skipped: 1, deferred: 1, failed: 0 })).toBe(
      '已删除 2 个 · 跳过 1 个打开中的会话 · 1 个正被占用，重启后可删',
    );
  });
});
