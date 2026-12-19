// 客户端分包按需加载器测试：校验并发去重、缓存、失败重试、无加载器报错、非法名称与宿主 require.async 路径。
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ClientChunkFile,
  clearChunkLoaderCacheForTests,
  loadClientChunk,
} from '../src/client/chunk-loader.ts';

/** 构造外部可控决断的 Promise，避免使用真实延时控制并发时序。 */
function createDeferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('loadClientChunk', () => {
  afterEach(() => {
    clearChunkLoaderCacheForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('并发请求同一分包只触发一次加载并缓存成功结果，不同分包彼此独立', async () => {
    const deferred = createDeferred<{ readonly ok: number }>();
    const sweeperLoader = vi.fn(() => deferred.promise);
    const restartLoader = vi.fn(async () => ({ restart: true }));

    const pendingA = loadClientChunk('client.sweeper.js', sweeperLoader);
    const pendingB = loadClientChunk('client.sweeper.js', sweeperLoader);
    expect(sweeperLoader).toHaveBeenCalledTimes(1);

    deferred.resolve({ ok: 1 });
    const [a, b] = await Promise.all([pendingA, pendingB]);
    expect(a).toBe(b);
    expect(a).toEqual({ ok: 1 });

    const cached = await loadClientChunk('client.sweeper.js', sweeperLoader);
    expect(cached).toBe(a);
    expect(sweeperLoader).toHaveBeenCalledTimes(1);

    const other = await loadClientChunk('client.restart.js', restartLoader);
    expect(other).toEqual({ restart: true });
    expect(restartLoader).toHaveBeenCalledTimes(1);

    clearChunkLoaderCacheForTests();
    const freshLoader = vi.fn(async () => ({ ok: 2 }));
    const reloaded = await loadClientChunk('client.sweeper.js', freshLoader);
    expect(reloaded).toEqual({ ok: 2 });
    expect(freshLoader).toHaveBeenCalledTimes(1);
  });

  it('单次加载失败后不污染缓存，再次调用可重试恢复', async () => {
    let attempt = 0;
    const loader = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('network down');
      return { recovered: true };
    });

    await expect(loadClientChunk('client.mobile.js', loader)).rejects.toThrow('network down');
    const second = await loadClientChunk('client.mobile.js', loader);
    expect(second).toEqual({ recovered: true });
    expect(attempt).toBe(2);
  });

  it('并发请求同一分包同时失败时全部拒绝且不污染缓存，后续调用可重试恢复', async () => {
    const firstBatch = createDeferred<{ readonly ok: boolean }>();
    let attempt = 0;
    const loader = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) return firstBatch.promise;
      return Promise.resolve({ ok: true });
    });

    const p1 = loadClientChunk('client.mobile.js', loader);
    const p2 = loadClientChunk('client.mobile.js', loader);
    const p3 = loadClientChunk('client.mobile.js', loader);
    expect(loader).toHaveBeenCalledTimes(1);

    firstBatch.reject(new Error('concurrent boom'));
    await expect(p1).rejects.toThrow('concurrent boom');
    await expect(p2).rejects.toThrow('concurrent boom');
    await expect(p3).rejects.toThrow('concurrent boom');

    const recovered = await loadClientChunk('client.mobile.js', loader);
    expect(recovered).toEqual({ ok: true });
    expect(loader).toHaveBeenCalledTimes(2);

    const cached = await loadClientChunk('client.mobile.js', loader);
    expect(cached).toBe(recovered);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('存在宿主 __dshRequire.async 时优先通过 ./<chunk> 加载并复用去重与缓存', async () => {
    const deferred = createDeferred<{ readonly spec: string }>();
    const asyncSpy = vi.fn((_spec: string) => deferred.promise);
    const dshRequire = Object.assign(() => undefined, { async: asyncSpy });
    vi.stubGlobal('__dshRequire', dshRequire);
    const fallback = vi.fn(async () => ({ spec: 'fallback' }));

    const p1 = loadClientChunk('client.restart.js', fallback);
    const p2 = loadClientChunk('client.restart.js', fallback);
    expect(asyncSpy).toHaveBeenCalledTimes(1);
    expect(asyncSpy).toHaveBeenCalledWith('./client.restart.js');
    expect(fallback).not.toHaveBeenCalled();

    deferred.resolve({ spec: './client.restart.js' });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);
    expect(r1).toEqual({ spec: './client.restart.js' });

    const r3 = await loadClientChunk('client.restart.js', fallback);
    expect(r3).toBe(r1);
    expect(asyncSpy).toHaveBeenCalledTimes(1);
  });

  it('宿主 __dshRequire 非函数或缺少 async 方法时回退到 devFallback', async () => {
    const invalidGlobals: readonly unknown[] = [
      {},
      () => undefined,
      Object.assign(() => undefined, { async: 'not-a-function' }),
    ];

    for (const [index, stub] of invalidGlobals.entries()) {
      clearChunkLoaderCacheForTests();
      vi.stubGlobal('__dshRequire', stub);
      const fallback = vi.fn(async () => ({ index }));
      const result = await loadClientChunk(`client.fallback-${index}.js`, fallback);
      expect(result).toEqual({ index });
      expect(fallback).toHaveBeenCalledTimes(1);
    }
  });

  it('既无宿主 __dshRequire.async 又无 devFallback 时明确报错且不污染缓存', async () => {
    await expect(loadClientChunk('client.editor.js')).rejects.toThrow(
      'Missing async chunk loader for client.editor.js',
    );

    const fallback = vi.fn(async () => ({ loaded: true }));
    const recovered = await loadClientChunk('client.editor.js', fallback);
    expect(recovered).toEqual({ loaded: true });
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it('空名称与非法分包名称边界：无加载器明确报错，有宿主加载器按原值透传且缓存键独立', async () => {
    const emptyName = '' as ClientChunkFile;
    const malformedName = 'invalid-chunk' as ClientChunkFile;

    await expect(loadClientChunk(emptyName)).rejects.toThrow('Missing async chunk loader for ');
    await expect(loadClientChunk(malformedName)).rejects.toThrow(
      'Missing async chunk loader for invalid-chunk',
    );

    const asyncSpy = vi.fn(async (spec: string) => ({ spec }));
    vi.stubGlobal(
      '__dshRequire',
      Object.assign(() => undefined, { async: asyncSpy }),
    );

    const emptyRes = await loadClientChunk(emptyName);
    const malformedRes = await loadClientChunk(malformedName);
    const validRes = await loadClientChunk('client.valid.js');

    expect(emptyRes).toEqual({ spec: './' });
    expect(malformedRes).toEqual({ spec: './invalid-chunk' });
    expect(validRes).toEqual({ spec: './client.valid.js' });
    expect(asyncSpy).toHaveBeenCalledTimes(3);
  });
});
