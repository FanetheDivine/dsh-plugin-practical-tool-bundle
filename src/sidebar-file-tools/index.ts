/**
 * 右侧文件栏增强宿主功能行：注册文本文件全量读写路由与文件操作路由。
 * 导出 name 与 apply；行停用时路由随 effect 卸载。
 */
import { installTerminalUtf8Bridge, type TerminalUtf8BridgeOptions } from '../git-bash-utf8.ts';
import { ROW_IDS, SIDEBAR_FILE_TOOLS_FILE_PATH, SIDEBAR_FILE_TOOLS_OPS_PATHS } from '../rows.ts';
import type { Context } from '../types.ts';
import { jsonResponse } from '../utils.ts';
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
 * 注入宿主 `subprocess` 服务并挂载 Windows 终端 `LANG=C.UTF-8` 桥接。
 * @param ctx - 宿主上下文。
 * @param options - 可选平台与基础环境覆盖（用于单元测试）。
 */
export function mountSidebarTerminalUtf8(
  ctx: Context,
  options: TerminalUtf8BridgeOptions = {},
): void {
  ctx.inject(['subprocess'], (injected) => {
    const subCtx = injected as Context & { readonly subprocess?: unknown };
    const rawSubprocess =
      (typeof subCtx.get === 'function' ? subCtx.get('subprocess' as never) : undefined) ??
      subCtx.subprocess;
    if (rawSubprocess === undefined) return;
    subCtx.effect(
      () => installTerminalUtf8Bridge(rawSubprocess, options),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools terminal utf8 bridge',
    );
  });
}

/**
 * 启用功能行时注册文本文件读写、文件操作路由与终端 UTF-8 桥接。
 * @param ctx - 宿主上下文。
 * @param _config - 保留参数以兼容旧 profile 行配置（如残留字段），运行时忽略。
 */
export function apply(ctx: Context, _config?: unknown): void {
  mountSidebarTerminalUtf8(ctx);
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
          path: SIDEBAR_FILE_TOOLS_OPS_PATHS.search,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) =>
            respondOps(await fileOpsService.search(await readJson(request), request.signal)),
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools ops search route',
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
