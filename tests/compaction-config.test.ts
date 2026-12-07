// 压缩参数配置服务与路由测试：校验、读取、通过 configEditor 写入与恢复默认、错误码与卸载。
import { describe, expect, it } from 'vitest';

import {
  type CompactionConnectionLike,
  type CompactionLoaderEntryLike,
  type ConfigEditorEntryLike,
  type ConfigEditorLike,
  createCompactionConfigService,
  DEFAULT_COMPACTION_CONFIG,
  DEFAULT_RETAIN_RATIO,
  DEFAULT_THRESHOLD_RATIO,
  isValidRatio,
  parseCompactionThresholds,
  registerCompactionConfigRoutes,
} from '../src/compaction-config.ts';
import { COMPACTION_CONFIG_PATH } from '../src/rows.ts';

/** 造一个记录注册路由的假 connection。 */
function makeConnection() {
  const routes: Array<{
    path: string;
    methods: string[];
    requestBody: 'buffered';
    fetch: (request: Request) => Response | Promise<Response>;
  }> = [];
  let unregistered = 0;
  const connection: CompactionConnectionLike = {
    fetch: {
      register(route) {
        routes.push(route);
        return () => {
          unregistered += 1;
        };
      },
    },
  };
  return { connection, routes, unregistered: () => unregistered };
}

/** 造一套包含 loader 与 configEditor 的测试装置。 */
function harness(
  options: {
    active?: boolean;
    disabled?: boolean;
    missingLoaderEntry?: boolean;
    initialConfig?: Record<string, unknown>;
    withEditor?: boolean;
    missingEditorEntry?: boolean;
    editError?: unknown;
  } = {},
) {
  let storedConfig: Record<string, unknown> = {
    ...(options.initialConfig ?? {
      thresholdRatio: DEFAULT_THRESHOLD_RATIO,
      retainRatio: DEFAULT_RETAIN_RATIO,
    }),
  };

  const loaderEntry: CompactionLoaderEntryLike = {
    id: 'include:compaction-config',
    disabled: options.disabled ?? false,
    options: {
      id: 'compaction-config',
      get config() {
        return storedConfig;
      },
    },
    fiber: options.active === false ? { state: 0 } : { state: 2 },
  };

  const editorEntry: ConfigEditorEntryLike = {
    id: 'include:compaction-config',
    options: {
      id: 'compaction-config',
      get config() {
        return storedConfig;
      },
    },
  };

  const editCalls: Array<Record<string, unknown>> = [];
  const editor: ConfigEditorLike = {
    entries: () => (options.missingEditorEntry ? [] : [editorEntry]),
    async edit(_entry, change) {
      if (options.editError !== undefined) throw options.editError;
      const next = change({ ...storedConfig }, { ...DEFAULT_COMPACTION_CONFIG });
      editCalls.push(next);
      storedConfig = next;
    },
  };

  const service = createCompactionConfigService({
    loader: () => ({
      entries: () => (options.missingLoaderEntry ? [] : [loaderEntry]),
    }),
    configEditor: () => (options.withEditor === false ? undefined : editor),
  });

  const { connection, routes, unregistered } = makeConnection();
  const off = registerCompactionConfigRoutes(connection, service);
  const route = routes[0];
  if (route === undefined) throw new Error('route not registered');

  const get = () => route.fetch(new Request(`http://127.0.0.1${COMPACTION_CONFIG_PATH}`));
  const post = (payload: unknown) =>
    route.fetch(
      new Request(`http://127.0.0.1${COMPACTION_CONFIG_PATH}`, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'content-type': 'application/json' },
      }),
    );

  return {
    route,
    get,
    post,
    off,
    unregistered,
    editCalls,
    getStoredConfig: () => storedConfig,
  };
}

