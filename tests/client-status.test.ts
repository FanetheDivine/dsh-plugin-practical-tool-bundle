// 前端状态轮询测试：按状态路由的结论按需加载、挂载与卸载界面块，取不到结论时保持现状。
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as chunkLoader from '../src/client/chunk-loader.ts';
import { startRowWatch } from '../src/client/status.ts';
import type { Context } from '../src/types.ts';

/** 记录启动与卸载的插件。 */
interface Mounted {
  name?: string;
  disposed: boolean;
}

/** 造一个记录 plugin 调用的前端 ctx；不执行插件体，只验证装卸。 */
function makeWatchCtx() {
  const mounted: Mounted[] = [];
  const ctx = {
    plugin(plugin: { name?: string; apply?: (ctx: unknown) => void }) {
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

/** 浏览器的桩对象，返回可见性监听表。 */
function stubBrowser() {
  const listeners = new Map<string, Array<() => void>>();
  const documentStub = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (type: string, listener: () => void) => {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener: () => undefined,
  };
  const windowStub = {
    addEventListener: (type: string, listener: () => void) => {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('clearInterval', () => undefined);
  return { listeners, documentStub };
}

/** 状态路由的 fetch 桩。 */
function stubStatus(rows: Record<string, boolean | null>) {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ rows }) }));
}

describe('startRowWatch', () => {
  afterEach(() => {
    chunkLoader.clearChunkLoaderCacheForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('可用行为 true 时按需加载并挂载对应界面块', async () => {
    stubBrowser();
    stubStatus({ sweeper: true, restart: false, mobile: null });
    const spy = vi
      .spyOn(chunkLoader, 'loadClientChunk')
      .mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(mounted.map((item) => item.name)).toEqual([
        'dsh-plugin-practical-tool-bundle/sweeper',
      ]);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('client.sweeper.js', expect.any(Function));
    stop();
  });

  it('状态变为 false 时卸载已在运行的块，null 保持现状', async () => {
    const { listeners } = stubBrowser();
    stubStatus({ sweeper: true, restart: false, mobile: null });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(mounted).toHaveLength(1);
    });

    stubStatus({ sweeper: false, restart: null, mobile: null });
    for (const listener of listeners.get('focus') ?? []) listener();
    await vi.waitFor(() => {
      expect(mounted[0]?.disposed).toBe(true);
    });
    stop();
  });

  it('请求失败时保留已挂载的界面块', async () => {
    stubBrowser();
    stubStatus({ sweeper: true, restart: false, mobile: false });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({ installSweeper: () => undefined });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(mounted).toHaveLength(1);
    });

    vi.stubGlobal('fetch', async () => ({ ok: false, status: 502, json: async () => null }));
    const { listeners } = stubBrowser();
    for (const listener of listeners.get('focus') ?? []) listener();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mounted[0]?.disposed).toBe(false);
    stop();
  });

  it('卸载函数清掉已挂载的块', async () => {
    stubBrowser();
    stubStatus({ sweeper: true, restart: true, mobile: true, officialFeatures: true });
    vi.spyOn(chunkLoader, 'loadClientChunk').mockResolvedValue({
      installSweeper: () => undefined,
      installRestart: () => undefined,
      installMobile: () => undefined,
      installOfficialFeatures: () => undefined,
    });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(mounted).toHaveLength(4);
    });
    expect(mounted.map((item) => item.name)).toContain(
      'dsh-plugin-practical-tool-bundle/officialFeatures',
    );
    stop();
    expect(mounted.every((item) => item.disposed)).toBe(true);
  });

  it('按需加载返回前若行状态已变为 false 则放弃挂载', async () => {
    const { listeners } = stubBrowser();
    stubStatus({ sweeper: true, restart: false, mobile: false });
    let resolveLoad: ((val: { installSweeper: () => void }) => void) | undefined;
    vi.spyOn(chunkLoader, 'loadClientChunk').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve as typeof resolveLoad;
        }),
    );
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(resolveLoad).toBeDefined();
    });

    // 在分包尚未返回时状态切回 false
    stubStatus({ sweeper: false, restart: false, mobile: false });
    for (const listener of listeners.get('focus') ?? []) listener();
    await new Promise((resolve) => setTimeout(resolve, 10));

    resolveLoad?.({ installSweeper: () => undefined });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mounted).toHaveLength(0);
    stop();
  });

  it('按需装卸 agentOptimization 配置面板分包', async () => {
    stubBrowser();
    stubStatus({ agentOptimization: true });
    const spy = vi
      .spyOn(chunkLoader, 'loadClientChunk')
      .mockResolvedValue({ installAgentOptimization: () => undefined });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);
    await vi.waitFor(() => {
      expect(mounted.map((item) => item.name)).toEqual([
        'dsh-plugin-practical-tool-bundle/agentOptimization',
      ]);
    });
    expect(spy).toHaveBeenCalledWith('client.agent-optimization.js', expect.any(Function));
    stop();
  });

  it('以 10 秒间隔定时轮询状态路由，并按需装卸 perfOptimization 分包', async () => {
    const { listeners } = stubBrowser();
    const intervalMock = vi.fn(() => 42);
    vi.stubGlobal('setInterval', intervalMock);
    stubStatus({ perfOptimization: true });
    const spy = vi
      .spyOn(chunkLoader, 'loadClientChunk')
      .mockResolvedValue({ installPerfOptimization: () => undefined });
    const { ctx, mounted } = makeWatchCtx();
    const stop = startRowWatch(ctx);

    expect(intervalMock).toHaveBeenCalledWith(expect.any(Function), 10_000);
    await vi.waitFor(() => {
      expect(mounted.map((item) => item.name)).toEqual([
        'dsh-plugin-practical-tool-bundle/perfOptimization',
      ]);
    });
    expect(spy).toHaveBeenCalledWith('client.perf-optimization.js', expect.any(Function));

    stubStatus({ perfOptimization: false });
    for (const listener of listeners.get('focus') ?? []) listener();
    await vi.waitFor(() => {
      expect(mounted[0]?.disposed).toBe(true);
    });
    stop();
  });
});
