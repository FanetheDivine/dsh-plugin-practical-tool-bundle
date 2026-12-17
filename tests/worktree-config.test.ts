// Worktree 目录配置服务与路由测试：路径校验、默认 worktrees 自动同步、configEditor 持久化与边界处理。
import { describe, expect, it } from 'vitest';

import type {
  CompactionConnectionLike,
  CompactionLoaderEntryLike,
  ConfigEditorEntryLike,
  ConfigEditorLike,
} from '../src/compaction-config.ts';
import {
  createWorktreeConfigService,
  DEFAULT_WORKTREE_CONFIG,
  DEFAULT_WORKTREE_DIRECTORY,
  isValidWorktreeDirectory,
  parseWorktreeConfigUpdate,
  readWorktreeFromOfficialConfig,
  registerWorktreeConfigRoutes,
  WORKTREE_PACKAGE_NAME,
} from '../src/official-features/worktree-config.ts';
import { ROW_IDS, WORKTREE_CONFIG_PATH } from '../src/rows.ts';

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

/** 构造包含 official-features 与宿主 worktree 行的测试装置。 */
function harness(
  options: {
    officialActive?: boolean;
    officialDisabled?: boolean;
    withHostWorktree?: boolean;
    hostWorktreeActive?: boolean;
    hostInitialConfig?: Record<string, unknown>;
    officialInitialConfig?: Record<string, unknown>;
    withEditor?: boolean;
    editError?: unknown;
  } = {},
) {
  let hostConfig: Record<string, unknown> = { ...(options.hostInitialConfig ?? {}) };
  let officialConfig: Record<string, unknown> = {
    ...(options.officialInitialConfig ?? { worktree: { directory: DEFAULT_WORKTREE_DIRECTORY } }),
  };

  const officialLoaderEntry: CompactionLoaderEntryLike = {
    id: `include:${ROW_IDS.officialFeatures}`,
    disabled: options.officialDisabled ?? false,
    options: {
      id: ROW_IDS.officialFeatures,
      get config() {
        return officialConfig;
      },
    },
    fiber: options.officialActive === false ? { state: 0 } : { state: 2 },
  };

  const worktreeLoaderEntry: CompactionLoaderEntryLike = {
    id: 'include:worktree',
    disabled: options.hostWorktreeActive === false,
    options: {
      id: 'worktree',
      name: WORKTREE_PACKAGE_NAME,
      get config() {
        return hostConfig;
      },
    },
    fiber: options.hostWorktreeActive === false ? { state: 0 } : { state: 2 },
  };

  const officialEditorEntry: ConfigEditorEntryLike = {
    id: `include:${ROW_IDS.officialFeatures}`,
    options: {
      id: ROW_IDS.officialFeatures,
      get config() {
        return officialConfig;
      },
    },
  };

  const worktreeEditorEntry: ConfigEditorEntryLike = {
    id: 'include:worktree',
    options: {
      id: 'worktree',
      name: WORKTREE_PACKAGE_NAME,
      get config() {
        return hostConfig;
      },
    },
  };

  const editCalls: Array<{ target: string; next: Record<string, unknown> }> = [];
  const editor: ConfigEditorLike = {
    entries: () =>
      options.withHostWorktree === false
        ? [officialEditorEntry]
        : [worktreeEditorEntry, officialEditorEntry],
    async edit(entry, change) {
      if (options.editError !== undefined) throw options.editError;
      if (entry === worktreeEditorEntry) {
        const next = change({ ...hostConfig }, {});
        editCalls.push({ target: 'worktree', next });
        hostConfig = next;
      } else {
        const next = change({ ...officialConfig }, {});
        editCalls.push({ target: 'official-features', next });
        officialConfig = next;
      }
    },
  };

  const loaderEntries =
    options.withHostWorktree === false
      ? [officialLoaderEntry]
      : [officialLoaderEntry, worktreeLoaderEntry];

  const service = createWorktreeConfigService({
    loader: () => ({ entries: () => loaderEntries }),
    configEditor: () => (options.withEditor === false ? undefined : editor),
    initialConfig: officialConfig,
  });

  const { connection, routes, unregistered } = makeConnection();
  const off = registerWorktreeConfigRoutes(connection, service);
  const route = routes[0];
  if (route === undefined) throw new Error('route not registered');

  const get = () => route.fetch(new Request(`http://127.0.0.1${WORKTREE_CONFIG_PATH}`));
  const post = (payload: unknown) =>
    route.fetch(
      new Request(`http://127.0.0.1${WORKTREE_CONFIG_PATH}`, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'content-type': 'application/json' },
      }),
    );

  return {
    route,
    service,
    get,
    post,
    off,
    unregistered,
    editCalls,
    getHostConfig: () => hostConfig,
    getOfficialConfig: () => officialConfig,
  };
}

