// 右侧文件栏增强宿主服务与路由测试：任意路径文本读取、手动保存、冲突校验、旧配置兼容与路由卸载。

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Context as CordisContext, Service as CordisService } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it } from 'vitest';

import type {
  CompactionLoaderEntryLike,
  ConfigEditorEntryLike,
  ConfigEditorLike,
} from '../src/compaction-config.ts';
import { API_BASE, SIDEBAR_FILE_TOOLS_FILE_PATH } from '../src/rows.ts';
import {
  createSidebarFileIoService,
  type HostFsLike,
  parseFileWriteRequest,
} from '../src/sidebar-file-tools/file-io.ts';
import { apply, mountSidebarTerminalUtf8 } from '../src/sidebar-file-tools/index.ts';
import type { Context } from '../src/types.ts';
import { makeCtx } from './helpers.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建隔离临时目录并在测试后自动清理。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-sft-host-'));
  tempDirs.push(dir);
  return dir;
}

/** 构造带 connection、loader、configEditor、fs 与 workspaceFiles 的宿主上下文。 */
function makeHostHarness(
  options: {
    initialConfig?: Record<string, unknown>;
    withEditor?: boolean;
    workspaceRoot?: string;
    fs?: HostFsLike;
  } = {},
) {
  let storedConfig: Record<string, unknown> = { ...(options.initialConfig ?? {}) };
  const routes = new Map<
    string,
    { methods: string[]; fetch: (request: Request) => Response | Promise<Response> }
  >();
  let disposedRoutes = 0;

  const loaderEntry: CompactionLoaderEntryLike = {
    id: 'include:sidebar-file-tools',
    disabled: false,
    options: {
      id: 'sidebar-file-tools',
      get config() {
        return storedConfig;
      },
    },
    fiber: { state: 2 },
  };
  const editorEntry: ConfigEditorEntryLike = {
    id: 'include:sidebar-file-tools',
    options: {
      id: 'sidebar-file-tools',
      get config() {
        return storedConfig;
      },
    },
  };
  const configEditor: ConfigEditorLike = {
    entries: () => [editorEntry],
    async edit(_entry, change) {
      storedConfig = change({ ...storedConfig }, {});
    },
  };

  const base = makeCtx();
  const services: Record<string, unknown> = {
    loader: { entries: () => [loaderEntry] },
    configEditor: options.withEditor === false ? undefined : configEditor,
    fs: options.fs,
    workspaceFiles:
      options.workspaceRoot === undefined
        ? undefined
        : {
            async scopeOf(sessionId: string) {
              return sessionId === 'sess-1'
                ? {
                    sessionId,
                    roots: [{ host: { kind: 'local' as const }, rootDir: options.workspaceRoot! }],
                  }
                : undefined;
            },
          },
  };

  const connection = {
    fetch: {
      register(route: {
        path: string;
        methods: string[];
        requestBody: 'buffered';
        fetch: (request: Request) => Response | Promise<Response>;
      }) {
        routes.set(route.path, route);
        return () => {
          routes.delete(route.path);
          disposedRoutes += 1;
        };
      },
    },
  };

  const ctx = Object.assign(base, {
    get(key: string) {
      return services[key];
    },
    inject(_deps: string[], cb: (scope: unknown) => void) {
      cb(Object.assign(base, { connection }));
    },
  }) as unknown as Context & { _dispose: () => void };

  return {
    ctx,
    routes,
    getStoredConfig: () => storedConfig,
    disposedRoutes: () => disposedRoutes,
  };
}

describe('sidebar-file-tools 配置项移除与旧配置兼容', () => {
  it('不再注册独立字号配置路由，且在旧 profile 残留 config.fontSize 时正常激活', () => {
    const { ctx, routes } = makeHostHarness({
      withEditor: false,
      initialConfig: { fontSize: 16 },
    });
    expect(() => apply(ctx, { fontSize: 16 })).not.toThrow();
    expect(routes.has(`${API_BASE}/sidebar-file-tools/config`)).toBe(false);
    expect(routes.has(SIDEBAR_FILE_TOOLS_FILE_PATH)).toBe(true);
  });
});

