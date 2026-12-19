/**
 * 清理会话前端纯逻辑测试：验证保护链计算、过滤计数、就绪拦截、已删去重与异常降级边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSweepApi } from '../src/client/sweeper.tsx';
import type { Context } from '../src/types.ts';

/** 单条会话摘要测试数据。 */
interface TestSessionRow {
  origin?: string;
  parentId?: string;
  retainedBy?: Partial<Record<string, number>>;
}

/** 构造可配置的客户端清理测试上下文。 */
function makeSweepCtx(
  options: {
    phase?: string;
    state?: string;
    pinnedSessionIds?: string[];
    archivedSessionIds?: string[];
    items?: Array<{ sessionIds: string[] }>;
    rows?: Record<string, TestSessionRow | undefined>;
    ids?: string[];
    sessions?: 'missing' | 'present';
    workspaceUnsubscribe?: () => void;
    sessionUnsubscribe?: () => void;
  } = {},
): Context {
  const snapshot = {
    ...(options.phase !== undefined ? { phase: options.phase } : {}),
    ...(options.state !== undefined ? { state: options.state } : {}),
    ...(options.phase === undefined && options.state === undefined ? { phase: 'ready' } : {}),
    pinnedSessionIds: options.pinnedSessionIds ?? ['pinned'],
    archivedSessionIds: options.archivedSessionIds ?? ['old'],
    items: options.items ?? [{ sessionIds: ['s1', 's2'] }],
  };
  const rows: Record<string, TestSessionRow | undefined> = options.rows ?? {
    s1: { retainedBy: { mainView: 1 } },
    s2: {},
    pinned: {},
    old: {},
    sub: { origin: 'subagent' },
  };
  const sessions = {
    list: {
      getSnapshot: () => ({ ids: options.ids ?? Object.keys(rows), byId: rows }),
      subscribe: () => options.sessionUnsubscribe ?? (() => undefined),
    },
  };
  return {
    get: (name: string) =>
      name === 'sessions' && options.sessions !== 'missing' ? sessions : undefined,
    workspaces: {
      list: {
        getSnapshot: () => snapshot,
        subscribe: () => options.workspaceUnsubscribe ?? (() => undefined),
      },
    },
  } as unknown as Context;
}

/** 桩定清理路由的成功 JSON 响应。 */
function stubSweepFetch(
  body: Record<string, unknown> = {},
  status = 200,
): ReturnType<typeof vi.fn> {
  const mock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          ok: true,
          archived: 0,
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

/** 提取指定次调用的清理请求体。 */
function requestBody(
  mock: ReturnType<typeof vi.fn>,
  callIndex = 0,
): { ids: string[]; keepIds: string[] } {
  const init = mock.mock.calls[callIndex]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body)) as { ids: string[]; keepIds: string[] };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createSweepApi 保护链与过滤计算', () => {
  it('提交未置顶且未归档的普通会话，扣除主对话区打开会话并剔除已删 id', async () => {
    const fetchMock = stubSweepFetch({ archived: 1, deleted: 1, deletedIds: ['s2'] });
    const api = createSweepApi(makeSweepCtx());

    expect(api.overview()).toEqual({ unpinned: 1, archived: 1, ready: true });

    const result = await api.sweep();

    expect(result).toEqual({ archived: 1, deleted: 1, skipped: 0, deferred: 0, failed: 0 });
    expect(requestBody(fetchMock)).toEqual({ ids: ['s2'], keepIds: ['s1'] });
    expect(api.overview()).toEqual({ unpinned: 0, archived: 1, ready: true });

    await api.sweep();
    expect(requestBody(fetchMock, 1)).toEqual({ ids: [], keepIds: ['s1'] });
  });

  it('仅正计数的三种持有来源触发保护，零计数与非保护来源不阻止清理', async () => {
    const fetchMock = stubSweepFetch();
    const api = createSweepApi(
      makeSweepCtx({
        rows: {
          sMain: { retainedBy: { mainView: 1 } },
          sChat: { origin: 'subagent', retainedBy: { sidebarChat: 2 } },
          sView: { retainedBy: { sidebarView: 1 } },
          sZero: { retainedBy: { mainView: 0, sidebarChat: 0, sidebarView: 0 } },
          sOther: { retainedBy: { background: 3 } },
          pinned: {},
          old: {},
        },
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 2, archived: 1, ready: true });

    await api.sweep();
    const body = requestBody(fetchMock);
    expect(body.keepIds.sort()).toEqual(['sChat', 'sMain', 'sView']);
    expect(body.ids).toEqual(['sZero', 'sOther']);
  });

  it('打开的子代理沿父子链保护全部祖先，并在未置顶计数中扣除受保护祖先', async () => {
    const fetchMock = stubSweepFetch();
    const api = createSweepApi(
      makeSweepCtx({
        rows: {
          sFree: {},
          root: {},
          parent: { origin: 'subagent', parentId: 'root' },
          child: { origin: 'subagent', parentId: 'parent', retainedBy: { mainView: 1 } },
          dangling: {
            origin: 'subagent',
            parentId: 'missing-parent',
            retainedBy: { sidebarChat: 1 },
          },
          pinned: {},
          old: {},
        },
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 1, archived: 1, ready: true });

    await api.sweep();
    const body = requestBody(fetchMock);
    expect(body.keepIds.sort()).toEqual(['child', 'dangling', 'missing-parent', 'parent', 'root']);
    expect(body.ids).toEqual(['sFree']);
  });

  it('自引用与多节点环引用不会死循环', async () => {
    const fetchMock = stubSweepFetch();
    const api = createSweepApi(
      makeSweepCtx({
        rows: {
          selfLoop: { parentId: 'selfLoop', retainedBy: { mainView: 1 } },
          cycleA: { parentId: 'cycleB', retainedBy: { sidebarView: 1 } },
          cycleB: { parentId: 'cycleA' },
          normal: {},
          pinned: {},
          old: {},
        },
      }),
    );

    await api.sweep();
    const body = requestBody(fetchMock);
    expect(body.keepIds.sort()).toEqual(['cycleA', 'cycleB', 'selfLoop']);
    expect(body.ids).toEqual(['normal']);
  });
});