describe('worktree-config 目录校验', () => {
  it('接受合法相对路径并拒绝绝对路径、穿越与非法分隔符', () => {
    expect(isValidWorktreeDirectory('worktrees')).toBe(true);
    expect(isValidWorktreeDirectory('.agents/worktrees')).toBe(true);
    expect(isValidWorktreeDirectory('nested/pool/wt')).toBe(true);
    expect(isValidWorktreeDirectory('')).toBe(false);
    expect(isValidWorktreeDirectory('/abs/path')).toBe(false);
    expect(isValidWorktreeDirectory('a//b')).toBe(false);
    expect(isValidWorktreeDirectory('a/./b')).toBe(false);
    expect(isValidWorktreeDirectory('../escape')).toBe(false);
    expect(isValidWorktreeDirectory('a\\b')).toBe(false);
    expect(isValidWorktreeDirectory('C:worktrees')).toBe(false);
    expect(isValidWorktreeDirectory(123)).toBe(false);
  });

  it('解析更新载荷时自动裁剪首尾空白并提取默认配置', () => {
    expect(parseWorktreeConfigUpdate({ directory: '  custom/wt  ' })).toEqual({
      directory: 'custom/wt',
    });
    expect(parseWorktreeConfigUpdate({ directory: '   ' })).toBeUndefined();
    expect(parseWorktreeConfigUpdate({ directory: '../bad' })).toBeUndefined();
    expect(parseWorktreeConfigUpdate(null)).toBeUndefined();
    expect(readWorktreeFromOfficialConfig(undefined)).toEqual(DEFAULT_WORKTREE_CONFIG);
    expect(readWorktreeFromOfficialConfig({ worktree: { directory: 'wt' } })).toEqual({
      directory: 'wt',
    });
  });
});

describe('worktree-config 路由、默认同步与持久化', () => {
  it('默认返回 directory 为 worktrees，而非 .agents/worktrees', async () => {
    const { route, get } = harness();
    expect(route.path).toBe(WORKTREE_CONFIG_PATH);
    expect(route.methods).toEqual(['GET', 'POST']);

    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      available: true,
      hostRowActive: true,
      writable: true,
      config: { directory: 'worktrees' },
      defaults: { directory: 'worktrees' },
    });
  });

  it('ensureDefaultApplied 在宿主 worktree 行未显式配置目录时写入 worktrees，不覆盖已有自定义目录', async () => {
    const emptyHost = harness({ hostInitialConfig: {} });
    expect(await emptyHost.service.ensureDefaultApplied()).toBe(true);
    expect(emptyHost.getHostConfig()).toEqual({ directory: 'worktrees' });
    // 第二次调用因已有目录不再重复写入
    expect(await emptyHost.service.ensureDefaultApplied()).toBe(false);

    const customizedHost = harness({ hostInitialConfig: { directory: 'my-wt' } });
    expect(await customizedHost.service.ensureDefaultApplied()).toBe(false);
    expect(customizedHost.getHostConfig()).toEqual({ directory: 'my-wt' });
  });

  it('POST 同时持久化到宿主 worktree 行与 official-features 行并保留无关字段', async () => {
    const { post, getHostConfig, getOfficialConfig } = harness({
      hostInitialConfig: { namePrefix: 'dsh-' },
      officialInitialConfig: {
        compaction: { thresholdRatio: 0.4, retainRatio: 0.05 },
        worktree: { directory: 'worktrees' },
      },
    });

    const response = await post({ directory: 'dev/worktrees' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      config: { directory: 'dev/worktrees' },
    });
    expect(getHostConfig()).toEqual({ namePrefix: 'dsh-', directory: 'dev/worktrees' });
    expect(getOfficialConfig()).toEqual({
      compaction: { thresholdRatio: 0.4, retainRatio: 0.05 },
      worktree: { directory: 'dev/worktrees' },
    });
  });

  it('宿主未启用 worktree 行时仍可保存到 official-features 配置并报告 hostRowActive: false', async () => {
    const { get, post, getOfficialConfig } = harness({ withHostWorktree: false });
    const getBody = (await (await get()).json()) as {
      hostRowActive: boolean;
      writable: boolean;
      config: { directory: string };
    };
    expect(getBody.hostRowActive).toBe(false);
    expect(getBody.writable).toBe(true);
    expect(getBody.config.directory).toBe('worktrees');

    const postRes = await post({ directory: 'custom-wt' });
    expect(postRes.status).toBe(200);
    expect(getOfficialConfig()).toEqual({ worktree: { directory: 'custom-wt' } });
  });

  it('非法路径返回 400，只读环境返回 409，写入失败返回 500 并支持卸载', async () => {
    const invalid = harness();
    expect((await invalid.post({ directory: '../escape' })).status).toBe(400);
    expect(invalid.editCalls).toHaveLength(0);

    const readonly = harness({ withEditor: false });
    expect((await readonly.post({ directory: 'wt' })).status).toBe(409);

    const failing = harness({ editError: new Error('locked') });
    const failRes = await failing.post({ directory: 'wt' });
    expect(failRes.status).toBe(500);
    expect(await failRes.json()).toMatchObject({
      ok: false,
      error: 'apply-failed',
      message: 'locked',
    });

    failing.off();
    expect(failing.unregistered()).toBe(1);
  });
});