describe('sidebar-file-tools 文本文件读写与冲突保护', () => {
  it('校验保存请求载荷结构', () => {
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 'x: 1' })).toEqual({
      sessionId: undefined,
      path: 'a.yaml',
      content: 'x: 1',
      expectedVersion: undefined,
      force: undefined,
    });
    expect(parseFileWriteRequest({ path: '', content: 'x' })).toBeUndefined();
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 123 })).toBeUndefined();
  });

  it('支持工作区内相对路径与工作区外绝对路径读取、手动保存及 409 冲突保护', async () => {
    const workspaceDir = await createTempDir();
    const outsideDir = await createTempDir();
    const insideFile = path.join(workspaceDir, 'config.yaml');
    const outsideFile = path.join(outsideDir, 'notes.txt');
    await writeFile(insideFile, 'mode: dev\n', 'utf8');
    await writeFile(outsideFile, 'outside-v1\n', 'utf8');

    const { ctx, routes, disposedRoutes } = makeHostHarness({ workspaceRoot: workspaceDir });
    apply(ctx);
    const route = routes.get(SIDEBAR_FILE_TOOLS_FILE_PATH)!;

    // 1. 读取工作区内相对路径
    const readInsideRes = await route.fetch(
      new Request(
        `http://127.0.0.1/file?sessionId=sess-1&path=${encodeURIComponent('config.yaml')}`,
        { method: 'GET' },
      ),
    );
    expect(readInsideRes.status).toBe(200);
    const readInside = (await readInsideRes.json()) as {
      ok: true;
      text: string;
      version: string;
      absolutePath: string;
    };
    expect(readInside.text).toBe('mode: dev\n');
    expect(readInside.absolutePath).toBe(insideFile);

    // 2. 带正确 expectedVersion 保存成功
    const saveRes = await route.fetch(
      new Request('http://127.0.0.1/file', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'sess-1',
          path: 'config.yaml',
          content: 'mode: prod\n',
          expectedVersion: readInside.version,
        }),
      }),
    );
    expect(saveRes.status).toBe(200);
    expect(await readFile(insideFile, 'utf8')).toBe('mode: prod\n');

    // 3. 携带过期版本保存触发 409 冲突
    const conflictRes = await route.fetch(
      new Request('http://127.0.0.1/file', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'sess-1',
          path: 'config.yaml',
          content: 'mode: stale\n',
          expectedVersion: readInside.version,
        }),
      }),
    );
    expect(conflictRes.status).toBe(409);
    const conflictBody = (await conflictRes.json()) as {
      ok: false;
      error: string;
      currentVersion?: string;
    };
    expect(conflictBody.error).toBe('conflict');
    expect(conflictBody.currentVersion).toBeTruthy();
    expect(await readFile(insideFile, 'utf8')).toBe('mode: prod\n');

    // 4. force: true 覆盖保存成功
    const forceRes = await route.fetch(
      new Request('http://127.0.0.1/file', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'sess-1',
          path: 'config.yaml',
          content: 'mode: forced\n',
          expectedVersion: readInside.version,
          force: true,
        }),
      }),
    );
    expect(forceRes.status).toBe(200);
    expect(await readFile(insideFile, 'utf8')).toBe('mode: forced\n');

    // 5. 工作区外绝对路径同样允许读取与保存
    const readOutRes = await route.fetch(
      new Request(
        `http://127.0.0.1/file?sessionId=sess-1&path=${encodeURIComponent(outsideFile)}`,
        { method: 'GET' },
      ),
    );
    expect(readOutRes.status).toBe(200);
    const readOut = (await readOutRes.json()) as { version: string; text: string };
    expect(readOut.text).toBe('outside-v1\n');

    const saveOutRes = await route.fetch(
      new Request('http://127.0.0.1/file', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'sess-1',
          path: outsideFile,
          content: 'outside-v2\n',
          expectedVersion: readOut.version,
        }),
      }),
    );
    expect(saveOutRes.status).toBe(200);
    expect(await readFile(outsideFile, 'utf8')).toBe('outside-v2\n');

    // 6. 停用行后路由全部卸载（file + 8 条 ops 路由）
    ctx._dispose();
    expect(disposedRoutes()).toBe(9);
    expect(routes.size).toBe(0);
  });

  it('拒绝二进制、目录、不存在与超限文本文件', async () => {
    const dir = await createTempDir();
    const binFile = path.join(dir, 'bin.dat');
    const bigFile = path.join(dir, 'big.txt');
    await writeFile(binFile, Buffer.from([0x61, 0x00, 0x62]));
    await writeFile(bigFile, 'a'.repeat(128), 'utf8');

    const io = createSidebarFileIoService({
      fs: () => undefined,
      workspaceFiles: () => undefined,
      maxBytes: 64,
    });

    const binRes = await io.read(undefined, binFile);
    expect(binRes.ok).toBe(false);
    if (!binRes.ok) expect(binRes.status).toBe(415);

    const dirRes = await io.read(undefined, dir);
    expect(dirRes.ok).toBe(false);
    if (!dirRes.ok) expect(dirRes.status).toBe(422);

    const missingRes = await io.read(undefined, path.join(dir, 'nope.txt'));
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) expect(missingRes.status).toBe(404);

    const bigRes = await io.read(undefined, bigFile);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.status).toBe(413);

    const bigWrite = await io.write({ path: bigFile, content: 'b'.repeat(100) });
    expect(bigWrite.ok).toBe(false);
    if (!bigWrite.ok) expect(bigWrite.status).toBe(413);
  });

  it('仅从 WorkspaceFileScope.roots 的 local 绑定提取工作区根，忽略远程 exec-host 绑定', async () => {
    const dir = await createTempDir();
    const targetFile = path.join(dir, 'local.txt');
    await writeFile(targetFile, 'hello', 'utf8');

    const resolveCalls: Array<string | undefined> = [];
    const writeRoots: Array<string | undefined> = [];
    const fakeFs: HostFsLike = {
      async resolve(targetPath, opts) {
        resolveCalls.push(opts?.cwd);
        const resolved = path.isAbsolute(targetPath) ? targetPath : path.join(dir, targetPath);
        return { targetKey: resolved, displayPath: resolved };
      },
      processPath: (t) => t.targetKey,
      async stat() {
        return { version: 'v1', type: 'file', size: 5 };
      },
      async readText() {
        return 'hello';
      },
      async writeText(_target, _content, _expected, _signal, policy) {
        writeRoots.push(policy?.workspaceRoot);
        return { version: 'v2' };
      },
    };

    const localRoot = path.join(dir, 'ws-local');
    const ioLocal = createSidebarFileIoService({
      fs: () => fakeFs,
      workspaceFiles: () => ({
        async scopeOf(sessionId) {
          return {
            sessionId,
            roots: [
              { host: { kind: 'exec-host', id: 'ssh-1' }, rootDir: '/remote/ws' },
              { host: { kind: 'local' }, rootDir: localRoot },
            ],
          };
        },
      }),
    });
    await ioLocal.read('s1', 'local.txt');
    await ioLocal.write({ sessionId: 's1', path: targetFile, content: 'v2' });
    expect(resolveCalls).toEqual([localRoot, localRoot]);
    expect(writeRoots).toEqual([localRoot]);

    resolveCalls.length = 0;
    writeRoots.length = 0;
    const ioRemoteOnly = createSidebarFileIoService({
      fs: () => fakeFs,
      workspaceFiles: () => ({
        async scopeOf(sessionId) {
          return {
            sessionId,
            roots: [{ host: { kind: 'exec-host', id: 'ssh-1' }, rootDir: '/remote/ws' }],
          };
        },
      }),
    });
    await ioRemoteOnly.read('s1', targetFile);
    await ioRemoteOnly.write({ sessionId: 's1', path: targetFile, content: 'v3' });
    expect(resolveCalls).toEqual([undefined, undefined]);
    expect(writeRoots).toEqual([path.dirname(targetFile)]);
  });

  it('在 Windows 宿主挂载 subprocess.spawnTerminal UTF-8 桥接并在卸载时还原', () => {
    const base = makeCtx();
    const calls: Array<Record<string, string | undefined> | undefined> = [];
    const subprocess = {
      spawnTerminal(spec: { readonly env?: Record<string, string | undefined> }) {
        calls.push(spec.env);
        return { pid: 100 };
      },
    };
    const original = subprocess.spawnTerminal;
    const ctx = Object.assign(base, {
      inject(deps: string[], cb: (scope: unknown) => void) {
        if (deps.includes('subprocess')) cb(Object.assign(base, { subprocess }));
      },
    }) as unknown as Context & { _dispose: () => void };

    mountSidebarTerminalUtf8(ctx, { platform: 'win32', baseEnv: {} });
    expect(subprocess.spawnTerminal).not.toBe(original);

    subprocess.spawnTerminal({ env: { DSH_SESSION_ID: 's1' } });
    subprocess.spawnTerminal({ env: { LANG: 'zh_CN.UTF-8' } });
    expect(calls).toEqual([{ DSH_SESSION_ID: 's1', LANG: 'C.UTF-8' }, { LANG: 'zh_CN.UTF-8' }]);

    ctx._dispose();
    expect(subprocess.spawnTerminal).toBe(original);

    subprocess.spawnTerminal({ env: { DSH_SESSION_ID: 's2' } });
    expect(calls[2]).toEqual({ DSH_SESSION_ID: 's2' });
  });

  it('在真实 Cordis Service Proxy 环境下挂载并在 fiber.dispose() 时完整还原 spawnTerminal', async () => {
    const calls: Array<Record<string, string | undefined> | undefined> = [];
    class FakeSubprocessService extends CordisService {
      constructor(ctx: CordisContext) {
        super(ctx, 'subprocess');
      }
      spawnTerminal(spec: { readonly env?: Record<string, string | undefined> }) {
        calls.push(spec.env);
        return { pid: 200 };
      }
    }

    const root = new CordisContext();
    root.plugin(FakeSubprocessService);
    const fiber = root.plugin((pluginCtx) => {
      mountSidebarTerminalUtf8(pluginCtx as unknown as Context, {
        platform: 'win32',
        baseEnv: {},
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    const service = root.get('subprocess' as never) as {
      spawnTerminal(spec: { readonly env?: Record<string, string | undefined> }): unknown;
    };
    service.spawnTerminal({ env: { DSH_SESSION_ID: 'cordis-1' } });
    expect(calls[0]).toEqual({ DSH_SESSION_ID: 'cordis-1', LANG: 'C.UTF-8' });

    await fiber.dispose();
    service.spawnTerminal({ env: { DSH_SESSION_ID: 'cordis-2' } });
    expect(calls[1]).toEqual({ DSH_SESSION_ID: 'cordis-2' });
  });
});
