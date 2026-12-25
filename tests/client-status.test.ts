// 前端状态轮询测试：显式依赖注入、假时钟与异步栅栏驱动按需加载、竞态取消与卸载。
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as chunkLoader from '../src/client/chunk-loader.ts';
import { type RowWatchEnv, startRowWatch, WATCH_INTERVAL } from '../src/client/status.ts';
import { ROW_STATUS_REFRESH_EVENT } from '../src/rows.ts';
import type { Context } from '../src/types.ts';

/** 记录启动与卸载的插件。 */
interface Mounted {
  name?: string;
  disposed: boolean;
}

/** 造一个记录 plugin 调用的前端 ctx；只验证装卸。 */
function makeWatchCtx() {
  const mounted: Mounted[] = [];
  const ctx = {
    plugin(plugin: { name?: string }) {
      const record: Mounted = { name: plugin.name, disposed: false };
      mounted.push(record);
      return {
        dispose: async () => {
          record.disposed = true;
        },
      };
    },
  };
  return { ctx: ctx as unknown as Context, mounted };
}

/** 构造可控的显式环境依赖与轮询触发器。 */
function makeWatchEnv(initialRows: Record<string, boolean | null>) {
  let hidden = false;
  let currentFetch: () => Promise<Response> = async () =>
    Response.json({ rows: initialRows }, { status: 200 });
  const listeners = new Map<string, Set<() => void>>();
  const intervals: Array<() => void> = [];
  let cleared = 0;

  const env: RowWatchEnv = {
    isHidden: () => hidden,
    addListener: (_target, type, listener) => {
      const set = listeners.get(type) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(type, set);
      return () => {
        set.delete(listener);
      };
    },
    setInterval: (callback, ms) => {
      expect(ms).toBe(WATCH_INTERVAL);
      intervals.push(callback);
      return intervals.length;
    },
    clearInterval: () => {
      cleared += 1;
    },
    fetch: () => currentFetch(),
  };

  return {
    env,
    setHidden: (next: boolean) => {
      hidden = next;
    },
    setRows: (rows: Record<string, boolean | null>) => {
      currentFetch = async () => Response.json({ rows }, { status: 200 });
    },
    setFetchError: (status = 502) => {
      currentFetch = async () => new Response('bad gateway', { status });
    },
    setFetchImpl: (fn: () => Promise<Response>) => {
      currentFetch = fn;
    },
    emit: (type: string) => {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
    tick: () => {
      for (const callback of [...intervals]) callback();
    },
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
    clearedCount: () => cleared,
  };
}

/** 冲刷挂起的微任务队列，替代真实延时。 */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

describe('startRowWatch', () => {
  afterEach(() => {
    chunkLoader.clearChunkLoaderCacheForTests();
    vi.restoreAllMocks();
  });

  it('可用行为 true 时按需加载并挂载对应界面块', async () => {
    const mock = makeWatchEnv({ sweeper: true, restart: false, perfOptimization: null });
    const spy = vi
      .spyOn(chunkLoader, 'loadClientChunk')
      .mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();

    expect(mounted.map((item) => item.name)).toEqual(['dsh-plugin-practical-tool-bundle/sweeper']);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('client.sweeper.js', expect.any(Function));
    stop();
  });

  it('状态变为 false 时卸载已在运行的块，null 与页面隐藏保持现状', async () => {
    const mock = makeWatchEnv({ sweeper: true, restart: false, perfOptimization: null });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();
    expect(mounted).toHaveLength(1);

    mock.setRows({ sweeper: false, restart: null, perfOptimization: null });
    mock.setHidden(true);
    mock.tick();
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(false);

    mock.setHidden(false);
    mock.emit('focus');
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(true);
    stop();
    expect(mock.listenerCount('focus')).toBe(0);
    expect(mock.clearedCount()).toBe(1);
  });

  it('请求失败时保留已挂载的界面块', async () => {
    const mock = makeWatchEnv({ sweeper: true, restart: false, perfOptimization: false });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();
    expect(mounted).toHaveLength(1);

    let done = false;
    mock.setFetchImpl(async () => {
      done = true;
      return new Response('bad gateway', { status: 502 });
    });
    mock.emit('focus');
    await flushMicrotasks();

    expect(done).toBe(true);
    expect(mounted[0]?.disposed).toBe(false);
    stop();
  });

  it('卸载函数清掉已挂载的全部界面块', async () => {
    const mock = makeWatchEnv({
      sweeper: true,
      restart: true,
      officialFeatures: true,
      disableTransitions: true,
      keepTerminalMounted: true,
    });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({
      installSweeper: () => undefined,
      installRestart: () => undefined,
      installOfficialFeatures: () => undefined,
      installDisableTransitions: () => undefined,
      installKeepTerminalMounted: () => undefined,
    });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();
    expect(mounted).toHaveLength(5);
    expect(mounted.map((item) => item.name)).toContain(
      'dsh-plugin-practical-tool-bundle/officialFeatures',
    );

    stop();
    expect(mounted.every((item) => item.disposed)).toBe(true);
  });

  it('按需加载返回前若行状态已变为 false 则放弃挂载', async () => {
    const mock = makeWatchEnv({ sweeper: true, restart: false, disableTransitions: false });
    let resolveLoad: ((val: { installSweeper: () => void }) => void) | undefined;
    vi.spyOn(chunkLoader, 'loadClientChunk').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve as typeof resolveLoad;
        }),
    );
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();
    expect(resolveLoad).toBeDefined();

    mock.setRows({ sweeper: false, restart: false, disableTransitions: false });
    mock.emit('focus');
    await flushMicrotasks();

    resolveLoad?.({ installSweeper: () => undefined });
    await flushMicrotasks();
    expect(mounted).toHaveLength(0);
    stop();
  });

  it('按需独立装卸 experienceOptimization、disableTransitions 与 keepTerminalMounted', async () => {
    const mock = makeWatchEnv({
      experienceOptimization: true,
      disableTransitions: true,
      keepTerminalMounted: true,
    });
    const spy = vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({
      installExperienceOptimization: () => undefined,
      installDisableTransitions: () => undefined,
      installKeepTerminalMounted: () => undefined,
    });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();

    expect(mounted.map((item) => item.name)).toEqual([
      'dsh-plugin-practical-tool-bundle/experienceOptimization',
      'dsh-plugin-practical-tool-bundle/disableTransitions',
      'dsh-plugin-practical-tool-bundle/keepTerminalMounted',
    ]);
    expect(spy).toHaveBeenCalledWith('client.experience-optimization.js', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('client.perf-optimization.js', expect.any(Function));

    // 仅关闭 disableTransitions，keepTerminalMounted 与配置面板保持挂载。
    mock.setRows({
      experienceOptimization: true,
      disableTransitions: false,
      keepTerminalMounted: true,
    });
    mock.tick();
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(false);
    expect(mounted[1]?.disposed).toBe(true);
    expect(mounted[2]?.disposed).toBe(false);

    mock.setRows({
      experienceOptimization: false,
      disableTransitions: false,
      keepTerminalMounted: false,
    });
    mock.tick();
    await flushMicrotasks();
    expect(mounted.every((item) => item.disposed)).toBe(true);
    stop();
  });

  it('按需独立装卸 widgets 配置面板与 restart/sweeper 按钮分包', async () => {
    const mock = makeWatchEnv({ widgets: true, restart: true, sweeper: true });
    const spy = vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({
      installWidgets: () => undefined,
      installRestart: () => undefined,
      installSweeper: () => undefined,
    });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();

    expect(mounted.map((item) => item.name)).toEqual([
      'dsh-plugin-practical-tool-bundle/sweeper',
      'dsh-plugin-practical-tool-bundle/restart',
      'dsh-plugin-practical-tool-bundle/widgets',
    ]);
    expect(spy).toHaveBeenCalledWith('client.widgets.js', expect.any(Function));

    mock.setRows({ widgets: true, restart: false, sweeper: true });
    mock.emit(ROW_STATUS_REFRESH_EVENT);
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(false);
    expect(mounted[1]?.disposed).toBe(true);
    expect(mounted[2]?.disposed).toBe(false);
    stop();
  });

  it('收到 ROW_STATUS_REFRESH_EVENT 时立即刷新状态，并在卸载时移除监听', async () => {
    const mock = makeWatchEnv({ sweeper: true });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();
    expect(mounted).toHaveLength(1);
    expect(mock.listenerCount(ROW_STATUS_REFRESH_EVENT)).toBe(1);

    mock.setRows({ sweeper: false });
    mock.emit(ROW_STATUS_REFRESH_EVENT);
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(true);

    stop();
    expect(mock.listenerCount(ROW_STATUS_REFRESH_EVENT)).toBe(0);
  });

  it('按需装卸 extendTurnFork 分包并在重新开启后恢复挂载', async () => {
    const mock = makeWatchEnv({ extendTurnFork: true });
    const spy = vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({
      installExtendTurnFork: () => undefined,
    });
    const { ctx, mounted } = makeWatchCtx();

    const stop = startRowWatch(ctx, mock.env);
    await flushMicrotasks();

    expect(mounted.map((item) => item.name)).toEqual([
      'dsh-plugin-practical-tool-bundle/extendTurnFork',
    ]);
    expect(spy).toHaveBeenCalledWith('client.extend-turn-fork.js', expect.any(Function));

    mock.setRows({ extendTurnFork: false });
    mock.emit(ROW_STATUS_REFRESH_EVENT);
    await flushMicrotasks();
    expect(mounted[0]?.disposed).toBe(true);

    mock.setRows({ extendTurnFork: true });
    mock.emit(ROW_STATUS_REFRESH_EVENT);
    await flushMicrotasks();
    expect(mounted).toHaveLength(2);
    expect(mounted[1]?.disposed).toBe(false);
    stop();
  });
});
