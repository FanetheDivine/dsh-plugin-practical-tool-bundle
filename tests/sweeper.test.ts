// 清理会话宿主逻辑测试：官方 deleteSession 直接删除、活动检查、keepIds、后代去重、错误分类与 503 守卫。
import { describe, expect, it } from 'vitest';

import { createSweepHandler } from '../src/sweeper/index.ts';
import type { Context } from '../src/types.ts';

/** 可编程的 Workspace registry 假实现。 */
class FakeRegistry {
  readonly archived = new Set<string>();
  readonly known = new Set<string>();
  readonly children = new Map<string, readonly string[]>();
  readonly deleteCalls: string[] = [];
  readonly archiveCalls: string[] = [];
  readonly errors = new Map<string, Error>();

  async archiveSession(id: string): Promise<void> {
    this.archiveCalls.push(id);
  }

  async deleteSession(id: string): Promise<readonly string[]> {
    this.deleteCalls.push(id);
    const customError = this.errors.get(id);
    if (customError !== undefined) throw customError;
    if (!this.known.has(id) && !this.archived.has(id)) {
      const error = new Error(`cannot delete session '${id}': unknown`);
      error.name = 'WorkspaceUnknownSessionError';
      throw error;
    }
    const removed = [id, ...(this.children.get(id) ?? [])];
    for (const gone of removed) {
      this.known.delete(gone);
      this.archived.delete(gone);
    }
    return removed;
  }

  get archivedSessionIds(): Iterable<string> {
    return this.archived;
  }
}

/** 构造带 workspaceRegistry 与可选 waterfall 的宿主上下文。 */
function hostCtx(options: {
  registry?: unknown;
  activities?: Readonly<Record<string, readonly { readonly kind: string }[]>>;
}): Context {
  return {
    get(name: string) {
      if (name === 'workspaceRegistry') return options.registry;
      return undefined;
    },
    async waterfall(event: string, arg: { readonly sessionId?: string }) {
      if (event === 'workspace/session-activity' && arg.sessionId !== undefined) {
        return options.activities?.[arg.sessionId] ?? [];
      }
      return [];
    },
  } as unknown as Context;
}

/** 一次清理请求的回答。 */
interface SweepAnswer {
  status: number;
  body: Record<string, unknown>;
}

