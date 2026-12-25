/**
 * 行开关：轮询根行的状态路由，按结果按需加载并装卸六个界面块。
 * 导出 startRowWatch；返回的函数在插件卸载时清掉定时器、取消加载中请求与已挂载的块。
 */
import type { Context, Fiber } from '@deepseek-ai/cordis';
import { ROW_STATUS_REFRESH_EVENT } from '../rows.ts';
import { type ClientChunkFile, loadClientChunk } from './chunk-loader.ts';

/** 状态路由，相对页面基路径。 */
const STATUS_API = 'api/dsh-practical-tools/status';

/** 状态轮询间隔：页面可见时每 10 秒一次。 */
export const WATCH_INTERVAL = 10000;

/** 外部浏览器环境依赖（测试可通过显式 DI 注入）。 */
export interface RowWatchEnv {
  readonly isHidden: () => boolean;
  readonly addListener: (
    target: 'document' | 'window',
    type: string,
    listener: () => void,
  ) => () => void;
  readonly setInterval: (callback: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
  readonly fetch: typeof fetch;
}

/** 构造默认的浏览器环境实现。 */
function defaultRowWatchEnv(): RowWatchEnv {
  return {
    isHidden: () => document.visibilityState === 'hidden',
    addListener: (target, type, listener) => {
      const host = target === 'document' ? document : window;
      host.addEventListener(type, listener);
      return () => host.removeEventListener(type, listener);
    },
    setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
    clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
    fetch: (input, init) => globalThis.fetch(input, init),
  };
}

/** 状态路由返回的一行。`null` 表示宿主未给出结论。 */
type Availability = boolean | null;

/** 状态路由的回答。 */
interface StatusPayload {
  readonly rows?: Partial<Record<ChunkKey, Availability>>;
}

/** 前端界面块的键，与状态路由一致。 */
type ChunkKey =
  | 'sweeper'
  | 'restart'
  | 'officialFeatures'
  | 'agentOptimization'
  | 'experienceOptimization'
  | 'widgets'
  | 'sidebarFileTools'
  | 'disableTransitions'
  | 'keepTerminalMounted'
  | 'extendTurnFork';

/** 单个界面块挂载器。 */
type ChunkInstaller = (ctx: Context) => void;

/** 一个界面块：启用时按需加载分包并注册对应子插件。 */
interface Chunk {
  readonly key: ChunkKey;
  readonly file: ClientChunkFile;
  load(): Promise<ChunkInstaller>;
}

/** 进行中的按需加载取消令牌。 */
interface PendingMount {
  cancelled: boolean;
}

/** 界面块清单：每个块均为按需分包，禁用时不请求也不挂载。 */
const CHUNKS: readonly Chunk[] = [
  {
    key: 'sweeper',
    file: 'client.sweeper.js',
    load: async () =>
      (
        await loadClientChunk<{ installSweeper: ChunkInstaller }>(
          'client.sweeper.js',
          process.env.VITEST ? () => import('./sweeper.tsx') : undefined,
        )
      ).installSweeper,
  },
  {
    key: 'restart',
    file: 'client.restart.js',
    load: async () =>
      (
        await loadClientChunk<{ installRestart: ChunkInstaller }>(
          'client.restart.js',
          process.env.VITEST ? () => import('./restart.tsx') : undefined,
        )
      ).installRestart,
  },
  {
    key: 'officialFeatures',
    file: 'client.official-features.js',
    load: async () =>
      (
        await loadClientChunk<{ installOfficialFeatures: ChunkInstaller }>(
          'client.official-features.js',
          process.env.VITEST ? () => import('./official-features.tsx') : undefined,
        )
      ).installOfficialFeatures,
  },
  {
    key: 'agentOptimization',
    file: 'client.agent-optimization.js',
    load: async () =>
      (
        await loadClientChunk<{ installAgentOptimization: ChunkInstaller }>(
          'client.agent-optimization.js',
          process.env.VITEST ? () => import('./agent-optimization.tsx') : undefined,
        )
      ).installAgentOptimization,
  },
  {
    key: 'experienceOptimization',
    file: 'client.experience-optimization.js',
    load: async () =>
      (
        await loadClientChunk<{ installExperienceOptimization: ChunkInstaller }>(
          'client.experience-optimization.js',
          process.env.VITEST ? () => import('./experience-optimization.tsx') : undefined,
        )
      ).installExperienceOptimization,
  },
  {
    key: 'widgets',
    file: 'client.widgets.js',
    load: async () =>
      (
        await loadClientChunk<{ installWidgets: ChunkInstaller }>(
          'client.widgets.js',
          process.env.VITEST ? () => import('./widgets.tsx') : undefined,
        )
      ).installWidgets,
  },
  {
    key: 'sidebarFileTools',
    file: 'client.sidebar-file-tools.js',
    load: async () =>
      (
        await loadClientChunk<{ installSidebarFileTools: ChunkInstaller }>(
          'client.sidebar-file-tools.js',
          process.env.VITEST ? () => import('./sidebar-file-tools/index.tsx') : undefined,
        )
      ).installSidebarFileTools,
  },
  {
    key: 'disableTransitions',
    file: 'client.perf-optimization.js',
    load: async () =>
      (
        await loadClientChunk<{ installDisableTransitions: ChunkInstaller }>(
          'client.perf-optimization.js',
          process.env.VITEST ? () => import('./perf-optimization.ts') : undefined,
        )
      ).installDisableTransitions,
  },
  {
    key: 'keepTerminalMounted',
    file: 'client.perf-optimization.js',
    load: async () =>
      (
        await loadClientChunk<{ installKeepTerminalMounted: ChunkInstaller }>(
          'client.perf-optimization.js',
          process.env.VITEST ? () => import('./perf-optimization.ts') : undefined,
        )
      ).installKeepTerminalMounted,
  },
  {
    key: 'extendTurnFork',
    file: 'client.extend-turn-fork.js',
    load: async () =>
      (
        await loadClientChunk<{ installExtendTurnFork: ChunkInstaller }>(
          'client.extend-turn-fork.js',
          process.env.VITEST ? () => import('./extend-turn-fork.tsx') : undefined,
        )
      ).installExtendTurnFork,
  },
];

/** 同源读取状态路由；任何失败都返回 undefined，表示本轮无法判断。 */
async function fetchStatus(
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<StatusPayload | undefined> {
  try {
    const response = await fetchImpl(STATUS_API, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return undefined;
    return (await response.json()) as StatusPayload;
  } catch {
    return undefined;
  }
}

/**
 * 启动状态循环。
 * 已挂载的块只在状态明确为 false 时卸载，取不到结论时保持现状。
 * @param ctx - 前端上下文，子插件挂在它下面。
 * @param envOverride - 可选环境依赖覆盖，用于纯 Node 单元测试。
 * @returns 卸载函数。
 */
export function startRowWatch(ctx: Context, envOverride?: Partial<RowWatchEnv>): () => void {
  const env: RowWatchEnv = { ...defaultRowWatchEnv(), ...envOverride };
  const mounted = new Map<ChunkKey, Fiber>();
  const mounting = new Map<ChunkKey, PendingMount>();
  const controller = new AbortController();
  let disposed = false;
  let running = false;
  let again = false;

  /** 创建子插件并挂载已就绪的块；失败时不留半成品。 */
  const attachChunk = (chunk: Chunk, install: ChunkInstaller): void => {
    if (disposed || mounted.has(chunk.key)) return;
    let fiber: Fiber | undefined;
    try {
      fiber = ctx.plugin({
        name: `dsh-plugin-practical-tool-bundle/${chunk.key}`,
        apply: (scope) => {
          install(scope);
        },
      });
      mounted.set(chunk.key, fiber);
    } catch (error) {
      console.error(`[dsh-plugin-practical-tool-bundle] ${chunk.key} failed to mount`, error);
      if (fiber !== undefined) void fiber.dispose();
      mounted.delete(chunk.key);
    }
  };

  /** 按需拉取并挂载一个块；若返回前已被停用或释放则跳过挂载。 */
  const mount = (chunk: Chunk): void => {
    if (disposed || mounted.has(chunk.key) || mounting.has(chunk.key)) return;
    const token: PendingMount = { cancelled: false };
    mounting.set(chunk.key, token);
    void chunk.load().then(
      (install) => {
        if (mounting.get(chunk.key) === token) mounting.delete(chunk.key);
        if (disposed || token.cancelled) return;
        attachChunk(chunk, install);
      },
      (error: unknown) => {
        if (mounting.get(chunk.key) === token) mounting.delete(chunk.key);
        if (!disposed && !token.cancelled) {
          console.error(`[dsh-plugin-practical-tool-bundle] ${chunk.key} failed to load`, error);
        }
      },
    );
  };

  /** 卸载或取消一个块，连同它在槽位与 effect 里的注册。 */
  const unmount = (chunk: Chunk): void => {
    const pending = mounting.get(chunk.key);
    if (pending !== undefined) {
      pending.cancelled = true;
      mounting.delete(chunk.key);
    }
    const fiber = mounted.get(chunk.key);
    if (fiber === undefined) return;
    mounted.delete(chunk.key);
    void fiber.dispose();
  };

  /** 用一轮状态回答对齐已挂载的块。 */
  const reconcile = (payload: StatusPayload): void => {
    if (disposed) return;
    const rows = payload.rows ?? {};
    for (const chunk of CHUNKS) {
      const state: Availability = rows[chunk.key] ?? null;
      if (state === null) continue;
      if (state) mount(chunk);
      else unmount(chunk);
    }
  };

  /** 一轮探测；上一轮未结束时只记一次重跑，避免请求堆积。 */
  const check = async (): Promise<void> => {
    if (disposed) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const payload = await fetchStatus(env.fetch, controller.signal);
      if (payload !== undefined) reconcile(payload);
    } finally {
      running = false;
      if (again && !disposed) {
        again = false;
        void check();
      }
    }
  };

  const timer = env.setInterval(() => {
    if (!env.isHidden()) void check();
  }, WATCH_INTERVAL);

  const eager = (): void => {
    if (!env.isHidden()) void check();
  };
  const refreshNow = (): void => {
    void check();
  };
  const offVisibility = env.addListener('document', 'visibilitychange', eager);
  const offFocus = env.addListener('window', 'focus', eager);
  const offRefresh = env.addListener('window', ROW_STATUS_REFRESH_EVENT, refreshNow);

  void check();

  return () => {
    disposed = true;
    controller.abort();
    env.clearInterval(timer);
    offVisibility();
    offFocus();
    offRefresh();
    for (const pending of mounting.values()) pending.cancelled = true;
    mounting.clear();
    for (const fiber of mounted.values()) void fiber.dispose();
    mounted.clear();
  };
}
