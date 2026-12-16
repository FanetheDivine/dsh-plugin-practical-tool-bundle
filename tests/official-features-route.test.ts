// 官方功能路由与服务测试：通过 pluginManager 写入 profile、条件行保护、停用不回滚与错误处理。
import { describe, expect, it, vi } from 'vitest';

import { FEATURE_IDS } from '../src/official-features/catalog.ts';
import {
  apply,
  type CapturedRoute,
  createFeatureService,
  type PluginManagerLike,
  registerOfficialFeatureRoutes,
} from '../src/official-features/index.ts';
import {
  COMPACTION_CONFIG_PATH,
  OFFICIAL_FEATURES_PATH,
  WORKTREE_CONFIG_PATH,
} from '../src/rows.ts';
import { makeCtx, makeLoader } from './helpers.ts';

/** 造一套假 connection。 */
function makeConnection() {
  const routes: CapturedRoute[] = [];
  let unregistered = 0;
  return {
    routes,
    unregistered: () => unregistered,
    connection: {
      fetch: {
        register(route: CapturedRoute) {
          routes.push(route);
          return () => {
            unregistered += 1;
          };
        },
      },
    },
  };
}

/** 造一套接线完整的测试装置。 */
function harness(
  options: {
    loaderMissing?: boolean;
    managerMissing?: boolean;
    profileDisabled?: string[];
    workspaceActive?: boolean;
    setPluginResult?: Awaited<ReturnType<PluginManagerLike['setPluginEnabled']>>;
    withHmr?: boolean;
  } = {},
) {
  const loader = makeLoader([
    { id: 'include:schedule', disabled: false, fiber: { state: 2 } },
    { id: 'include:ui-schedule', disabled: false, fiber: { state: 2 } },
    { id: 'include:ui-plan', disabled: false, fiber: { state: 2 } },
    { id: 'include:deliverable-file-references', disabled: false, fiber: { state: 2 } },
    { id: 'include:harness-dev-context', disabled: false, fiber: { state: 2 } },
    { id: 'include:mcp-resources', disabled: false, fiber: { state: 2 } },
    {
      id: 'include:workspace-dependencies',
      disabled: options.workspaceActive !== true,
      fiber: options.workspaceActive === true ? { state: 2 } : undefined,
    },
  ]);

  const profileDisabled = new Set(options.profileDisabled ?? []);
  const managerCalls: Array<{ entryId: string; enabled: boolean }> = [];
  const manager: PluginManagerLike = {
    async setPluginEnabled(entryId, enabled) {
      managerCalls.push({ entryId, enabled });
      if (options.setPluginResult !== undefined) return options.setPluginResult;
      const rowId = entryId.includes(':') ? entryId.slice(entryId.lastIndexOf(':') + 1) : entryId;
      await loader.update(entryId, { disabled: !enabled });
      if (enabled) profileDisabled.delete(rowId);
      else profileDisabled.add(rowId);
      return { application: 'applied' };
    },
  };

  const clearedRows: string[] = [];
  let reconciled = 0;
  const hmr =
    options.withHmr === false
      ? undefined
      : {
          runExclusive: <T>(op: () => Promise<T>) => op(),
          reconcileProfile: async () => {
            reconciled += 1;
          },
        };

  const { connection, routes } = makeConnection();
  const service = createFeatureService({
    loader: () => (options.loaderMissing ? undefined : loader),
    pluginManager: () => (options.managerMissing ? undefined : manager),
    profileContext: () => ({ patchPath: '/virtual/cordis.patch.yml' }),
    hmr: () => hmr,
    readDisabledIds: () => new Set(profileDisabled),
    clearOverride: async (_path, rowId) => {
      clearedRows.push(rowId);
      const existed = profileDisabled.delete(rowId);
      if (existed && options.workspaceActive === true) {
        await loader.update(`include:${rowId}`, { disabled: false });
      }
      return existed;
    },
  });

  registerOfficialFeatureRoutes(connection, service);
  const route = routes[0];
  if (route === undefined) throw new Error('route not registered');

  const get = () => route.fetch(new Request(`http://127.0.0.1${OFFICIAL_FEATURES_PATH}`));
  const post = (payload: unknown) =>
    route.fetch(
      new Request(`http://127.0.0.1${OFFICIAL_FEATURES_PATH}`, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'content-type': 'application/json' },
      }),
    );

  return { loader, routes, get, post, managerCalls, clearedRows, reconciled: () => reconciled };
}

