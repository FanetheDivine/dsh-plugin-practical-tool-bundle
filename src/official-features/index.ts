/**
 * 官方插件配置行：整合上下文压缩配置、Worktree 目录配置与官方宿主行开关三条服务路由，
 * 并在启用时按当前压缩参数挂载宿主 `@deepseek-ai/dsh-compaction-basic` 及自动应用 Worktree 默认目录 `worktrees`。
 */
import {
  type CompactionLoaderLike,
  createCompactionConfigService,
  loadHostCompactionPlugin,
  readConfigEditor,
  readThresholdsFromConfig,
  registerCompactionConfigRoutes,
} from '../compaction-config.ts';
import { OFFICIAL_FEATURES_PATH } from '../rows.ts';
import type { Context } from '../types.ts';
import { isRecord, jsonResponse } from '../utils.ts';
import { featureOf, isFeatureId } from './catalog.ts';
import { findEntry, type LoaderLike, readLoader } from './loader.ts';
import { clearProfileDisableOverride, readProfileDisabledIds } from './patch.ts';
import { createSerialQueue } from './queue.ts';
import { type FeaturesSnapshot, readFeaturesSnapshot } from './state.ts';
import { createWorktreeConfigService, registerWorktreeConfigRoutes } from './worktree-config.ts';

/** 插件名，也是 profile 中该行的 id。 */
export const name = 'official-features';

/** 一条路由注册所需的最小 connection 结构。 */
export interface ConnectionLike {
  readonly fetch: {
    register(route: {
      path: string;
      methods: string[];
      requestBody: 'buffered';
      fetch: (request: Request) => Response | Promise<Response>;
    }): () => void;
  };
}

/** 捕获到的一条路由注册，测试用。 */
export interface CapturedRoute {
  path: string;
  methods: string[];
  requestBody: 'buffered';
  fetch: (request: Request) => Response | Promise<Response>;
}

/** 宿主 pluginManager 用到的最小接口。 */
export interface PluginManagerLike {
  setPluginEnabled(
    entryId: string,
    enabled: boolean,
  ): Promise<{
    readonly application?: string;
    readonly error?: { readonly code?: string; readonly diagnostic?: string };
    readonly restartReason?: string;
  }>;
}

/** 宿主 hmr 用到的最小接口（供清除条件行覆写后热重载使用）。 */
export interface HmrLike {
  runExclusive<T>(operation: () => Promise<T>): Promise<T>;
  reconcileProfile(requiredIds?: readonly string[]): Promise<unknown>;
}

/** 宿主 profileContext 用到的最小字段。 */
export interface ProfileContextLike {
  readonly patchPath: string;
}

/** 切换结果：成功时汇报是否需要重启，失败时给出结构化错误码。 */
export type ToggleResult =
  | { readonly ok: true; readonly restartRequired: boolean }
  | {
      readonly ok: false;
      readonly error: 'invalid-request' | 'unavailable' | 'apply-failed';
      readonly message?: string;
    };

/** 官方功能服务接口。 */
export interface FeatureService {
  /** 读取当前功能快照；loader 不可用时为 `null`。 */
  snapshot(): FeaturesSnapshot | null;
  /** 当前部署是否支持持久化写入 profile。 */
  writable(): boolean;
  /** 是否有进行中的切换请求。 */
  busy(): boolean;
  /** 打开或关闭一个官方功能（持久化修改当前 profile 的 `cordis.patch.yml`）。 */
  toggle(id: string, enabled: unknown): Promise<ToggleResult>;
}

/** 服务依赖，全部可注入以便测试。 */
export interface FeatureServiceDeps {
  readonly loader: () => LoaderLike | undefined;
  readonly pluginManager: () => PluginManagerLike | undefined;
  readonly profileContext?: () => ProfileContextLike | undefined;
  readonly hmr?: () => HmrLike | undefined;
  /** 测试可注入的显式禁用读取器；缺省直接读取 `profileContext.patchPath`。 */
  readonly readDisabledIds?: (patchPath: string | undefined) => ReadonlySet<string>;
  /** 测试可注入的条件行覆写清除器；缺省操作 `profileContext.patchPath`。 */
  readonly clearOverride?: (patchPath: string, rowId: string) => Promise<boolean>;
}

