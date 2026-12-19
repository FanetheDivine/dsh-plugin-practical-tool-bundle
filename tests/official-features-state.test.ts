// 官方功能状态、loader 查找与 createFeatureService 纯 DI 服务测试：覆盖 FIBER_LOADING/ACTIVE、条件行恢复与错误边界。
import { describe, expect, it, vi } from 'vitest';

import { featureOf, isFeatureId } from '../src/official-features/catalog.ts';
import {
  createFeatureService,
  type HmrLike,
  type PluginManagerLike,
} from '../src/official-features/index.ts';
import {
  FIBER_ACTIVE,
  FIBER_LOADING,
  findEntry,
  isEntryRunning,
  type LoaderEntryLike,
  type LoaderLike,
  readLoader,
} from '../src/official-features/loader.ts';
import { inspectFeature, readFeaturesSnapshot } from '../src/official-features/state.ts';
import type { Context } from '../src/types.ts';

/** 构造只读 loader。 */
function loaderOf(entries: readonly LoaderEntryLike[]): LoaderLike {
  return { entries: () => entries };
}

/** 正在运行的宿主行（默认 ACTIVE）。 */
function activeRow(id: string, state: number = FIBER_ACTIVE): LoaderEntryLike {
  return { id, disabled: false, fiber: { state } };
}

/** 已停用的宿主行。 */
function offRow(id: string, fiber?: { state: number }): LoaderEntryLike {
  return { id, disabled: true, fiber };
}

describe('catalog 查找与校验', () => {
  it('区分已知与未知功能标识及非字符串输入', () => {
    expect(isFeatureId('schedule')).toBe(true);
    expect(isFeatureId('workspaceDependencies')).toBe(true);
    expect(isFeatureId('unknown-feature')).toBe(false);
    expect(isFeatureId('')).toBe(false);
    expect(isFeatureId(null)).toBe(false);
    expect(isFeatureId(42)).toBe(false);

    expect(featureOf('schedule')?.hostRows).toEqual(['schedule', 'ui-schedule']);
    expect(featureOf('workspaceDependencies')?.conditional).toBe(true);
    expect(featureOf('non-existent')).toBeUndefined();
  });
});

describe('loader 查找与运行判定', () => {
  it('findEntry 精确 id 优先于组前缀后缀匹配，且拒绝无冒号后缀误匹配', () => {
    const prefixed = offRow('include:ui-plan');
    const exact = activeRow('ui-plan');
    const loader = loaderOf([prefixed, exact]);

    // 即使组前缀条目排在前面，仍命中精确 id
    expect(findEntry(loader, 'ui-plan')).toBe(exact);

    // 无精确 id 时命中带冒号的组路径末段
    const nested = activeRow('group:sub:mcp-resources');
    expect(findEntry(loaderOf([nested]), 'mcp-resources')).toBe(nested);

    // 不带冒号分隔的相似后缀不应误匹配
    expect(findEntry(loaderOf([activeRow('my-ui-plan')]), 'ui-plan')).toBeUndefined();
    expect(findEntry(loaderOf([]), 'ui-plan')).toBeUndefined();
  });

  it('isEntryRunning 认定未停用且处于 FIBER_LOADING(1) 或 FIBER_ACTIVE(2) 为运行中', () => {
    expect(isEntryRunning(activeRow('a', FIBER_LOADING))).toBe(true);
    expect(isEntryRunning(activeRow('b', FIBER_ACTIVE))).toBe(true);

    // disabled 为 true 时，即便 fiber 仍是 ACTIVE/LOADING 也不算运行中
    expect(isEntryRunning(offRow('c', { state: FIBER_ACTIVE }))).toBe(false);
    expect(isEntryRunning(offRow('d', { state: FIBER_LOADING }))).toBe(false);

    // PENDING(0)、UNLOADING(3)、DISPOSED(4) 或缺少 fiber 均不算运行中
    expect(isEntryRunning({ id: 'e', disabled: false, fiber: { state: 0 } })).toBe(false);
    expect(isEntryRunning({ id: 'f', disabled: false, fiber: { state: 3 } })).toBe(false);
    expect(isEntryRunning({ id: 'g', disabled: false, fiber: { state: 4 } })).toBe(false);
    expect(isEntryRunning({ id: 'h', disabled: false })).toBe(false);
  });

  it('readLoader 缺失或形态不合法时返回 undefined', () => {
    const valid = loaderOf([]);
    const fakeCtx = (value: unknown) => ({ get: () => value }) as unknown as Context;

    expect(readLoader(fakeCtx(valid))).toBe(valid);
    expect(readLoader(fakeCtx(undefined))).toBeUndefined();
    expect(readLoader(fakeCtx({ entries: 'not-a-function' }))).toBeUndefined();
  });
});

