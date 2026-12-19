// 官方功能开关纯逻辑与边界测试：状态判定、错误映射、收敛轮询与错误传播。
import { describe, expect, it } from 'vitest';

import {
  errorKey,
  type FeatureRow,
  type FeaturesApi,
  FeaturesError,
  panelState,
  toggleAndSettle,
} from '../src/client/official-config-panel.tsx';

/** 固定功能项状态。 */
const ROWS: FeatureRow[] = [
  {
    id: 'schedule',
    on: true,
    rows: [
      { id: 'schedule', status: 'active' },
      { id: 'ui-schedule', status: 'active' },
    ],
  },
  { id: 'plan', on: false, rows: [{ id: 'ui-plan', status: 'disabled' }] },
];

/** 造一个可控接口。 */
function makeApi(
  options: {
    rows?: FeatureRow[];
    disabledRows?: string[];
    toggleError?: unknown;
    settleAfterReads?: number;
    neverSettles?: boolean;
    restartRequired?: boolean;
  } = {},
) {
  let rows = options.rows ?? ROWS;
  let disabledRows = options.disabledRows ?? ['ui-plan'];
  let readCount = 0;
  let pendingTarget: { id: FeatureRow['id']; enabled: boolean } | null = null;
  let toggles = 0;
  const api: FeaturesApi = {
    read: async () => {
      readCount += 1;
      if (
        pendingTarget !== null &&
        options.settleAfterReads !== undefined &&
        readCount >= options.settleAfterReads
      ) {
        const { id, enabled } = pendingTarget;
        rows = rows.map((row) => (row.id === id ? { ...row, on: enabled } : row));
        pendingTarget = null;
      }
      return { ok: true, features: rows, disabledRows, writable: true, busy: false };
    },
    toggle: async (id, enabled) => {
      toggles += 1;
      if (options.toggleError !== undefined) throw options.toggleError;
      if (options.neverSettles === true || options.settleAfterReads !== undefined) {
        pendingTarget = { id, enabled };
      } else {
        rows = rows.map((row) => (row.id === id ? { ...row, on: enabled } : row));
      }
      if (!enabled && !disabledRows.includes(id)) disabledRows = [...disabledRows, id];
      return {
        ok: true,
        features: rows,
        disabledRows,
        writable: true,
        busy: false,
        restartRequired: options.restartRequired === true,
      };
    },
  };
  return { api, reads: () => readCount, toggles: () => toggles };
}

describe('panelState 与 errorKey', () => {
  it('按已知状态与读取结果判断面板状态', () => {
    expect(panelState(null, false)).toBe('loading');
    expect(panelState(null, true)).toBe('failed');
    expect(panelState(ROWS, true)).toBe('ready');
    expect(panelState(ROWS, false)).toBe('ready');
  });

  it('路由错误码映射到对应文案键', () => {
    expect(errorKey('unavailable')).toBe('officialFeatures.error.unavailable');
    expect(errorKey('apply-failed')).toBe('officialFeatures.error.apply');
    expect(errorKey(undefined)).toBe('officialFeatures.error.unknown');
  });
});

describe('toggleAndSettle', () => {
  it('切换立即生效时直接返回最新行而不追加轮询读取', async () => {
    const { api, reads, toggles } = makeApi();
    const result = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 200,
      intervalMs: 10,
      sleep: async () => {},
    });
    expect(toggles()).toBe(1);
    expect(reads()).toBe(0);
    expect(result.settled).toBe(true);
    expect(result.restartRequired).toBe(false);
    expect(result.rows?.find((item) => item.id === 'schedule')?.on).toBe(false);
  });

  it('延迟收敛时按显式时钟与 sleep 轮询并在达标后结束', async () => {
    const { api, reads } = makeApi({ settleAfterReads: 2 });
    let clock = 0;
    const result = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 100,
      intervalMs: 20,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    expect(result.settled).toBe(true);
    expect(reads()).toBe(2);
    expect(result.rows?.find((item) => item.id === 'schedule')?.on).toBe(false);
  });

  it('需要重启时直接结束而不轮询', async () => {
    const { api, reads } = makeApi({ neverSettles: true, restartRequired: true });
    const result = await toggleAndSettle(api, 'schedule', false);
    expect(result.restartRequired).toBe(true);
    expect(result.settled).toBe(true);
    expect(reads()).toBe(0);
  });

  it('超时未收敛时返回 settled: false', async () => {
    const { api } = makeApi({ neverSettles: true });
    let clock = 0;
    const result = await toggleAndSettle(api, 'schedule', false, {
      timeoutMs: 100,
      intervalMs: 40,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    expect(result.settled).toBe(false);
  });

  it('切换异常直接透传保留错误码', async () => {
    const { api } = makeApi({ toggleError: new FeaturesError('busy', 'apply-failed') });
    await expect(toggleAndSettle(api, 'schedule', false)).rejects.toMatchObject({
      name: 'FeaturesError',
      code: 'apply-failed',
    });
  });
});
