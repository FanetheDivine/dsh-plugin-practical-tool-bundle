/**
 * 简洁模式预设行：探测 Windows 引擎，按状态组合 shell 行并注册预设。
 * 非 Windows 与引擎不可用时保持原有 pwsh 行；失败只记录 warning。
 */

import type { Context } from '../types.ts';
import { composeLitePlugins, type PresetRow } from './compose.ts';
import { type EngineProbe, probeBashEngine } from './probe.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'lite-preset';

/** 只依赖预设注册表；引擎状态由本模块探测。 */
export const inject = ['agentPresets'];

/** 预设声明的配置。 */
export interface LitePresetConfig {
  readonly id: string;
  readonly name?: string;
  readonly description?: string;
  readonly order?: number;
  readonly plugins: readonly PresetRow[];
}

/** 宿主预设注册表的最小接口。 */
export interface LitePresetRegistry {
  register(definition: LitePresetConfig): Promise<() => Promise<void>>;
}

/** 注册所需的宿主接缝，单元测试可替换。 */
export interface LiteRegistrationDeps {
  readonly registry: LitePresetRegistry;
  readonly logger: { warn(message: string): void };
  readonly platform: NodeJS.Platform;
  readonly probe: EngineProbe;
}

/** 是否为可用的预设配置。 */
function isLitePresetConfig(value: unknown): value is LitePresetConfig {
  if (typeof value !== 'object' || value === null) return false;
  const { id, plugins } = value as Record<string, unknown>;
  if (typeof id !== 'string' || id.trim() === '') return false;
  if (!Array.isArray(plugins) || plugins.length === 0) return false;
  return plugins.every((row) => {
    if (typeof row !== 'object' || row === null) return false;
    const { id: rowId, name: rowName } = row as Record<string, unknown>;
    return (
      typeof rowId === 'string' && rowId !== '' && typeof rowName === 'string' && rowName !== ''
    );
  });
}

/** 告警文本：保留 pwsh 的原因与引擎路径。 */
export function unavailableWarning(probe: EngineProbe): string {
  const reason = probe.reason ?? 'unknown reason';
  const engine = probe.enginePath === undefined ? '' : ` (engine: ${probe.enginePath})`;
  return `lite: bash engine unavailable, keeping pwsh. ${reason}${engine}`;
}

/** 注册表拒绝重复 id 时的固定消息。 */
function isDuplicatePreset(error: unknown, id: string): boolean {
  return error instanceof Error && error.message === `Duplicate agent preset: ${id}`;
}

/**
 * 组合并注册 lite 预设；重复 id 降级为 warning。
 * @param config - 预设行配置。
 * @param deps - 注册表、日志、平台与探测结果。
 * @returns 注销函数；重复 id 或配置非法时为 undefined。
 * @throws 配置非法或注册表返回其他错误时抛出。
 */
export async function registerLite(
  config: unknown,
  deps: LiteRegistrationDeps,
): Promise<(() => Promise<void>) | undefined> {
  if (!isLitePresetConfig(config)) {
    throw new Error('lite-preset: the preset row carries no valid id/plugins');
  }
  if (deps.platform === 'win32' && !deps.probe.ready) {
    deps.logger.warn(unavailableWarning(deps.probe));
  }
  const plugins = composeLitePlugins(config.plugins, deps.platform, deps.probe.ready);
  const definition: LitePresetConfig = { ...config, plugins };
  try {
    return await deps.registry.register(definition);
  } catch (error) {
    if (isDuplicatePreset(error, config.id)) {
      deps.logger.warn(
        `lite: preset '${config.id}' is already registered in this process; keeping the earlier registration until restart`,
      );
      return undefined;
    }
    throw error;
  }
}

/** 宿主上下文的最小视图。 */
interface HostContext extends Context {
  readonly agentPresets: LitePresetRegistry;
}

/**
 * 插件启用时注册 lite；卸载时注销。
 * @param ctx - 宿主上下文。
 * @param config - `preset-lite` 行的配置。
 */
export async function apply(ctx: Context, config?: unknown): Promise<void> {
  const host = ctx as HostContext;
  const platform = process.platform;
  const probe = platform === 'win32' ? probeBashEngine() : { ready: false };
  const unregister = await registerLite(config, {
    registry: host.agentPresets,
    logger: {
      warn: (message) => ctx.logger?.warn(message),
    },
    platform,
    probe,
  });
  if (unregister !== undefined) {
    ctx.effect(() => () => void unregister(), 'lite-preset.registration');
  }
}

// 让 Loader 保留 plugins 里的 !!js 节点，由预设注册表在挂载时求值。
Object.defineProperty(apply, Symbol.for('cordis.group'), { value: true });