/** 把未知错误转成可读字符串。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 构造官方功能开关服务。
 * @param deps - 宿主依赖读取器。
 * @returns 服务实例。
 */
export function createFeatureService(deps: FeatureServiceDeps): FeatureService {
  const queue = createSerialQueue();
  const readDisabled = deps.readDisabledIds ?? readProfileDisabledIds;
  const clearOverride = deps.clearOverride ?? clearProfileDisableOverride;
  let running = 0;

  const patchPath = (): string | undefined => deps.profileContext?.()?.patchPath;

  const snapshot = (): FeaturesSnapshot | null => {
    const loader = deps.loader();
    if (loader === undefined) return null;
    return readFeaturesSnapshot(loader, readDisabled(patchPath()));
  };

  const writable = (): boolean => deps.pluginManager() !== undefined;

  /** 安全恢复条件停用行：只移除 profile 的 `disabled: true` 覆写，不写入 `disabled: false`。 */
  const restoreConditionalRow = async (rowId: string): Promise<boolean> => {
    const file = patchPath();
    if (file === undefined) return false;
    const hmr = deps.hmr?.();
    const run = async (): Promise<boolean> => {
      const changed = await clearOverride(file, rowId);
      if (!changed) return false;
      if (hmr !== undefined) {
        await hmr.reconcileProfile();
        return false;
      }
      return true;
    };
    return hmr === undefined ? run() : hmr.runExclusive(run);
  };

  const toggleOnce = async (id: string, enabled: unknown): Promise<ToggleResult> => {
    if (!isFeatureId(id) || typeof enabled !== 'boolean') {
      return { ok: false, error: 'invalid-request' };
    }
    const loader = deps.loader();
    const manager = deps.pluginManager();
    if (loader === undefined || manager === undefined) {
      return { ok: false, error: 'unavailable', message: 'pluginManager unavailable' };
    }
    const feature = featureOf(id);
    if (feature === undefined) return { ok: false, error: 'invalid-request' };

    const current = snapshot()?.features.find((item) => item.id === id);
    if (current?.unavailable === true) {
      return { ok: false, error: 'unavailable', message: 'feature not active in this environment' };
    }

    let restartRequired = false;
    try {
      for (const rowId of feature.hostRows) {
        const entry = findEntry(loader, rowId);
        if (entry === undefined) continue;
        if (enabled && feature.conditional === true) {
          const needsRestart = await restoreConditionalRow(rowId);
          restartRequired ||= needsRestart;
          continue;
        }
        const outcome = await manager.setPluginEnabled(entry.id, enabled);
        if (outcome.application === 'failed') {
          const detail =
            outcome.error?.diagnostic ?? outcome.error?.code ?? 'setPluginEnabled failed';
          return { ok: false, error: 'apply-failed', message: detail };
        }
        if (outcome.application === 'restart-required' || outcome.restartReason !== undefined) {
          restartRequired = true;
        }
      }
    } catch (error) {
      return { ok: false, error: 'apply-failed', message: messageOf(error) };
    }

    return { ok: true, restartRequired };
  };

  return {
    snapshot,
    writable,
    busy: () => running > 0,
    toggle(id, enabled) {
      running += 1;
      return queue
        .run(() => toggleOnce(id, enabled))
        .finally(() => {
          running -= 1;
        });
    },
  };
}

/**
 * 注册官方功能管理路由（`GET` 读取状态与已禁用行，`POST` 写入 profile 切换开关）。
 * @param connection - 宿主 connection 服务。
 * @param service - 官方功能服务。
 * @returns 卸载函数。
 */
export function registerOfficialFeatureRoutes(
  connection: ConnectionLike,
  service: FeatureService,
): () => void {
  const read = (): Response => {
    const snap = service.snapshot();
    return jsonResponse({
      ok: true,
      features: snap?.features ?? null,
      disabledRows: snap?.disabledRows ?? [],
      writable: service.writable(),
      busy: service.busy(),
    });
  };

  const write = async (request: Request): Promise<Response> => {
    const payload = await readJson(request);
    if (!isRecord(payload)) {
      return jsonResponse({ ok: false, error: 'invalid-request' }, 400);
    }
    const result = await service.toggle(payload.id as string, payload.enabled as unknown);
    if (!result.ok) {
      const status =
        result.error === 'invalid-request' ? 400 : result.error === 'unavailable' ? 409 : 500;
      return jsonResponse(result, status);
    }
    const snap = service.snapshot();
    return jsonResponse({
      ok: true,
      features: snap?.features ?? null,
      disabledRows: snap?.disabledRows ?? [],
      writable: service.writable(),
      busy: service.busy(),
      restartRequired: result.restartRequired,
    });
  };

  const off = connection.fetch.register({
    path: OFFICIAL_FEATURES_PATH,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: (request) => (request.method === 'POST' ? write(request) : read()),
  });
  return () => {
    off();
  };
}