/** 发送一次清理请求。 */
async function sweep(
  handler: (request: Request) => Promise<Response>,
  body: unknown,
): Promise<SweepAnswer> {
  const response = await handler(
    new Request('http://localhost/api/dsh-practical-tools/sweep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** 构造带 name 与可选 code 的测试错误。 */
function namedError(name: string, message: string, code?: string): Error {
  const error = new Error(message) as Error & { code?: string };
  error.name = name;
  if (code !== undefined) error.code = code;
  return error;
}

describe('清理会话路由', () => {
  it('直接调用 deleteSession 删除未置顶与已归档会话，不先归档', async () => {
    const registry = new FakeRegistry();
    registry.known.add('session-1');
    registry.known.add('session-2');
    registry.archived.add('archived-1');
    const handler = createSweepHandler(hostCtx({ registry }));

    const { status, body } = await sweep(handler, { ids: ['session-1'] });

    expect(status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      deleted: 2,
      skipped: 0,
      deferred: 0,
      failed: 0,
    });
    expect(body.deletedIds).toEqual(['session-1', 'archived-1']);
    expect(registry.archiveCalls).toEqual([]);
    expect(registry.deleteCalls).toEqual(['session-1', 'archived-1']);
    expect(registry.known.has('session-2')).toBe(true);
    expect(registry.archived.size).toBe(0);
  });

  it('keepIds 中的会话（含已归档）跳过删除', async () => {
    const registry = new FakeRegistry();
    registry.known.add('session-1');
    registry.archived.add('archived-keep');
    const handler = createSweepHandler(hostCtx({ registry }));

    const { status, body } = await sweep(handler, {
      ids: ['session-1'],
      keepIds: ['session-1', 'archived-keep'],
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({ deleted: 0, skipped: 2, deferred: 0, failed: 0 });
    expect(body.skippedIds).toEqual(['session-1', 'archived-keep']);
    expect(registry.deleteCalls).toEqual([]);
    expect(registry.known.has('session-1')).toBe(true);
    expect(registry.archived.has('archived-keep')).toBe(true);
  });

  it('非法 id 计入 failed，非字符串按字符串记录', async () => {
    const registry = new FakeRegistry();
    const handler = createSweepHandler(hostCtx({ registry }));

    const { body } = await sweep(handler, {
      ids: ['../escape', 'bad id', '', 42],
    });

    expect(body).toMatchObject({ deleted: 0, skipped: 0, deferred: 0, failed: 4 });
    expect(body.failedIds).toEqual(['../escape', 'bad id', '', '42']);
    expect(registry.deleteCalls).toEqual([]);
  });

  it('registry 未就绪或缺少 deleteSession 时返回 503', async () => {
    const missing = await sweep(createSweepHandler(hostCtx({})), { ids: ['session-1'] });
    expect(missing.status).toBe(503);
    expect(missing.body.ok).toBe(false);

    const legacy = await sweep(
      createSweepHandler(
        hostCtx({ registry: { archiveSession: async () => {}, archivedSessionIds: [] } }),
      ),
      { ids: ['session-1'] },
    );
    expect(legacy.status).toBe(503);
    expect(legacy.body.ok).toBe(false);
  });

  it('workspace/session-activity 返回活动状态时跳过删除', async () => {
    const registry = new FakeRegistry();
    registry.known.add('busy-1');
    registry.known.add('idle-1');
    const handler = createSweepHandler(
      hostCtx({
        registry,
        activities: { 'busy-1': [{ kind: 'turn' }] },
      }),
    );

    const { status, body } = await sweep(handler, { ids: ['busy-1', 'idle-1'] });

    expect(status).toBe(200);
    expect(body).toMatchObject({ deleted: 1, skipped: 1, deferred: 0, failed: 0 });
    expect(body.skippedIds).toEqual(['busy-1']);
    expect(body.deletedIds).toEqual(['idle-1']);
    expect(registry.deleteCalls).toEqual(['idle-1']);
    const reasons = body.reasons as Record<string, string>;
    expect(reasons['busy-1']).toMatch(/^active: /);
  });

  it('批内已被父会话连带删除的后代不再重复调用 deleteSession', async () => {
    const registry = new FakeRegistry();
    registry.known.add('parent');
    registry.archived.add('child-sub');
    registry.children.set('parent', ['child-sub']);
    const handler = createSweepHandler(hostCtx({ registry }));

    const { body } = await sweep(handler, { ids: ['parent'] });

    expect(body).toMatchObject({ deleted: 1, skipped: 0, deferred: 0, failed: 0 });
    expect(body.deletedIds).toEqual(['parent']);
    expect(registry.deleteCalls).toEqual(['parent']);
  });

  it('按错误类型准确分类未知会话、孤立子代理、他进程锁占用与删除失败', async () => {
    const registry = new FakeRegistry();
    registry.known.add('sub-orphan');
    registry.known.add('locked-1');
    registry.known.add('broken-1');
    registry.errors.set('sub-orphan', namedError('WorkspaceSessionDeleteOriginError', 'subagent'));
    registry.errors.set(
      'locked-1',
      namedError('SessionAlreadyOwnedError', 'held by another process', 'session/already-owned'),
    );
    registry.errors.set('broken-1', namedError('WorkspaceSessionDeleteFailedError', 'io error'));
    const handler = createSweepHandler(hostCtx({ registry }));

    const { status, body } = await sweep(handler, {
      ids: ['ghost-1', 'sub-orphan', 'locked-1', 'broken-1'],
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({ deleted: 0, skipped: 1, deferred: 1, failed: 1 });
    expect(body.skippedIds).toEqual(['sub-orphan']);
    expect(body.deferredIds).toEqual(['locked-1']);
    expect(body.failedIds).toEqual(['broken-1']);
    const reasons = body.reasons as Record<string, string>;
    expect(reasons['sub-orphan']).toMatch(/^subagent: /);
    expect(reasons['locked-1']).toMatch(/^locked: /);
    expect(reasons['broken-1']).toMatch(/^failed: /);
  });

  it('空 ids 且无已归档会话时返回全零计数与空数组', async () => {
    const registry = new FakeRegistry();
    const handler = createSweepHandler(hostCtx({ registry }));

    const { status, body } = await sweep(handler, { ids: [] });

    expect(status).toBe(200);
    expect(body).toEqual({
      ok: true,
      deleted: 0,
      skipped: 0,
      deferred: 0,
      failed: 0,
      reasons: {},
      deletedIds: [],
      skippedIds: [],
      deferredIds: [],
      failedIds: [],
    });
  });
});
