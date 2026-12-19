/**
 * 「上下文压缩配置」前端纯逻辑测试：验证阈值字符串解析校验、错误码映射与请求错误边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CompactionConfigError,
  compactionErrorKey,
  DEFAULT_RETAIN_RATIO,
  DEFAULT_THRESHOLD_RATIO,
  defaultCompactionConfigApi,
  parseDraftThresholds,
} from '../src/client/compaction-config.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseDraftThresholds', () => {
  it('解析合法输入、默认比例、首尾空白与高精度小数', () => {
    expect(
      parseDraftThresholds(String(DEFAULT_THRESHOLD_RATIO), String(DEFAULT_RETAIN_RATIO)),
    ).toEqual({
      thresholdRatio: 0.4,
      retainRatio: 0.05,
    });
    expect(parseDraftThresholds(' 0.75 ', '\t0.125\n')).toEqual({
      thresholdRatio: 0.75,
      retainRatio: 0.125,
    });
    expect(parseDraftThresholds('1', '0.99')).toEqual({
      thresholdRatio: 1,
      retainRatio: 0.99,
    });
    expect(parseDraftThresholds('0.400001', '0.4')).toEqual({
      thresholdRatio: 0.400001,
      retainRatio: 0.4,
    });
    expect(parseDraftThresholds('5e-1', '1e-4')).toEqual({
      thresholdRatio: 0.5,
      retainRatio: 0.0001,
    });
  });

  it('拒绝空串与纯空白输入', () => {
    expect(parseDraftThresholds('', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '')).toBeNull();
    expect(parseDraftThresholds('   ', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '\t\n ')).toBeNull();
  });

  it('拒绝非数字与非有限数值', () => {
    expect(parseDraftThresholds('abc', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', 'xyz')).toBeNull();
    expect(parseDraftThresholds('0.4px', '0.05')).toBeNull();
    expect(parseDraftThresholds('NaN', '0.05')).toBeNull();
    expect(parseDraftThresholds('Infinity', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '-Infinity')).toBeNull();
  });

  it('拒绝零、负数与超界值', () => {
    expect(parseDraftThresholds('0', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '0')).toBeNull();
    expect(parseDraftThresholds('-0', '0.05')).toBeNull();
    expect(parseDraftThresholds('-0.4', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '-0.05')).toBeNull();
    expect(parseDraftThresholds('1.0001', '0.05')).toBeNull();
    expect(parseDraftThresholds('1.2', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.8', '1.1')).toBeNull();
  });

  it('拒绝保留比例大于或等于触发阈值的倒挂输入', () => {
    expect(parseDraftThresholds('0.3', '0.3')).toBeNull();
    expect(parseDraftThresholds('1', '1')).toBeNull();
    expect(parseDraftThresholds('0.3', '0.5')).toBeNull();
    expect(parseDraftThresholds('0.4000001', '0.4000002')).toBeNull();
  });
});

describe('compactionErrorKey 与 CompactionConfigError', () => {
  it('将已知错误码映射到对应文案键，未知码与空值回落通用错误键', () => {
    expect(compactionErrorKey('invalid-request')).toBe('compactionConfig.error.invalid');
    expect(compactionErrorKey('unavailable')).toBe('compactionConfig.error.unavailable');
    expect(compactionErrorKey('apply-failed')).toBe('compactionConfig.error.apply');
    expect(compactionErrorKey('other')).toBe('compactionConfig.error.unknown');
    expect(compactionErrorKey('')).toBe('compactionConfig.error.unknown');
    expect(compactionErrorKey(undefined)).toBe('compactionConfig.error.unknown');
  });

  it('CompactionConfigError 保留名称、消息与可选错误码', () => {
    const err = new CompactionConfigError('bad ratio', 'invalid-request');
    expect(err.name).toBe('CompactionConfigError');
    expect(err.message).toBe('bad ratio');
    expect(err.code).toBe('invalid-request');
    expect(new CompactionConfigError('network').code).toBeUndefined();
  });

  it('defaultCompactionConfigApi 解析成功载荷并对异常响应抛出 CompactionConfigError', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        ok: true,
        available: true,
        writable: true,
        config: { thresholdRatio: 0.5, retainRatio: 0.1 },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const saved = await defaultCompactionConfigApi.save({ thresholdRatio: 0.5, retainRatio: 0.1 });
    expect(saved.config).toEqual({ thresholdRatio: 0.5, retainRatio: 0.1 });
    expect(fetchMock).toHaveBeenCalledWith(
      'api/dsh-practical-tools/compaction-config',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ thresholdRatio: 0.5, retainRatio: 0.1 }),
      }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { ok: false, error: 'invalid-request', message: 'out of range' },
          { status: 400 },
        ),
      ),
    );
    await expect(defaultCompactionConfigApi.read()).rejects.toMatchObject({
      name: 'CompactionConfigError',
      code: 'invalid-request',
      message: 'out of range',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('invalid', { status: 500 })),
    );
    await expect(defaultCompactionConfigApi.read()).rejects.toMatchObject({
      name: 'CompactionConfigError',
      code: undefined,
      message: 'HTTP 500',
    });
  });
});