/** 读取 JSON 请求体；解析失败返回 undefined。 */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** 带 `connection` 的宿主上下文。 */
type WebContext = Context & { readonly connection: ConnectionLike };

/** 支持动态挂载子插件的最小上下文结构。 */
interface PluginMountableContext {
  plugin(plugin: unknown, config?: unknown): { dispose(): unknown };
}

/** 读取可选宿主服务。 */
function optionalService<T>(ctx: Context, key: string): T | undefined {
  return ctx.get(key as never) as T | undefined;
}

/** 按当前压缩参数异步挂载宿主 `@deepseek-ai/dsh-compaction-basic` 子插件，行卸载时自动释放。 */
function mountCompactionSubplugin(ctx: Context, rawConfig: unknown): () => void {
  const mountable = ctx as unknown as Partial<PluginMountableContext>;
  if (typeof mountable.plugin !== 'function') return () => undefined;

  let disposed = false;
  let fiber: { dispose(): unknown } | undefined;
  const thresholds = readThresholdsFromConfig(rawConfig);

  void loadHostCompactionPlugin()
    .then((plugin) => {
      if (disposed || plugin === undefined) return;
      try {
        fiber = mountable.plugin?.(plugin, {
          thresholdRatio: thresholds.thresholdRatio,
          retainRatio: thresholds.retainRatio,
        });
      } catch {
        // 宿主已挂载同名或隔离压缩服务时跳过，不阻塞配置面板路由。
      }
    })
    .catch(() => undefined);

  return () => {
    disposed = true;
    void fiber?.dispose();
  };
}

/**
 * 插件启用时注册官方功能开关、压缩参数与 Worktree 目录三条配置路由，
 * 并挂载宿主压缩子插件及为未显式配置的 Worktree 行写入默认目录 `worktrees`。
 * @param ctx - 宿主上下文。
 * @param config - 当前行在 profile 中的初始配置。
 */
export function apply(ctx: Context, config?: unknown): void {
  const readCompactionLoader = (target: Context): CompactionLoaderLike | undefined =>
    readLoader(target) as CompactionLoaderLike | undefined;

  const worktreeService = createWorktreeConfigService({
    loader: () => readCompactionLoader(ctx),
    configEditor: () => readConfigEditor(ctx),
    initialConfig: config,
  });

  ctx.effect(() => mountCompactionSubplugin(ctx, config), 'official-features: compaction engine');

  // 若宿主已挂载未配置自定义目录的 worktree 行，自动将默认值设为 worktrees。
  void worktreeService.ensureDefaultApplied().catch(() => undefined);

  ctx.inject(['connection'], (injected) => {
    const webCtx = injected as WebContext;
    const scoped = injected as Context;
    const featureService = createFeatureService({
      loader: () => readLoader(scoped),
      pluginManager: () => optionalService<PluginManagerLike>(scoped, 'pluginManager'),
      profileContext: () => optionalService<ProfileContextLike>(scoped, 'profileContext'),
      hmr: () => optionalService<HmrLike>(scoped, 'hmr'),
    });
    const compactionService = createCompactionConfigService({
      loader: () => readCompactionLoader(scoped),
      configEditor: () => readConfigEditor(scoped),
      initialConfig: config,
    });
    scoped.effect(
      () => registerOfficialFeatureRoutes(webCtx.connection, featureService),
      'official-features: routes',
    );
    scoped.effect(
      () => registerCompactionConfigRoutes(webCtx.connection, compactionService),
      'official-features: compaction config route',
    );
    scoped.effect(
      () => registerWorktreeConfigRoutes(webCtx.connection, worktreeService),
      'official-features: worktree config route',
    );
  });
}
