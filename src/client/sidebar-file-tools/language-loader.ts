/**
 * CodeMirror 语言扩展按需加载器：
 * 将文件路径映射至独立的 `client.lang-*.js` 分包，复用 `loadClientChunk` 的并发去重、
 * 成功缓存与失败可重试语义，并在未知后缀或纯文本时零请求直接返回空扩展。
 */
import type { Extension } from '@codemirror/state';
import { type ClientChunkFile, loadClientChunk } from '../chunk-loader.ts';
import { type EditorLanguageKey, resolveEditorLanguageMeta } from './language-meta.ts';

/** 每个语言分包导出的统一接口。 */
export interface LanguageChunkModule {
  createLanguageExtension(variant?: string): Extension;
}

/** 根据语言键返回对应的客户端分包文件名。 */
export function chunkFileForLanguageKey(key: EditorLanguageKey): ClientChunkFile {
  return `client.lang-${key}.js`;
}

/** 构造测试/源码环境动态导入回退函数；浏览器打包态由 `define` 裁剪为 `undefined`。 */
function devFallbackForKey(
  key: EditorLanguageKey,
): (() => Promise<LanguageChunkModule>) | undefined {
  if (!process.env.VITEST) return undefined;
  switch (key) {
    case 'css':
      return () => import('./lang/css.ts');
    case 'html':
      return () => import('./lang/html.ts');
    case 'javascript':
      return () => import('./lang/javascript.ts');
    case 'json':
      return () => import('./lang/json.ts');
    case 'markdown':
      return () => import('./lang/markdown.ts');
    case 'python':
      return () => import('./lang/python.ts');
    case 'sql':
      return () => import('./lang/sql.ts');
    case 'vue':
      return () => import('./lang/vue.ts');
    case 'xml':
      return () => import('./lang/xml.ts');
    case 'yaml':
      return () => import('./lang/yaml.ts');
  }
}

/**
 * 按文件路径异步加载语言名称与对应 CodeMirror 扩展。
 * 纯文本或未知后缀不触发任何网络分包请求，直接返回空扩展。
 */
export async function loadLanguageExtension(filePath: string): Promise<{
  readonly label: string;
  readonly extension: Extension;
}> {
  const meta = resolveEditorLanguageMeta(filePath);
  if (meta.languageKey === undefined) {
    return { label: meta.label, extension: [] };
  }
  const chunkFile = chunkFileForLanguageKey(meta.languageKey);
  const mod = await loadClientChunk<LanguageChunkModule>(
    chunkFile,
    devFallbackForKey(meta.languageKey),
  );
  return {
    label: meta.label,
    extension: mod.createLanguageExtension(meta.variant),
  };
}
