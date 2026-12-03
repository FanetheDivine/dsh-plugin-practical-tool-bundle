/**
 * 简洁模式预设行：把声明清单原样注册给宿主预设注册表。
 * shell 由清单里的平台条件行提供；Windows 上的 pwsh→bash 替换由 `bash-instead-of-pwsh` 行完成。
 */

import type { Context } from '../types.ts';

/** 插件名，与 cordis.patch.yml 中的行 id 一致。 */
export const name = 'lite-preset';

/** 只依赖预设注册表。 */
export const inject = ['agentPresets'];

/** 一条预设子行；字段按需保留原始配置。 */
export interface PresetRow {
  readonly id: string;
  readonly name: string;
  readonly group?: boolean;
  readonly isolate?: Readonly<Record<string, boolean>>;
  readonly config?: unknown;
  readonly disabled?: boolean | { readonly __jsExpr: string };
}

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

/** 注册表拒绝重复 id 时的固定消息。 */
function isDuplicatePreset(error: unknown, id: string): boolean {
  return error instanceof Error && error.message === `Duplicate agent preset: ${id}`;
}

/**
 * 注册 lite 预设；重复 id 降级为 warning。
 * @param config - 预设行配置。
 * @param deps - 注册表与日志。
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
  try {
    return await deps.registry.register(config);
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
  const unregister = await registerLite(config, {
    registry: host.agentPresets,
    logger: {
      warn: (message) => ctx.logger?.warn(message),
    },
  });
  if (unregister !== undefined) {
    ctx.effect(() => () => void unregister(), 'lite-preset.registration');
  }
}

// 让 Loader 保留 plugins 里的 !!js 节点，由预设注册表在挂载时求值。
Object.defineProperty(apply, Symbol.for('cordis.group'), { value: true });
