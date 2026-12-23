/**
 * 右侧文件栏增强前端文件操作 API 客户端、错误文案映射与文件树刷新事件通道。
 */
import { SIDEBAR_FILE_TOOLS_OPS_PATHS } from '../../rows.ts';
import type { PracticalToolKey } from '../locales.ts';

/** 去掉前导斜杠以自动兼容带部署前缀的相对接口路径。 */
function relApi(absoluteApiPath: string): string {
  return absoluteApiPath.replace(/^\//, '');
}

const OPS_API = {
  rename: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.rename),
  create: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.create),
  delete: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.delete),
  resolve: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.resolve),
  list: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.list),
  search: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.search),
  clipboard: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.clipboard),
  paste: relApi(SIDEBAR_FILE_TOOLS_OPS_PATHS.paste),
} as const;

/** API 失败结构。 */
export interface OpsApiError {
  readonly ok: false;
  readonly error: string;
  readonly message: string;
}

/** 重命名成功响应。 */
export interface OpsRenameSuccess {
  readonly ok: true;
  readonly oldPath: string;
  readonly newPath: string;
  readonly kind: 'file' | 'directory' | 'symlink';
}

/** 新建成功响应。 */
export interface OpsCreateSuccess {
  readonly ok: true;
  readonly createdPath: string;
  readonly kind: 'file' | 'directory';
  readonly createdAncestors: readonly string[];
}

/** 删除成功响应。 */
export interface OpsDeleteSuccess {
  readonly ok: true;
  readonly deletedPath: string;
  readonly kind: 'file' | 'directory' | 'symlink';
}

/** 路径解析成功响应。 */
export interface OpsResolveSuccess {
  readonly ok: true;
  readonly absolutePath: string;
  readonly kind: 'file' | 'directory';
  readonly insideWorkspace: boolean;
  readonly workspaceRoot?: string;
}

/** 列表条目。 */
export interface OpsListedEntry {
  readonly name: string;
  readonly path: string;
  readonly type: 'file' | 'directory' | 'other';
  readonly isSymlink: boolean;
  readonly hidden: boolean;
}

/** 目录列表成功响应。 */
export interface OpsListSuccess {
  readonly ok: true;
  readonly path: string;
  readonly entries: readonly OpsListedEntry[];
  readonly truncated: boolean;
}

/** 目录搜索单条匹配结果。 */
export interface OpsSearchMatch {
  readonly path: string;
  readonly type: 'file' | 'directory' | 'other';
}

/** 目录搜索成功响应。 */
export interface OpsSearchSuccess {
  readonly ok: true;
  readonly path: string;
  readonly matches: readonly OpsSearchMatch[];
  readonly truncated: boolean;
  readonly incomplete: boolean;
}

/** 目录搜索请求参数。 */
export interface OpsSearchParams {
  readonly sessionId?: string | undefined;
  readonly path: string;
  readonly query: string;
  readonly excludedPaths: readonly string[];
  readonly includeHidden: boolean;
  readonly respectGitignore: boolean;
}

/** 剪贴板读取响应。 */
export interface OpsClipboardResponse {
  readonly ok: true;
  readonly paths: readonly string[];
  readonly supported: boolean;
}

/** 粘贴项明细。 */
export interface OpsPastedItem {
  readonly sourcePath: string;
  readonly destPath: string;
  readonly kind: 'file' | 'directory' | 'symlink';
}

/** 粘贴成功响应。 */
export interface OpsPasteSuccess {
  readonly ok: true;
  readonly mode: 'copy';
  readonly items: readonly OpsPastedItem[];
}

/** 远程浏览器上传粘贴单文件载荷。 */
export interface OpsUploadFileItem {
  readonly relativePath: string;
  readonly contentBase64: string;
}

