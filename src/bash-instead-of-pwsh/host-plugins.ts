/**
 * 宿主 shell 插件的运行时解析：从运行中的 DSH 安装加载 `@deepseek-ai/dsh-bash-local`
 * 与 `@deepseek-ai/dsh-tool-bash`，并构造绑定到本机 Git Bash 的执行器插件。
 * 解析失败返回 undefined，由调用方降级为告警并保持 `pwsh`。
 */

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createGitBashExecutor, type LocalBashExecutorCtor } from './executor.ts';

/** 宿主 bash 工具包名。 */
export const HOST_BASH_TOOL = '@deepseek-ai/dsh-tool-bash';

/** 宿主本地 bash 执行器包名。 */
export const HOST_BASH_LOCAL = '@deepseek-ai/dsh-bash-local';

/** Cordis 插件：带 `apply` 的模块命名空间，或类插件构造函数。 */
export type PluginLike = object | ((...args: never[]) => unknown);

/** 替换一个会话所需的两个插件。 */
export interface ShellPlugins {
  /** 提供 `shell` 服务的 Git Bash 执行器类插件。 */
  readonly executor: PluginLike;
  /** 注册 `bash` 工具的宿主插件。 */
  readonly toolBash: PluginLike;
}

/**
 * 把模块整理成 Cordis 能挂载的插件对象。
 * @param module - 动态导入的模块命名空间。
 * @returns 函数插件本身或它的默认导出；都不是时返回 undefined。
 */
export function pluginOf(module: unknown): PluginLike | undefined {
  if (typeof module !== 'object' || module === null) return undefined;
  const { apply, default: fallback } = module as { apply?: unknown; default?: unknown };
  if (typeof apply === 'function') return module as PluginLike;
  if (typeof fallback === 'function') return fallback as PluginLike;
  if (typeof fallback === 'object' && fallback !== null) {
    const candidate = fallback as { apply?: unknown };
    if (typeof candidate.apply === 'function') return fallback as PluginLike;
  }
  return undefined;
}

/** 从 `@deepseek-ai/dsh-bash-local` 模块命名空间提取 `LocalBashExecutor` 构造器。 */
export function localBashExecutorOf(module: unknown): LocalBashExecutorCtor | undefined {
  if (typeof module !== 'object' || module === null) return undefined;
  const record = module as { LocalBashExecutor?: unknown; default?: unknown };
  if (typeof record.LocalBashExecutor === 'function') {
    return record.LocalBashExecutor as LocalBashExecutorCtor;
  }
  if (typeof record.default === 'function') {
    return record.default as LocalBashExecutorCtor;
  }
  return undefined;
}

/** 宿主安装目录的候选：环境变量优先，其次从 CLI 入口向上找 `@deepseek-ai/dsh` 包。 */
function installAnchors(): string[] {
  const anchors: string[] = [];
  const fromEnv = process.env.DSH_INSTALL_DIR;
  if (fromEnv !== undefined && fromEnv !== '') anchors.push(fromEnv);
  const entry = process.argv[1];
  if (entry !== undefined) {
    let dir = dirname(entry);
    while (true) {
      const manifest = join(dir, 'package.json');
      if (existsSync(manifest)) {
        try {
          const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'));
          if ((parsed as { name?: unknown }).name === '@deepseek-ai/dsh') anchors.push(dir);
        } catch {
          // 无法解析的清单不参与锚点选择。
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return [...new Set(anchors)];
}

/**
 * 从运行中的 DSH 安装解析一个宿主包并动态导入。
 * @param specifier - 包名。
 * @returns 模块命名空间；解析与导入都失败时返回 undefined。
 */
async function importFromInstall(specifier: string): Promise<unknown> {
  for (const anchor of installAnchors()) {
    try {
      const require = createRequire(join(anchor, 'package.json'));
      const resolved = require.resolve(specifier);
      return await import(pathToFileURL(resolved).href);
    } catch {
      // 换下一个锚点。
    }
  }
  try {
    return await import(specifier);
  } catch {
    return undefined;
  }
}

/**
 * 加载宿主 `LocalBashExecutor` 与 `dsh-tool-bash`，组装绑定到本机 Git Bash 的插件对。
 * @param bashPath - 已验证的本机 Git Bash 路径。
 * @returns 两个插件；任一宿主包不可用时返回 undefined。
 */
export async function loadShellPlugins(bashPath: string): Promise<ShellPlugins | undefined> {
  const [bashLocalModule, toolBashModule] = await Promise.all([
    importFromInstall(HOST_BASH_LOCAL),
    importFromInstall(HOST_BASH_TOOL),
  ]);
  const LocalBashExecutor = localBashExecutorOf(bashLocalModule);
  const toolBash = pluginOf(toolBashModule);
  if (LocalBashExecutor === undefined || toolBash === undefined) return undefined;
  return {
    executor: createGitBashExecutor(LocalBashExecutor, bashPath),
    toolBash,
  };
}