describe('readFeaturesSnapshot 与 inspectFeature', () => {
  it('任一受管行处于 ACTIVE 或 LOADING 即为开，停用行汇入 disabledRows', () => {
    const loader = loaderOf([
      offRow('include:schedule'),
      activeRow('include:ui-schedule', FIBER_LOADING),
      offRow('include:ui-plan'),
      activeRow('include:deliverable-file-references', FIBER_ACTIVE),
      offRow('include:harness-dev-context'),
      activeRow('include:mcp-resources', FIBER_LOADING),
      offRow('include:workspace-dependencies'),
    ]);
    const snap = readFeaturesSnapshot(loader, new Set(['ui-plan', 'harness-dev-context']));
    const byId = new Map(snap.features.map((f) => [f.id, f]));

    expect(byId.get('schedule')).toEqual({
      id: 'schedule',
      on: true,
      unavailable: false,
      rows: [
        { id: 'schedule', status: 'disabled', profileDisabled: false },
        { id: 'ui-schedule', status: 'active', profileDisabled: false },
      ],
    });
    expect(byId.get('plan')).toEqual({
      id: 'plan',
      on: false,
      unavailable: false,
      rows: [{ id: 'ui-plan', status: 'disabled', profileDisabled: true }],
    });
    expect(byId.get('mcpResources')?.on).toBe(true);
    // workspace-dependencies 为条件行且未在 profile 显式禁用 -> conditional-off，不可切换且不入 disabledRows
    expect(byId.get('workspaceDependencies')).toEqual({
      id: 'workspaceDependencies',
      on: false,
      unavailable: true,
      rows: [{ id: 'workspace-dependencies', status: 'conditional-off', profileDisabled: false }],
    });
    expect(snap.disabledRows).toEqual(['schedule', 'ui-plan', 'harness-dev-context']);
  });

  it('条件行被 profile 显式禁用时记为 disabled 并可恢复，处于 LOADING/ACTIVE 时记为 active', () => {
    const disabledSnap = readFeaturesSnapshot(
      loaderOf([offRow('include:workspace-dependencies')]),
      new Set(['workspace-dependencies']),
    );
    expect(disabledSnap.features.find((f) => f.id === 'workspaceDependencies')).toEqual({
      id: 'workspaceDependencies',
      on: false,
      unavailable: false,
      rows: [{ id: 'workspace-dependencies', status: 'disabled', profileDisabled: true }],
    });
    expect(disabledSnap.disabledRows).toEqual(['workspace-dependencies']);

    const loadingSnap = readFeaturesSnapshot(
      loaderOf([activeRow('include:workspace-dependencies', FIBER_LOADING)]),
    );
    expect(loadingSnap.features.find((f) => f.id === 'workspaceDependencies')).toEqual({
      id: 'workspaceDependencies',
      on: true,
      unavailable: false,
      rows: [{ id: 'workspace-dependencies', status: 'active', profileDisabled: false }],
    });
  });

  it('精确 id 优先于组前缀参与状态推导，多行功能中一行缺失一行禁用时仍可切换', () => {
    const loader = loaderOf([
      offRow('include:ui-plan'),
      activeRow('ui-plan', FIBER_ACTIVE),
      offRow('include:schedule'),
      // ui-schedule 缺失
    ]);
    const snap = readFeaturesSnapshot(loader);
    const byId = new Map(snap.features.map((f) => [f.id, f]));

    expect(byId.get('plan')?.on).toBe(true);
    expect(byId.get('schedule')).toEqual({
      id: 'schedule',
      on: false,
      unavailable: false,
      rows: [
        { id: 'schedule', status: 'disabled', profileDisabled: false },
        { id: 'ui-schedule', status: 'missing', profileDisabled: false },
      ],
    });
    expect(snap.disabledRows).toEqual(['schedule']);
  });

  it('空 loader 与非运行 fiber 边界：缺失行记为 missing 且全功能 unavailable', () => {
    const emptySnap = readFeaturesSnapshot(loaderOf([]), new Set(['ui-plan']));
    expect(emptySnap.disabledRows).toEqual([]);
    for (const feature of emptySnap.features) {
      expect(feature.on).toBe(false);
      expect(feature.unavailable).toBe(true);
      for (const row of feature.rows) {
        expect(row.status).toBe('missing');
      }
    }
    expect(emptySnap.features.find((f) => f.id === 'plan')?.rows[0]?.profileDisabled).toBe(true);

    const planSpec = featureOf('plan');
    if (planSpec === undefined) throw new Error('missing plan spec');
    const pendingState = inspectFeature(
      loaderOf([{ id: 'include:ui-plan', disabled: false, fiber: { state: 0 } }]),
      planSpec,
      new Set(),
    );
    expect(pendingState).toEqual({
      id: 'plan',
      on: false,
      unavailable: false,
      rows: [{ id: 'ui-plan', status: 'disabled', profileDisabled: false }],
    });
  });
});

