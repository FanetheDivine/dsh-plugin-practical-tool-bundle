/**
 * 会话当前目录读取：
 * 按宿主 `sessionDirectory` 同口径优先读取 `workingDirectory` 投影，缺失时回退会话初始 `cwd`。
 */
import type { HostServicesLike } from './hover-mention.ts';

/** 会话列表快照的最小视图，包含初始目录与投影值。 */
export interface SessionDirectoryStateLike {
  readonly byId?: Readonly<
    Record<
      string,
      | {
          readonly cwd?: string;
          readonly projectionValues?: Readonly<Record<string, unknown>>;
        }
      | undefined
    >
  >;
  readonly projectionsBySession?: Readonly<
    Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>
  >;
}

/** 会话服务最小视图，包含实时绑定与会话列表快照。 */
interface SessionsServiceLike {
  readonly binding?: (sessionId: string) => unknown;
  readonly list?: { readonly getSnapshot?: () => unknown };
  readonly getSnapshot?: () => unknown;
}

/** 非空字符串读取助手。 */
function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** 从投影值对象读取指定字段的非空字符串。 */
function projectionString(values: unknown, key: string): string | undefined {
  if (typeof values !== 'object' || values === null) return undefined;
  return nonEmptyString((values as Record<string, unknown>)[key]);
}

/** 从会话列表快照选择当前目录：`workingDirectory` 投影优先，初始 `cwd` 回退。 */
export function selectSessionDirectory(
  state: unknown,
  sessionId: string | undefined,
): string | undefined {
  if (sessionId === undefined || sessionId.trim() === '') return undefined;
  if (typeof state !== 'object' || state === null) return undefined;
  const snapshot = state as SessionDirectoryStateLike;
  const projected = projectionString(
    snapshot.projectionsBySession?.[sessionId]?.values,
    'workingDirectory',
  );
  if (projected !== undefined) return projected;
  const row = snapshot.byId?.[sessionId];
  const rowProjected = projectionString(row?.projectionValues, 'workingDirectory');
  if (rowProjected !== undefined) return rowProjected;
  return nonEmptyString(row?.cwd);
}

/** 读取会话绑定上的实时 `workingDirectory` 投影。 */
function liveWorkingDirectory(
  sessions: SessionsServiceLike,
  sessionId: string,
): string | undefined {
  if (typeof sessions.binding !== 'function') return undefined;
  const binding = sessions.binding(sessionId);
  if (typeof binding !== 'object' || binding === null) return undefined;
  const session = (binding as { readonly session?: unknown }).session;
  if (typeof session !== 'object' || session === null) return undefined;
  const projections = (session as { readonly projections?: unknown }).projections;
  if (typeof projections !== 'object' || projections === null) return undefined;
  const faceOf = (projections as { readonly faceOf?: unknown }).faceOf;
  if (typeof faceOf !== 'function') return undefined;
  const face = (faceOf as (name: string) => unknown).call(projections, 'workingDirectory');
  if (typeof face !== 'object' || face === null) return undefined;
  const getSnapshot = (face as { readonly getSnapshot?: unknown }).getSnapshot;
  if (typeof getSnapshot !== 'function') return undefined;
  return nonEmptyString((getSnapshot as () => unknown).call(face));
}

/** 从宿主 `sessions` 服务读取会话当前目录，优先实时投影，其次列表投影与初始目录。 */
export function readSessionDirectory(
  sessions: unknown,
  sessionId: string | undefined,
): string | undefined {
  if (sessionId === undefined || sessionId.trim() === '') return undefined;
  if (typeof sessions !== 'object' || sessions === null) return undefined;
  const service = sessions as SessionsServiceLike;
  try {
    const live = liveWorkingDirectory(service, sessionId);
    if (live !== undefined) return live;
  } catch {
    // 绑定投影不可读时回退列表快照
  }
  try {
    const source = service.list ?? service;
    if (typeof source.getSnapshot !== 'function') return undefined;
    return selectSessionDirectory(source.getSnapshot(), sessionId);
  } catch {
    return undefined;
  }
}

/** 从宿主服务容器读取指定会话的当前目录。 */
export function readHostSessionDirectory(
  host: HostServicesLike | undefined,
  sessionId: string | undefined,
): string | undefined {
  if (host === undefined || sessionId === undefined || sessionId.trim() === '') return undefined;
  try {
    return readSessionDirectory(host.get('sessions'), sessionId);
  } catch {
    return undefined;
  }
}