describe('compaction-config 校验', () => {
  it('校验单个比例落在 (0, 1]', () => {
    expect(isValidRatio(0.4)).toBe(true);
    expect(isValidRatio(1)).toBe(true);
    expect(isValidRatio(0)).toBe(false);
    expect(isValidRatio(-0.1)).toBe(false);
    expect(isValidRatio(1.01)).toBe(false);
    expect(isValidRatio(Number.NaN)).toBe(false);
    expect(isValidRatio('0.4')).toBe(false);
  });

  it('校验阈值对并支持 reset 恢复默认', () => {
    expect(parseCompactionThresholds({ thresholdRatio: 0.6, retainRatio: 0.1 })).toEqual({
      thresholdRatio: 0.6,
      retainRatio: 0.1,
    });
    expect(parseCompactionThresholds({ reset: true })).toEqual(DEFAULT_COMPACTION_CONFIG);
    expect(parseCompactionThresholds({ thresholdRatio: 0.4, retainRatio: 0.4 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: 0.2, retainRatio: 0.3 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: 0, retainRatio: 0.05 })).toBeUndefined();
    expect(parseCompactionThresholds(null)).toBeUndefined();
  });
});

describe('compaction-config 路由与持久化', () => {
  it('GET 返回当前生效值、默认值与可写状态', async () => {
    const { route, get } = harness();
    expect(route.path).toBe(COMPACTION_CONFIG_PATH);
    expect(route.methods).toEqual(['GET', 'POST']);

    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      available: true,
      writable: true,
      config: { thresholdRatio: 0.4, retainRatio: 0.05 },
      defaults: { thresholdRatio: 0.4, retainRatio: 0.05 },
    });
  });

  it('POST 通过 configEditor 写入新值并保留既有无关字段', async () => {
    const { post, editCalls, getStoredConfig } = harness({
      initialConfig: { thresholdRatio: 0.4, retainRatio: 0.05, auto: true },
    });

    const response = await post({ thresholdRatio: 0.55, retainRatio: 0.1 });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      config: { thresholdRatio: number; retainRatio: number };
    };
    expect(body.ok).toBe(true);
    expect(body.config).toEqual({ thresholdRatio: 0.55, retainRatio: 0.1 });
    expect(editCalls).toEqual([{ thresholdRatio: 0.55, retainRatio: 0.1, auto: true }]);
    expect(getStoredConfig()).toEqual({ thresholdRatio: 0.55, retainRatio: 0.1, auto: true });
  });

  it('POST reset 恢复为默认值 0.4 / 0.05', async () => {
    const { post, getStoredConfig } = harness({
      initialConfig: { thresholdRatio: 0.7, retainRatio: 0.2 },
    });

    const response = await post({ reset: true });
    expect(response.status).toBe(200);
    expect(getStoredConfig()).toEqual({ thresholdRatio: 0.4, retainRatio: 0.05 });
  });

  it('非法参数返回 400 invalid-request 且不调用 configEditor', async () => {
    const { post, editCalls } = harness();
    const response = await post({ thresholdRatio: 0.3, retainRatio: 0.5 });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'invalid-request' });
    expect(editCalls).toHaveLength(0);
  });

  it('缺少 configEditor 或行未运行时返回只读并在 POST 时回答 409 unavailable', async () => {
    const readonly = harness({ withEditor: false });
    const getRes = await readonly.get();
    expect(await getRes.json()).toMatchObject({ ok: true, available: true, writable: false });
    const postRes = await readonly.post({ thresholdRatio: 0.6, retainRatio: 0.1 });
    expect(postRes.status).toBe(409);
    expect(await postRes.json()).toMatchObject({ ok: false, error: 'unavailable' });

    const inactive = harness({ disabled: true });
    const inactiveGet = await inactive.get();
    expect(await inactiveGet.json()).toMatchObject({ ok: true, available: false, writable: false });
    const inactivePost = await inactive.post({ thresholdRatio: 0.6, retainRatio: 0.1 });
    expect(inactivePost.status).toBe(409);
  });

  it('configEditor 抛出错误时返回 500 apply-failed，并支持路由卸载', async () => {
    const { post, off, unregistered } = harness({ editError: new Error('overridden') });
    const response = await post({ thresholdRatio: 0.6, retainRatio: 0.1 });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'apply-failed',
      message: 'overridden',
    });
    off();
    expect(unregistered()).toBe(1);
  });
});
