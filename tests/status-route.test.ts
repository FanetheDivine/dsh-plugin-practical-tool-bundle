// 状态路由测试：注册路径、方法、请求体模式与响应形状。
import { describe, expect, it } from 'vitest';
import { apply } from '../src/index.ts';
import { AGENT_OPTIMIZATION_PROBE_PATH, STATUS_PATH } from '../src/rows.ts';

/** 一条注册记录。 */
interface Registration {
  path: string;
  methods: string[];
  requestBody?: string;
  fetch: (request?: Request) => Response | Promise<Response>;
}

/** 造一个只提供 connection 的宿主 ctx。 */
function makeWebCtx(
  options: {
    loaderEntries?: Array<{
      id: string;
      disabled: boolean;
      options?: { config?: unknown };
      fiber?: { state: number; effectiveConfig?: unknown };
    }>;
    withLoader?: boolean;
  } = {},
) {
  const registrations: Registration[] = [];
  const effects: Array<() => void> = [];
  const entries = options.loaderEntries ?? [];
  const loader = { entries: () => entries };
  const ctx = {
    get(name: string) {
      if (name === 'loader') return options.withLoader === false ? undefined : loader;
      return undefined;
    },
    inject(deps: string[], callback: (ctx: unknown) => void) {
      expect(deps).toEqual(['connection']);
      callback(webCtx);
      return () => true;
    },
    effect(fn: () => unknown) {
      const disposer = fn();
      if (typeof disposer === 'function') effects.push(disposer as () => void);
      return () => true;
    },
  };
  const webCtx = {
    connection: {
      fetch: {
        register(registration: Registration) {
          registrations.push(registration);
          return () => undefined;
        },
      },
    },
    effect: ctx.effect,
    get: ctx.get,
  };
  return { ctx, webCtx, registrations, effects };
}

describe('状态路由', () => {
  it('注册 GET /status 并回答合并功能行与子能力状态', async () => {
    const { ctx, registrations } = makeWebCtx({
      loaderEntries: [
        {
          id: 'widgets',
          disabled: false,
          options: { config: { restart: false, sweeper: true } },
          fiber: { state: 2 },
        },
        {
          id: 'experience-optimization',
          disabled: false,
          options: { config: { disableTransitions: false } },
          fiber: { state: 2 },
        },
        { id: 'official-features', disabled: true, fiber: { state: 2 } },
      ],
    });
    apply(ctx as never);
    expect(registrations).toHaveLength(2);
    const registration = registrations.find((item) => item.path === STATUS_PATH);
    expect(registration?.path).toBe(STATUS_PATH);
    expect(registration?.methods).toEqual(['GET']);

    const response = await registration?.fetch();
    expect(response?.status).toBe(200);
    expect(response?.headers.get('cache-control')).toBe('no-store');
    const body = (await response?.json()) as { ok: boolean; rows: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.rows).toEqual({
      officialFeatures: false,
      agentOptimization: false,
      experienceOptimization: true,
      widgets: true,
      sidebarFileTools: true,
      keepTerminalMounted: true,
      disableTransitions: false,
      claudeSkills: true,
      reasoningReset: true,
      extendTurnFork: true,
      restart: false,
      sweeper: true,
    });
  });

  it('注册探针 GET/POST 路由并在缺少 agents 时回答 available:false', async () => {
    const { ctx, registrations } = makeWebCtx({ withLoader: false });
    apply(ctx as never);
    const probeRoute = registrations.find((item) => item.path === AGENT_OPTIMIZATION_PROBE_PATH);
    expect(probeRoute).toBeDefined();
    expect(probeRoute?.methods).toEqual(['GET', 'POST']);
    expect(probeRoute?.requestBody).toBe('buffered');
    const response = await probeRoute?.fetch(
      new Request(`http://test${AGENT_OPTIMIZATION_PROBE_PATH}`),
    );
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({ ok: true, available: false, probe: null });
  });

  it('loader 缺失时回答 null，前端据此保留界面', async () => {
    const { ctx, registrations } = makeWebCtx({ withLoader: false });
    apply(ctx as never);
    const statusRoute = registrations.find((item) => item.path === STATUS_PATH);
    const response = await statusRoute?.fetch();
    const body = (await response?.json()) as { rows: Record<string, unknown> };
    expect(body.rows).toEqual({
      officialFeatures: null,
      agentOptimization: null,
      experienceOptimization: null,
      widgets: null,
      sidebarFileTools: null,
      keepTerminalMounted: null,
      disableTransitions: null,
      claudeSkills: null,
      reasoningReset: null,
      extendTurnFork: null,
      restart: null,
      sweeper: null,
    });
  });
});
