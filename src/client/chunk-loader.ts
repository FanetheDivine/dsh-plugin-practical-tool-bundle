/**
 * 浏览器分包按需加载器：在 DSH 宿主中经 `require.async('./client.<name>.js')` 拉取分包，
 * 在测试与非打包环境中回退到动态 `import()`，并提供并发去重与成功缓存。
 */

/** 宿主分包文件名（匹配 `@deepseek-ai/dsh-client-modules` 的 `CLIENT_CHUNK_FILE` 规则）。 */
export type ClientChunkFile = `client.${string}.js`;

/** 打包包装层注入的宿主 `require` 句柄（由 `tsdown.config.ts` banner 定义）。 */
interface DshChunkRequire {
  (id: string): unknown;
  readonly async?: (specifier: string) => Promise<unknown>;
}

declare const __dshRequire: DshChunkRequire | undefined;

/** 已成功加载的分包导出缓存；失败请求不写入，以允许后续重试。 */
const loadedChunks = new Map<string, unknown>();

/** 进行中的并发分包请求表，避免同分包重复触发网络加载。 */
const pendingChunks = new Map<string, Promise<unknown>>();

/**
 * 按需加载同包下的客户端分包模块。
 * @param chunkFile - 分包文件名（例如 `client.editor.js`）。
 * @param devFallback - 非打包测试环境动态导入源码模块的回退函数。
 */
export function loadClientChunk<T>(
  chunkFile: ClientChunkFile,
  devFallback?: () => Promise<T>,
): Promise<T> {
  if (loadedChunks.has(chunkFile)) {
    return Promise.resolve(loadedChunks.get(chunkFile) as T);
  }
  const existing = pendingChunks.get(chunkFile);
  if (existing !== undefined) {
    return existing as Promise<T>;
  }

  const asyncRequire =
    typeof __dshRequire === 'function' && typeof __dshRequire.async === 'function'
      ? __dshRequire.async
      : undefined;

  const loadPromise =
    asyncRequire !== undefined
      ? asyncRequire(`./${chunkFile}`)
      : devFallback !== undefined
        ? devFallback()
        : Promise.reject(new Error(`Missing async chunk loader for ${chunkFile}`));

  const task = loadPromise.then(
    (exports) => {
      loadedChunks.set(chunkFile, exports);
      pendingChunks.delete(chunkFile);
      return exports as T;
    },
    (error: unknown) => {
      pendingChunks.delete(chunkFile);
      throw error;
    },
  );

  pendingChunks.set(chunkFile, task);
  return task;
}

/** 仅用于单元测试清理分包加载缓存。 */
export function clearChunkLoaderCacheForTests(): void {
  loadedChunks.clear();
  pendingChunks.clear();
}