/** 发起 JSON POST 请求并规范化结果。 */
async function postJson<T extends { ok: true }>(
  url: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T | OpsApiError> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal === undefined ? {} : { signal }),
    });
    const data = (await res.json().catch(() => undefined)) as
      | (T & { error?: string; message?: string })
      | { ok?: boolean; error?: string; message?: string }
      | undefined;
    if (res.ok && data !== undefined && data.ok === true) return data as T;
    return {
      ok: false,
      error: typeof data?.error === 'string' ? data.error : 'operation-failed',
      message: typeof data?.message === 'string' ? data.message : `HTTP ${res.status}`,
    };
  } catch (error) {
    return {
      ok: false,
      error: 'operation-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/** 调用宿主重命名接口。 */
export function apiRenameEntry(
  sessionId: string | undefined,
  entryPath: string,
  newName: string,
): Promise<OpsRenameSuccess | OpsApiError> {
  return postJson<OpsRenameSuccess>(OPS_API.rename, { sessionId, path: entryPath, newName });
}

/** 调用宿主多级新建接口。 */
export function apiCreateEntry(
  sessionId: string | undefined,
  parentPath: string,
  relativePath: string,
  kind: 'file' | 'directory',
): Promise<OpsCreateSuccess | OpsApiError> {
  return postJson<OpsCreateSuccess>(OPS_API.create, {
    sessionId,
    parentPath,
    relativePath,
    kind,
  });
}

/** 调用宿主删除接口。 */
export function apiDeleteEntry(
  sessionId: string | undefined,
  entryPath: string,
): Promise<OpsDeleteSuccess | OpsApiError> {
  return postJson<OpsDeleteSuccess>(OPS_API.delete, { sessionId, path: entryPath });
}

/** 调用宿主路径栏解析接口。 */
export function apiResolvePath(
  sessionId: string | undefined,
  input: string,
  baseDir?: string,
): Promise<OpsResolveSuccess | OpsApiError> {
  return postJson<OpsResolveSuccess>(OPS_API.resolve, { sessionId, input, baseDir });
}

/** 调用宿主任意目录列表接口。 */
export async function apiListDirectory(
  sessionId: string | undefined,
  dirPath: string,
  signal?: AbortSignal,
): Promise<OpsListSuccess | OpsApiError> {
  try {
    const query = new URLSearchParams({ path: dirPath });
    if (sessionId !== undefined && sessionId !== '') query.set('sessionId', sessionId);
    const res = await fetch(`${OPS_API.list}?${query.toString()}`, {
      cache: 'no-store',
      ...(signal === undefined ? {} : { signal }),
    });
    const data = (await res.json().catch(() => undefined)) as
      | (OpsListSuccess & { error?: string; message?: string })
      | { ok?: boolean; error?: string; message?: string }
      | undefined;
    if (res.ok && data !== undefined && data.ok === true) return data as OpsListSuccess;
    const errObj = data as { error?: string; message?: string } | undefined;
    return {
      ok: false,
      error: typeof errObj?.error === 'string' ? errObj.error : 'operation-failed',
      message: typeof errObj?.message === 'string' ? errObj.message : `HTTP ${res.status}`,
    };
  } catch (error) {
    return {
      ok: false,
      error: 'operation-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/** 调用宿主任意目录搜索接口。 */
export function apiSearchDirectory(
  params: OpsSearchParams,
  signal?: AbortSignal,
): Promise<OpsSearchSuccess | OpsApiError> {
  return postJson<OpsSearchSuccess>(
    OPS_API.search,
    {
      ...(params.sessionId !== undefined && params.sessionId !== ''
        ? { sessionId: params.sessionId }
        : {}),
      path: params.path,
      query: params.query,
      excludedPaths: params.excludedPaths,
      includeHidden: params.includeHidden,
      respectGitignore: params.respectGitignore,
    },
    signal,
  );
}

/** 读取宿主本机系统剪贴板中的文件/文件夹路径列表。 */
export async function apiReadOsClipboard(): Promise<OpsClipboardResponse> {
  try {
    const res = await fetch(OPS_API.clipboard, { cache: 'no-store' });
    const data = (await res.json().catch(() => undefined)) as
      | { ok?: boolean; paths?: unknown; supported?: unknown }
      | undefined;
    if (res.ok && data?.ok === true && Array.isArray(data.paths)) {
      return {
        ok: true,
        paths: data.paths.filter((p): p is string => typeof p === 'string'),
        supported: data.supported === true,
      };
    }
  } catch {
    // 失败降级为空列表
  }
  return { ok: true, paths: [], supported: false };
}

/** 调用宿主粘贴接口（支持本机路径、系统剪贴板或远程上传降级）。 */
export function apiPasteEntries(
  params:
    | {
        readonly sessionId?: string;
        readonly targetDir: string;
        readonly mode: 'copy';
        readonly source: 'paths';
        readonly paths: readonly string[];
      }
    | {
        readonly sessionId?: string;
        readonly targetDir: string;
        readonly mode: 'copy';
        readonly source: 'os-clipboard';
      }
    | {
        readonly sessionId?: string;
        readonly targetDir: string;
        readonly mode: 'copy';
        readonly source: 'upload';
        readonly files: readonly OpsUploadFileItem[];
      },
): Promise<OpsPasteSuccess | OpsApiError> {
  return postJson<OpsPasteSuccess>(OPS_API.paste, params as unknown as Record<string, unknown>);
}

/** 把宿主结构化错误码映射为本地化提示文本。 */
export function formatOpsError(
  errorCode: string | undefined,
  t: (key: PracticalToolKey) => string,
): string {
  switch (errorCode) {
    case 'invalid-name':
      return t('sidebarFileTools.ops.error.invalidName');
    case 'invalid-path':
      return t('sidebarFileTools.ops.error.invalidPath');
    case 'already-exists':
      return t('sidebarFileTools.ops.error.alreadyExists');
    case 'not-found':
      return t('sidebarFileTools.ops.error.notFound');
    case 'not-directory':
      return t('sidebarFileTools.ops.error.notDirectory');
    case 'permission-denied':
      return t('sidebarFileTools.ops.error.permissionDenied');
    case 'workspace-root-protected':
      return t('sidebarFileTools.ops.error.workspaceRootProtected');
    case 'empty-clipboard':
      return t('sidebarFileTools.ops.error.emptyClipboard');
    case 'self-descendant-cycle':
      return t('sidebarFileTools.ops.error.selfDescendantCycle');
    case 'unsupported-kind':
      return t('sidebarFileTools.ops.error.unsupportedKind');
    case 'too-large':
      return t('sidebarFileTools.ops.error.tooLarge');
    default:
      return t('sidebarFileTools.ops.error.unknown');
  }
}

/** 文件树变更监听集合（用于任意目录浏览 Tab 即时重载）。 */
type TreeChangeListener = (affectedDirs: readonly string[]) => void;
const treeChangeListeners = new Set<TreeChangeListener>();

/** 订阅文件树目录变更刷新通知。 */
export function subscribeTreeChange(listener: TreeChangeListener): () => void {
  treeChangeListeners.add(listener);
  return () => {
    treeChangeListeners.delete(listener);
  };
}

/** 触发已打开目录浏览 Tab 刷新，并兜底轻触原生文件页刷新按钮确保 1 秒内反映变更。 */
export function notifyFileTreeChanged(affectedDirs: readonly string[] = []): void {
  for (const listener of treeChangeListeners) {
    try {
      listener(affectedDirs);
    } catch {
      // 单个监听器异常不中断其他视图刷新
    }
  }
  if (typeof document === 'undefined') return;
  const reloadButtons = document.querySelectorAll<HTMLButtonElement>(
    '[data-files-reload]:not([data-dsh-sft-dir-reload])',
  );
  for (const btn of reloadButtons) {
    if (!btn.disabled) btn.click();
  }
}