describe('official-features 路由与 profile 写入', () => {
  it('GET 按声明顺序返回 6 项功能、行明细、disabledRows 与 writable', async () => {
    const h = harness();
    const res = await h.get();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      writable: boolean;
      disabledRows: string[];
      features: Array<{ id: string; on: boolean; unavailable: boolean }>;
    };
    expect(body.ok).toBe(true);
    expect(body.writable).toBe(true);
    expect(body.features.map((f) => f.id)).toEqual([...FEATURE_IDS]);
    expect(body.features.find((f) => f.id === 'workspaceDependencies')?.unavailable).toBe(true);
    expect(body.disabledRows).toEqual([]);
  });

  it('POST 关闭 schedule 调用 pluginManager.setPluginEnabled 禁用两行并汇总到 disabledRows', async () => {
    const h = harness();
    const res = await h.post({ id: 'schedule', enabled: false });
    expect(res.status).toBe(200);
    expect(h.managerCalls).toEqual([
      { entryId: 'include:schedule', enabled: false },
      { entryId: 'include:ui-schedule', enabled: false },
    ]);
    const body = (await res.json()) as {
      ok: boolean;
      disabledRows: string[];
      features: Array<{ id: string; on: boolean }>;
    };
    expect(body.ok).toBe(true);
    expect(body.features.find((f) => f.id === 'schedule')?.on).toBe(false);
    expect(body.disabledRows).toEqual(['schedule', 'ui-schedule']);
  });

  it('POST 恢复条件停用行 workspaceDependencies 只清除 profile 覆写而不调用 setPluginEnabled(true)', async () => {
    const h = harness({ workspaceActive: true, profileDisabled: ['workspace-dependencies'] });
    // 先把 loader 里置为禁用，模拟已手动关闭
    await h.loader.update('include:workspace-dependencies', { disabled: true });
    const res = await h.post({ id: 'workspaceDependencies', enabled: true });
    expect(res.status).toBe(200);
    expect(h.managerCalls).toEqual([]);
    expect(h.clearedRows).toEqual(['workspace-dependencies']);
    expect(h.reconciled()).toBe(1);
  });

  it('非 Desktop 下 workspaceDependencies 为 conditional-off 时拒绝切换并返回 409 unavailable', async () => {
    const h = harness({ workspaceActive: false });
    const res = await h.post({ id: 'workspaceDependencies', enabled: true });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, error: 'unavailable' });
    expect(h.managerCalls).toEqual([]);
  });

  it('无 pluginManager 时 GET 标记 writable: false，POST 返回 409 unavailable', async () => {
    const h = harness({ managerMissing: true });
    const getBody = (await (await h.get()).json()) as { writable: boolean };
    expect(getBody.writable).toBe(false);
    const postRes = await h.post({ id: 'plan', enabled: false });
    expect(postRes.status).toBe(409);
    expect(await postRes.json()).toMatchObject({ ok: false, error: 'unavailable' });
  });

  it('非 HMR profile 返回 restartRequired: true', async () => {
    const h = harness({
      setPluginResult: { application: 'restart-required', restartReason: 'no-hmr' },
    });
    const res = await h.post({ id: 'mcpResources', enabled: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, restartRequired: true });
  });

  it('pluginManager 报告 failed 时返回 500 apply-failed', async () => {
    const h = harness({
      setPluginResult: {
        application: 'failed',
        error: { code: 'operation-error', diagnostic: 'locked' },
      },
    });
    const res = await h.post({ id: 'harnessDevContext', enabled: false });
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, error: 'apply-failed', message: 'locked' });
  });

  it('非法请求体与未知功能 id 返回 400 invalid-request', async () => {
    const h = harness();
    expect((await h.post({ id: 'goal', enabled: false })).status).toBe(400);
    expect((await h.post({ id: 'schedule', enabled: 'no' })).status).toBe(400);
  });

  it('停用 official-features 行只注销三条配置路由，不回滚 profile 禁用配置', () => {
    const ctx = makeCtx();
    const { connection, routes, unregistered } = makeConnection();
    const setPluginEnabled = vi.fn();
    Object.assign(ctx as unknown as Record<string, unknown>, {
      inject(_deps: string[], cb: (inner: unknown) => void) {
        cb({
          ...ctx,
          connection,
          get(key: string) {
            if (key === 'pluginManager') return { setPluginEnabled };
            return undefined;
          },
        });
      },
    });
    apply(ctx);
    expect(routes.map((route) => route.path)).toEqual([
      OFFICIAL_FEATURES_PATH,
      COMPACTION_CONFIG_PATH,
      WORKTREE_CONFIG_PATH,
    ]);
    ctx._dispose();
    expect(unregistered()).toBe(3);
    expect(setPluginEnabled).not.toHaveBeenCalled();
  });
});