describe('createSweepApi 空列表、归档计数与服务回退边界', () => {
  it('空列表快照返回零计数并发送空清理集合', async () => {
    const fetchMock = stubSweepFetch();
    const api = createSweepApi(
      makeSweepCtx({
        pinnedSessionIds: [],
        archivedSessionIds: [],
        items: [],
        rows: {},
        ids: [],
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 0, archived: 0, ready: true });

    await api.sweep();
    expect(requestBody(fetchMock)).toEqual({ ids: [], keepIds: [] });
  });

  it('忽略 ids 中在 byId 缺失的条目，且已归档计数忽略列表中已消失和已删除的条目', async () => {
    const fetchMock = stubSweepFetch({ deletedIds: ['archAlive'] });
    const api = createSweepApi(
      makeSweepCtx({
        pinnedSessionIds: [],
        archivedSessionIds: ['archAlive', 'archGhost'],
        ids: ['alive', 'ghost', 'archAlive'],
        rows: {
          alive: {},
          archAlive: {},
        },
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 1, archived: 1, ready: true });

    await api.sweep();
    expect(requestBody(fetchMock)).toEqual({ ids: ['alive'], keepIds: [] });
    expect(api.overview()).toEqual({ unpinned: 1, archived: 0, ready: true });
  });

  it('sessions 服务缺失时回退到 Workspace 成员并去重，同时统计全部未删除归档条目', async () => {
    const fetchMock = stubSweepFetch({ deletedIds: ['s1', 'old1'] });
    const api = createSweepApi(
      makeSweepCtx({
        sessions: 'missing',
        pinnedSessionIds: ['pinned'],
        archivedSessionIds: ['old1', 'old2'],
        items: [{ sessionIds: ['s1', 's2', 'pinned'] }, { sessionIds: ['s2', 's3', 'old1'] }],
      }),
    );

    expect(api.overview()).toEqual({ unpinned: 3, archived: 2, ready: true });

    await api.sweep();
    expect(requestBody(fetchMock)).toEqual({ ids: ['s1', 's2', 's3'], keepIds: [] });
    expect(api.overview()).toEqual({ unpinned: 2, archived: 1, ready: true });
  });
});

describe('createSweepApi 就绪判断、错误处理与订阅释放', () => {
  it('兼容旧版 state=ready，未就绪时拒绝清理且不发请求', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const notReadyApi = createSweepApi(makeSweepCtx({ phase: 'loading' }));
    expect(notReadyApi.overview().ready).toBe(false);
    expect(await notReadyApi.sweep()).toEqual({ blocked: true });
    expect(fetchMock).not.toHaveBeenCalled();

    const legacyFetch = stubSweepFetch();
    const legacyReadyApi = createSweepApi(makeSweepCtx({ state: 'ready' }));
    expect(legacyReadyApi.overview().ready).toBe(true);
    await legacyReadyApi.sweep();
    expect(legacyFetch).toHaveBeenCalledTimes(1);
  });

  it('响应非 2xx、ok 为 false 或非 JSON 时返回 failed: -1 且不标记已删', async () => {
    stubSweepFetch({ ok: true, deletedIds: ['s2'] }, 500);
    const api = createSweepApi(makeSweepCtx());
    expect(await api.sweep()).toEqual({ failed: -1 });
    expect(api.overview().unpinned).toBe(1);

    stubSweepFetch({ ok: false, deletedIds: ['s2'] }, 200);
    expect(await api.sweep()).toEqual({ failed: -1 });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('bad gateway', { status: 502 })),
    );
    expect(await api.sweep()).toEqual({ failed: -1 });
  });

  it('成功响应缺少统计字段时按 0 回落', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    const api = createSweepApi(makeSweepCtx());
    expect(await api.sweep()).toEqual({
      archived: 0,
      deleted: 0,
      skipped: 0,
      deferred: 0,
      failed: 0,
    });
  });

  it('subscribe 合并释放 workspace 与 sessions 订阅，缺失 sessions 时正常退订', () => {
    const disposeWorkspace = vi.fn();
    const disposeSessions = vi.fn();
    const api = createSweepApi(
      makeSweepCtx({
        workspaceUnsubscribe: disposeWorkspace,
        sessionUnsubscribe: disposeSessions,
      }),
    );

    const dispose = api.subscribe(() => undefined);
    dispose();
    expect(disposeWorkspace).toHaveBeenCalledTimes(1);
    expect(disposeSessions).toHaveBeenCalledTimes(1);

    const disposeWorkspaceOnly = vi.fn();
    const fallbackApi = createSweepApi(
      makeSweepCtx({
        sessions: 'missing',
        workspaceUnsubscribe: disposeWorkspaceOnly,
      }),
    );
    fallbackApi.subscribe(() => undefined)();
    expect(disposeWorkspaceOnly).toHaveBeenCalledTimes(1);
  });
});
