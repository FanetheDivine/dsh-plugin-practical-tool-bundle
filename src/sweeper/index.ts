/**
 * 清理会话行：前置活动检测跳过运行中与打开中会话，直接调用宿主 `workspaceRegistry.deleteSession` 永久删除会话与后代。
 * 导出 name、apply 与 createSweepHandler。
 */
import { SWEEP_PATH } from '../rows.ts';
import type { Context } from '../types.ts';
import { isRecord, jsonResponse } from '../utils.ts';

/** 插件名，也是 profile 中该行的 id。 */
export const name = 'session-sweeper';

/** 会话 id 格式校验。 */
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** 一次请求最多接受的 id 数。 */
const MAX_IDS = 5000;

/** Workspace registry 的最小结构：直接删除一个会话并列出全部已归档 id。 */
interface WorkspaceRegistryLike {
  deleteSession(id: string): Promise<readonly string[]>;
  readonly archivedSessionIds: Iterable<string>;
}

/** 路由注册所需的 connection 服务最小结构。 */
interface SweepConnection {
  fetch: {
    register(options: {
      path: string;
      methods: readonly string[];
      requestBody: 'buffered';
      fetch(request: Request): Promise<Response>;
    }): () => void;
  };
}

/** 带 connection 服务的宿主上下文。 */
type ConnectionContext = Context & { connection: SweepConnection };

/** 带 waterfall 方法的宿主上下文。 */
type WaterfallContext = Context & {
  waterfall?: (
    event: string,
    arg: { readonly sessionId: string },
    fallback: () => Promise<readonly unknown[]>,
  ) => Promise<readonly unknown[]>;
};

/** 读取 Workspace registry；服务缺失或不支持 deleteSession 时返回 undefined。 */
function registryOf(ctx: Context): WorkspaceRegistryLike | undefined {
  const registry = ctx.get('workspaceRegistry') as Partial<WorkspaceRegistryLike> | undefined;
  if (registry === undefined || typeof registry.deleteSession !== 'function') return undefined;
  return registry as WorkspaceRegistryLike;
}

/** 查询会话当前是否仍有运行中的活动项。 */
async function readSessionActivity(ctx: Context, sessionId: string): Promise<readonly unknown[]> {
  const waterfall = (ctx as WaterfallContext).waterfall;
  if (typeof waterfall !== 'function') return [];
  return await waterfall.call(ctx, 'workspace/session-activity', { sessionId }, () =>
    Promise.resolve([]),
  );
}

/** 读取错误对象上的一个字段。 */
function errorField(error: unknown, key: string): unknown {
  return isRecord(error) ? error[key] : undefined;
}

/**
 * 创建一个处理清理请求的函数。
 * @param ctx - 宿主上下文，按需读取 Workspace registry 与 `workspace/session-activity` 瀑布。
 * @returns 处理 buffered POST 请求的函数。
 */
export function createSweepHandler(ctx: Context): (request: Request) => Promise<Response> {
  return async (request) => {
    const payload: unknown = await request.json().catch(() => null);
    const body = isRecord(payload) ? payload : null;
    const rawIds = body?.ids;
    if (!Array.isArray(rawIds)) {
      return jsonResponse({ ok: false, error: 'body must be {"ids": ["<session id>", ...]}' }, 400);
    }
    const registry = registryOf(ctx);
    if (registry === undefined) {
      return jsonResponse(
        { ok: false, error: 'the Workspace registry is not up; nothing was swept' },
        503,
      );
    }

    const ids = rawIds as unknown[];
    const rawKeep = body?.keepIds;
    const keep = new Set<string>(
      Array.isArray(rawKeep)
        ? (rawKeep as unknown[]).filter((id): id is string => typeof id === 'string')
        : [],
    );
    const reasons: Record<string, string> = {};
    const skipped = new Set<string>();
    const deferred = new Set<string>();
    const failed = new Set<string>();
    const candidates = new Set<string>();

    for (const raw of ids.slice(0, MAX_IDS)) {
      const id = typeof raw === 'string' ? raw : '';
      if (!SESSION_ID.test(id) || id.includes('..')) {
        failed.add(typeof raw === 'string' ? raw : String(raw));
      } else {
        candidates.add(id);
      }
    }
    for (const rawId of registry.archivedSessionIds) {
      const id = String(rawId);
      if (SESSION_ID.test(id) && !id.includes('..')) candidates.add(id);
    }

    const deleted: string[] = [];
    const removedInBatch = new Set<string>();
    for (const id of candidates) {
      if (keep.has(id)) {
        skipped.add(id);
        reasons[id] = 'kept: shown in the main view';
        continue;
      }
      if (removedInBatch.has(id)) continue;

      const activity = await readSessionActivity(ctx, id);
      if (activity.length > 0) {
        skipped.add(id);
        reasons[id] = `active: ${JSON.stringify(activity)}`;
        continue;
      }

      try {
        const removed = await registry.deleteSession(id);
        deleted.push(id);
        removedInBatch.add(id);
        if (Array.isArray(removed)) {
          for (const gone of removed) removedInBatch.add(String(gone));
        }
      } catch (error) {
        const errorName = errorField(error, 'name');
        const errorCode = errorField(error, 'code');
        if (errorName === 'WorkspaceUnknownSessionError') continue;
        if (errorName === 'WorkspaceSessionDeleteOriginError') {
          skipped.add(id);
          reasons[id] = `subagent: ${String(errorField(error, 'message') ?? 'parent retained')}`;
          continue;
        }
        if (errorName === 'SessionAlreadyOwnedError' || errorCode === 'session/already-owned') {
          deferred.add(id);
          reasons[id] =
            `locked: ${String(errorField(error, 'message') ?? 'held by another process')}`;
          continue;
        }
        failed.add(id);
        reasons[id] = `failed: ${String(errorName)}: ${String(errorField(error, 'message'))}`;
      }
    }

    return jsonResponse({
      ok: true,
      deleted: deleted.length,
      skipped: skipped.size,
      deferred: deferred.size,
      failed: failed.size,
      reasons,
      deletedIds: deleted,
      skippedIds: [...skipped],
      deferredIds: [...deferred],
      failedIds: [...failed],
    });
  };
}

/** 处理清理请求。 */
function sweep(ctx: Context, request: Request): Promise<Response> {
  return createSweepHandler(ctx)(request);
}

/**
 * 插件启用时注册清理路由。
 * 路由每次请求时读取 registry，行开关无需重启。
 */
export function apply(ctx: Context): void {
  ctx.inject(['connection'], (webCtx) => {
    const connectionCtx = webCtx as ConnectionContext;
    webCtx.effect(
      () =>
        connectionCtx.connection.fetch.register({
          path: SWEEP_PATH,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: (request) => sweep(webCtx, request),
        }),
      'dsh-plugin-practical-tool-bundle: sweep route',
    );
  });
}
