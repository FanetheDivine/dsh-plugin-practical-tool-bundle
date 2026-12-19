/**
 * 官方插件配置前端纯逻辑测试：验证 panelState、errorKey、toggleAndSettle 状态收敛与错误边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  defaultFeaturesApi,
  errorKey,
  type FeatureRow,
  type FeaturesApi,
  FeaturesError,
  panelState,
  toggleAndSettle,
} from '../src/client/official-config-panel.tsx';

/** 示例功能列表。 */
const SAMPLE_ROWS: FeatureRow[] = [
  {
    id: 'schedule',
    on: true,
    rows: [
      { id: 'schedule', status: 'active' },
      { id: 'ui-schedule', status: 'active' },
    ],
  },
  { id: 'plan', on: false, rows: [{ id: 'ui-plan', status: 'disabled' }] },
  {
    id: 'workspaceDependencies',
    on: false,
    unavailable: true,
    rows: [{ id: 'workspace-dependencies', status: 'conditional-off' }],
  },
];

/** 构造可控的官方功能接口桩。 */
function makeApi(
  options: {
    rows?: FeatureRow[] | null;
    disabledRows?: string[];
    toggleError?: unknown;
    readError?: unknown;
    settleOnRead?: number;
    neverSettles?: boolean;
    restartRequired?: boolean;
  } = {},
) {
  let rows: FeatureRow[] | null = options.rows === undefined ? SAMPLE_ROWS : options.rows;
  let disabledRows = options.disabledRows;
  let readCount = 0;
  let toggleCount = 0;
  let pendingChange: { id: string; enabled: boolean } | null = null;

  const applyChange = (id: string, enabled: boolean): void => {
    if (rows === null) return;
    rows = rows.map((row) => (row.id === id ? { ...row, on: enabled } : row));
    if (disabledRows !== undefined) {
      disabledRows = enabled
        ? disabledRows.filter((item) => item !== id)
        : disabledRows.includes(id)
          ? disabledRows
          : [...disabledRows, id];
    }
  };

  const api: FeaturesApi = {
    read: async () => {
      readCount += 1;
      if (options.readError !== undefined) throw options.readError;
      if (
        pendingChange !== null &&
        options.settleOnRead !== undefined &&
        readCount >= options.settleOnRead
      ) {
        applyChange(pendingChange.id, pendingChange.enabled);
      }
      return {
        ok: true,
        features: rows,
        ...(disabledRows !== undefined ? { disabledRows } : {}),
        writable: true,
        busy: false,
      };
    },
    toggle: async (id, enabled) => {
      toggleCount += 1;
      if (options.toggleError !== undefined) throw options.toggleError;
      pendingChange = { id, enabled };
      if (options.neverSettles !== true && options.settleOnRead === undefined) {
        applyChange(id, enabled);
      }
      return {
        ok: true,
        features: rows,
        ...(disabledRows !== undefined ? { disabledRows } : {}),
        writable: true,
        busy: false,
        restartRequired: options.restartRequired === true,
      };
    },
  };

  return {
    api,
    readCount: () => readCount,
    toggleCount: () => toggleCount,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('panelState 与 errorKey', () => {
  it('按已知功能列表与最近读取结果决定面板状态', () => {
    expect(panelState(null, false)).toBe('loading');
    expect(panelState(null, true)).toBe('failed');
    expect(panelState([], false)).toBe('ready');
    expect(panelState([], true)).toBe('ready');
    expect(panelState(SAMPLE_ROWS, false)).toBe('ready');
    expect(panelState(SAMPLE_ROWS, true)).toBe('ready');
  });

  it('errorKey 映射已知错误码，其余与空值回落通用错误键', () => {
    expect(errorKey('unavailable')).toBe('officialFeatures.error.unavailable');
    expect(errorKey('apply-failed')).toBe('officialFeatures.error.apply');
    expect(errorKey('busy')).toBe('officialFeatures.error.unknown');
    expect(errorKey('')).toBe('officialFeatures.error.unknown');
    expect(errorKey(undefined)).toBe('officialFeatures.error.unknown');
  });

  it('FeaturesError 保留错误名称、消息与可选错误码', () => {
    const err = new FeaturesError('read only', 'unavailable');
    expect(err.name).toBe('FeaturesError');
    expect(err.message).toBe('read only');
    expect(err.code).toBe('unavailable');
    expect(new FeaturesError('network').code).toBeUndefined();
  });
});

describe('toggleAndSettle 状态收敛', () => {
  it('切换响应立即与目标一致时直接返回且不触发轮询', async () => {
    const { api, readCount, toggleCount } = makeApi({ disabledRows: ['ui-plan'] });
    const sleep = vi.fn(async () => undefined);

    const outcome = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 200,
      intervalMs: 20,
      sleep,
    });

    expect(toggleCount()).toBe(1);
    expect(readCount()).toBe(0);
    expect(sleep).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      rows: expect.arrayContaining([expect.objectContaining({ id: 'schedule', on: false })]),
      disabledRows: ['ui-plan', 'schedule'],
      restartRequired: false,
      settled: true,
    });
  });

  it('切换未立即生效时按间隔轮询直至目标状态收敛', async () => {
    const { api, readCount } = makeApi({ settleOnRead: 2, disabledRows: ['ui-plan'] });
    let clock = 1000;
    const waits: number[] = [];

    const outcome = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 500,
      intervalMs: 50,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });

    expect(readCount()).toBe(2);
    expect(waits).toEqual([50, 50]);
    expect(outcome.settled).toBe(true);
    expect(outcome.restartRequired).toBe(false);
    expect(outcome.rows?.find((row) => row.id === 'schedule')?.on).toBe(false);
  });

  it('需要重启时立即返回 settled: true 且跳过轮询', async () => {
    const { api, readCount } = makeApi({
      neverSettles: true,
      restartRequired: true,
      disabledRows: ['ui-plan'],
    });
    const sleep = vi.fn(async () => undefined);

    const outcome = await toggleAndSettle(api, 'schedule', false, { sleep });

    expect(outcome.restartRequired).toBe(true);
    expect(outcome.settled).toBe(true);
    expect(readCount()).toBe(0);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('达到超时上限仍未收敛时返回 settled: false，并在 timeoutMs 为 0 时零轮询退出', async () => {
    const { api, readCount } = makeApi({ neverSettles: true });
    let clock = 0;

    const timedOut = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 100,
      intervalMs: 40,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });

    expect(timedOut.settled).toBe(false);
    expect(readCount()).toBe(3);

    const zeroTimeout = makeApi({ neverSettles: true });
    const immediate = await toggleAndSettle(zeroTimeout.api, 'schedule', false, {
      timeoutMs: 0,
      intervalMs: 10,
      now: () => 50,
      sleep: async () => undefined,
    });
    expect(immediate.settled).toBe(false);
    expect(zeroTimeout.readCount()).toBe(0);
  });

  it('载荷省略 disabledRows 时从受管行推导并去重，存在非字符串项时自动过滤', async () => {
    const derivedApi: FeaturesApi = {
      read: async () => ({ ok: true }),
      toggle: async () => ({
        ok: true,
        features: [
          {
            id: 'schedule',
            on: false,
            rows: [
              { id: 'schedule', status: 'disabled' },
              { id: 'ui-schedule', status: 'disabled' },
            ],
          },
          {
            id: 'dup',
            on: false,
            rows: [{ id: 'schedule', status: 'disabled' }],
          },
        ],
      }),
    };
    const derived = await toggleAndSettle(derivedApi, 'schedule', false);
    expect(derived.disabledRows).toEqual(['schedule', 'ui-schedule']);

    const mixedApi: FeaturesApi = {
      read: async () => ({ ok: true }),
      toggle: async () => ({
        ok: true,
        features: [{ id: 'schedule', on: false }],
        disabledRows: ['schedule', 123 as unknown as string, null as unknown as string],
      }),
    };
    const filtered = await toggleAndSettle(mixedApi, 'schedule', false);
    expect(filtered.disabledRows).toEqual(['schedule']);
  });

  it('后续轮询缺少 features 时保留已有行列表，目标功能不存在或 features 为 null 时超时结束', async () => {
    let clock = 0;
    const api: FeaturesApi = {
      toggle: async () => ({
        ok: true,
        features: SAMPLE_ROWS,
        disabledRows: ['ui-plan'],
      }),
      read: async () => ({
        ok: true,
        features: null,
        disabledRows: ['ui-plan'],
      }),
    };

    const outcome = await toggleAndSettle(api, 'unknown-feature', true, {
      timeoutMs: 30,
      intervalMs: 30,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });

    expect(outcome.settled).toBe(false);
    expect(outcome.rows).toEqual(SAMPLE_ROWS);
    expect(outcome.disabledRows).toEqual(['ui-plan']);
  });

  it('切换或轮询失败时原样抛出错误（含不可写/不可用与并发拒绝场景）', async () => {
    const unavailable = makeApi({
      toggleError: new FeaturesError('profile read only', 'unavailable'),
    });
    await expect(toggleAndSettle(unavailable.api, 'schedule', false)).rejects.toMatchObject({
      name: 'FeaturesError',
      code: 'unavailable',
    });
    expect(unavailable.readCount()).toBe(0);

    let inFlight = false;
    let releaseFirst!: () => void;
    const guardedApi: FeaturesApi = {
      read: async () => ({ ok: true, features: SAMPLE_ROWS }),
      toggle: async (id, enabled) => {
        if (inFlight) throw new FeaturesError('busy', 'apply-failed');
        inFlight = true;
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        inFlight = false;
        return {
          ok: true,
          features: SAMPLE_ROWS.map((row) => (row.id === id ? { ...row, on: enabled } : row)),
          disabledRows: ['ui-plan'],
        };
      },
    };

    const first = toggleAndSettle(guardedApi, 'schedule', false);
    const second = toggleAndSettle(guardedApi, 'plan', true);
    await expect(second).rejects.toMatchObject({ name: 'FeaturesError', code: 'apply-failed' });

    releaseFirst();
    const firstOutcome = await first;
    expect(firstOutcome.settled).toBe(true);
    expect(firstOutcome.rows?.find((row) => row.id === 'schedule')?.on).toBe(false);

    const readFailed = makeApi({
      neverSettles: true,
      readError: new FeaturesError('apply error', 'apply-failed'),
    });
    let clock = 0;
    await expect(
      toggleAndSettle(readFailed.api, 'schedule', false, {
        timeoutMs: 100,
        intervalMs: 10,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      }),
    ).rejects.toMatchObject({ name: 'FeaturesError', code: 'apply-failed' });
  });
});

describe('defaultFeaturesApi 错误响应解析', () => {
  it('成功请求发送正确参数，非 JSON 或错误载荷抛出 FeaturesError', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: true, features: SAMPLE_ROWS, writable: false }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const payload = await defaultFeaturesApi.toggle('schedule', false);
    expect(payload.writable).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(
      'api/dsh-practical-tools/official-features',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ id: 'schedule', enabled: false }),
      }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ ok: false, error: 'unavailable', message: 'read only' }, { status: 403 }),
      ),
    );
    await expect(defaultFeaturesApi.read()).rejects.toMatchObject({
      name: 'FeaturesError',
      code: 'unavailable',
      message: 'read only',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not json', { status: 502 })),
    );
    await expect(defaultFeaturesApi.read()).rejects.toMatchObject({
      name: 'FeaturesError',
      code: undefined,
      message: 'HTTP 502',
    });
  });
});
