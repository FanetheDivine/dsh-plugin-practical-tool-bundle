/**
 * 右侧文件栏增强宿主功能行：注册字号配置读写路由、文本文件全量读写路由与文件操作路由。
 * 导出 name 与 apply；行停用时路由随 effect 卸载。
 */
import { type CompactionLoaderLike, readConfigEditor } from '../compaction-config.ts';
import {
  ROW_IDS,
  SIDEBAR_FILE_TOOLS_CONFIG_PATH,
  SIDEBAR_FILE_TOOLS_FILE_PATH,
  SIDEBAR_FILE_TOOLS_OPS_PATHS,
} from '../rows.ts';
import type { Context } from '../types.ts';
import { jsonResponse } from '../utils.ts';
import { createSidebarFileToolsConfigService } from './config.ts';
import {
  createSidebarFileIoService,
  type HostFsLike,
  type WorkspaceFilesScopeLike,
} from './file-io.ts';
import { createSidebarFileOpsService, type FileOpsFailure } from './file-ops.ts';

/** 功能行插件名，与 cordis.patch.yml 的 id 一致。 */
export const name = ROW_IDS.sidebarFileTools;

/** 宿主 `connection.fetch` 最小接口。 */
interface ConnectionLike {
  readonly fetch: {
    register(route: {
      path: string;
      methods: string[];
      requestBody: 'buffered';
      fetch: (request: Request) => Response | Promise<Response>;
    }): () => void;
  };
}

/** 带 `connection` 的宿主上下文。 */
type WebContext = Context & { readonly connection: ConnectionLike };

/** 安全解析 JSON 请求体。 */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** 读取宿主 loader 可选服务。 */
function readLoader(ctx: Context): CompactionLoaderLike | undefined {
  const loader = ctx.get('loader' as never) as CompactionLoaderLike | undefined;
  if (loader === undefined || typeof loader.entries !== 'function') return undefined;
  return loader;
}

/** 读取宿主 `fs` 可选服务。 */
function readHostFs(ctx: Context): HostFsLike | undefined {
  const fs = ctx.get('fs' as never) as HostFsLike | undefined;
  if (fs === undefined || typeof fs.resolve !== 'function' || typeof fs.writeText !== 'function') {
    return undefined;
  }
  return fs;
}

/** 读取宿主 `workspaceFiles` 可选服务。 */
function readWorkspaceFiles(ctx: Context): WorkspaceFilesScopeLike | undefined {
  const wf = ctx.get('workspaceFiles' as never) as WorkspaceFilesScopeLike | undefined;
  if (wf === undefined || typeof wf.scopeOf !== 'function') return undefined;
  return wf;
}

/**
 * 启用功能行时注册配置路由与文本文件读写路由。
 * @param ctx - 宿主上下文。
 * @param config - 当前行在 profile 中的初始配置。
 */
export function apply(ctx: Context, config?: unknown): void {
  const configService = createSidebarFileToolsConfigService({
    loader: () => readLoader(ctx),
    configEditor: () => readConfigEditor(ctx),
    initialConfig: config,
  });

  const fileIoService = createSidebarFileIoService({
    fs: () => readHostFs(ctx),
    workspaceFiles: () => readWorkspaceFiles(ctx),
  });

  const fileOpsService = createSidebarFileOpsService({
    workspaceFiles: () => readWorkspaceFiles(ctx),
  });

  /** 把文件操作服务结果转为 JSON HTTP 响应。 */
  const respondOps = <T extends { readonly ok: true }>(result: T | FileOpsFailure): Response => {
    if (!result.ok) {
      return jsonResponse(
        { ok: false, error: result.error, message: result.message },
        result.status,
      );
    }
    return jsonResponse(result);
  };

  ctx.inject(['connection'], (injected) => {
    const webCtx = injected as WebContext;

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_CONFIG_PATH,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: async (request) => {
            if (request.method === 'GET') {
              return jsonResponse({ ok: true, ...configService.snapshot() });
            }
            const payload = await readJson(request);
            const result = await configService.update(payload);
            if (!result.ok) {
              const status =
                result.error === 'invalid-request'
                  ? 400
                  : result.error === 'unavailable'
                    ? 503
                    : 500;
              return jsonResponse(result, status);
            }
            return jsonResponse({ ok: true, ...configService.snapshot() });
          },
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools config route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_FILE_PATH,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: async (request) => {
            if (request.method === 'GET') {
              const url = new URL(request.url, 'http://127.0.0.1');
              const sessionId = url.searchParams.get('sessionId') ?? undefined;
              const filePath = url.searchParams.get('path') ?? '';
              const result = await fileIoService.read(sessionId, filePath, request.signal);
              if (!result.ok) {
                return jsonResponse(
                  { ok: false, error: result.error, message: result.message },
                  result.status,
                );
              }
              return jsonResponse(result);
            }
            const payload = await readJson(request);
            const result = await fileIoService.write(payload, request.signal);
            if (!result.ok) {
              return jsonResponse(
                {
                  ok: false,
                  error: result.error,
                  message: result.message,
                  ...(result.currentVersion === undefined
                    ? {}
                    : { currentVersion: result.currentVersion }),
                },
                result.status,
              );
            }
            return jsonResponse(result);
          },
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools file route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.rename,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.rename(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops rename route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.create,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.create(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops create route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.delete,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.delete(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops delete route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.resolve,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.resolve(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops resolve route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.list,
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: async (request) => {
            const url = new URL(request.url, 'http://127.0.0.1');
            const sessionId = url.searchParams.get('sessionId') ?? undefined;
            const dirPath = url.searchParams.get('path') ?? '';
            return respondOps(await fileOpsService.list(sessionId, dirPath, request.signal));
          },
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops list route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.clipboard,
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: async () => jsonResponse(await fileOpsService.clipboard()),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops clipboard route',
    );

    webCtx.effect(
      () =>
        webCtx.connection.fetch.register({
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.paste,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.paste(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops paste route',
    );
  });
}
