// 客户端分包按需加载器测试：校验并发去重、成功缓存、失败可重试及宿主 require.async 优先路径。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearChunkLoaderCacheForTests, loadClientChunk } from '../src/client/chunk-loader.ts';

describe('loadClientChunk', () => {
  afterEach(() => {
    clearChunkLoaderCacheForTests();
    vi.unstubAllGlobals();
  });

  it('并发请求同一分包只触发一次加载并缓存成功结果', async () => {
    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      return { ok: calls };
    });

    const [a, b] = await Promise.all([
      loadClientChunk('client.sweeper.js', loader),
      loadClientChunk('client.sweeper.js', loader),
    ]);
    expect(a).toBe(b);
    expect(calls).toBe(1);

    const c = await loadClientChunk('client.sweeper.js', loader);
    expect(c).toBe(a);
    expect(calls).toBe(1);
  });

  it('加载失败后不污染缓存，再次调用可重试恢复', async () => {
    let attempt = 0;
    const loader = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('network down');
      return { recovered: true };
    });

    await expect(loadClientChunk('client.perf-optimization.js', loader)).rejects.toThrow(
      'network down',
    );
    const second = await loadClientChunk('client.perf-optimization.js', loader);
    expect(second).toEqual({ recovered: true });
    expect(attempt).toBe(2);
  });

  it('存在宿主 __dshRequire.async 时优先通过 ./<chunk> 加载', async () => {
    const asyncSpy = vi.fn(async (spec: string) => ({ spec }));
    const dshRequire = Object.assign(() => undefined, { async: asyncSpy });
    vi.stubGlobal('__dshRequire', dshRequire);
    const fallback = vi.fn(async () => ({ spec: 'fallback' }));

    const result = await loadClientChunk('client.restart.js', fallback);
    expect(result).toEqual({ spec: './client.restart.js' });
    expect(asyncSpy).toHaveBeenCalledWith('./client.restart.js');
    expect(fallback).not.toHaveBeenCalled();
  });
});