describe('createFeatureService 纯 DI 服务逻辑', () => {
  it('校验非法参数、缺失 loader/pluginManager 与 conditional-off 拒绝切换', async () => {
    const setPluginEnabled = vi.fn<PluginManagerLike['setPluginEnabled']>(async () => ({}));
    const service = createFeatureService({
      loader: () => loaderOf([offRow('include:workspace-dependencies')]),
      pluginManager: () => ({ setPluginEnabled }),
      readDisabledIds: () => new Set(),
    });

    expect(service.writable()).toBe(true);
    expect(service.busy()).toBe(false);
    expect(await service.toggle('unknown', true)).toEqual({ ok: false, error: 'invalid-request' });
    expect(await service.toggle('plan', 'yes')).toEqual({ ok: false, error: 'invalid-request' });
    // conditional-off（非 profile 显式禁用）时返回 unavailable，不触碰 pluginManager
    expect(await service.toggle('workspaceDependencies', true)).toEqual({
      ok: false,
      error: 'unavailable',
      message: 'feature not active in this environment',
    });
    expect(setPluginEnabled).not.toHaveBeenCalled();

    const noManager = createFeatureService({
      loader: () => loaderOf([activeRow('ui-plan')]),
      pluginManager: () => undefined,
    });
    expect(noManager.writable()).toBe(false);
    expect(await noManager.toggle('plan', false)).toEqual({
      ok: false,
      error: 'unavailable',
      message: 'pluginManager unavailable',
    });

    const noLoader = createFeatureService({
      loader: () => undefined,
      pluginManager: () => ({ setPluginEnabled }),
    });
    expect(noLoader.snapshot()).toBeNull();
    expect(await noLoader.toggle('plan', false)).toEqual({
      ok: false,
      error: 'unavailable',
      message: 'pluginManager unavailable',
    });
  });

  it('多行功能依次调用 setPluginEnabled，正确汇总 restartRequired 与 apply-failed', async () => {
    const calls: Array<{ entryId: string; enabled: boolean }> = [];
    const manager: PluginManagerLike = {
      async setPluginEnabled(entryId, enabled) {
        calls.push({ entryId, enabled });
        if (entryId === 'include:ui-schedule') {
          return { application: 'restart-required', restartReason: 'core' };
        }
        return { application: 'applied' };
      },
    };
    const service = createFeatureService({
      loader: () => loaderOf([activeRow('include:schedule'), activeRow('include:ui-schedule')]),
      pluginManager: () => manager,
      readDisabledIds: () => new Set(),
    });

    expect(await service.toggle('schedule', false)).toEqual({ ok: true, restartRequired: true });
    expect(calls).toEqual([
      { entryId: 'include:schedule', enabled: false },
      { entryId: 'include:ui-schedule', enabled: false },
    ]);

    // 任一行返回 failed 时立刻中止并返回 diagnostic/code
    const failing = createFeatureService({
      loader: () => loaderOf([activeRow('include:schedule'), activeRow('include:ui-schedule')]),
      pluginManager: () => ({
        async setPluginEnabled(entryId) {
          if (entryId === 'include:schedule') {
            return { application: 'failed', error: { code: 'E_PATCH', diagnostic: 'disk full' } };
          }
          return { application: 'applied' };
        },
      }),
      readDisabledIds: () => new Set(),
    });
    expect(await failing.toggle('schedule', false)).toEqual({
      ok: false,
      error: 'apply-failed',
      message: 'disk full',
    });

    // 抛异常时转为 apply-failed 并保留错误消息
    const throwing = createFeatureService({
      loader: () => loaderOf([activeRow('ui-plan')]),
      pluginManager: () => ({
        async setPluginEnabled() {
          throw new Error('boom');
        },
      }),
      readDisabledIds: () => new Set(),
    });
    expect(await throwing.toggle('plan', false)).toEqual({
      ok: false,
      error: 'apply-failed',
      message: 'boom',
    });
  });

  it('恢复条件行仅清除 profile 覆写并触发 hmr.reconcileProfile，绝不调用 setPluginEnabled(true)', async () => {
    const setPluginEnabled = vi.fn<PluginManagerLike['setPluginEnabled']>(async () => ({}));
    const clearOverride = vi.fn(async () => true);
    const reconcileProfile = vi.fn(async () => undefined);
    const runExclusive = vi.fn<HmrLike['runExclusive']>(async (op) => op());

    const withHmr = createFeatureService({
      loader: () => loaderOf([offRow('include:workspace-dependencies')]),
      pluginManager: () => ({ setPluginEnabled }),
      profileContext: () => ({ patchPath: '/isolated/cordis.patch.yml' }),
      hmr: () => ({ runExclusive, reconcileProfile }),
      readDisabledIds: () => new Set(['workspace-dependencies']),
      clearOverride,
    });

    expect(await withHmr.toggle('workspaceDependencies', true)).toEqual({
      ok: true,
      restartRequired: false,
    });
    expect(setPluginEnabled).not.toHaveBeenCalled();
    expect(runExclusive).toHaveBeenCalledTimes(1);
    expect(clearOverride).toHaveBeenCalledWith(
      '/isolated/cordis.patch.yml',
      'workspace-dependencies',
    );
    expect(reconcileProfile).toHaveBeenCalledTimes(1);

    // 无 hmr 且有覆写被清除时汇报 restartRequired: true
    const withoutHmr = createFeatureService({
      loader: () => loaderOf([offRow('include:workspace-dependencies')]),
      pluginManager: () => ({ setPluginEnabled }),
      profileContext: () => ({ patchPath: '/isolated/cordis.patch.yml' }),
      readDisabledIds: () => new Set(['workspace-dependencies']),
      clearOverride: async () => true,
    });
    expect(await withoutHmr.toggle('workspaceDependencies', true)).toEqual({
      ok: true,
      restartRequired: true,
    });
  });

  it('busy() 在串行切换进行期间为 true，完成后恢复为 false', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = createFeatureService({
      loader: () => loaderOf([activeRow('ui-plan')]),
      pluginManager: () => ({
        async setPluginEnabled() {
          await gate;
          return { application: 'applied' };
        },
      }),
      readDisabledIds: () => new Set(),
    });

    expect(service.busy()).toBe(false);
    const pending = service.toggle('plan', false);
    expect(service.busy()).toBe(true);
    release();
    expect(await pending).toEqual({ ok: true, restartRequired: false });
    expect(service.busy()).toBe(false);
  });
});
