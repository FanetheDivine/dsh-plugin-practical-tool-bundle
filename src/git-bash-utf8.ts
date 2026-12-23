/**
 * Windows Git Bash UTF-8 环境变量注入工具：
 * 提供纯函数 `resolveGitBashUtf8Env` 判定并补全 `LANG=C.UTF-8`，
 * 以及 `installTerminalUtf8Bridge` 在启用期间可逆包装宿主 `ctx.subprocess.spawnTerminal`。
 */

/** 环境变量键值映射（Windows 键名大小写不敏感）。 */
export type GitBashEnvMap = Readonly<Record<string, string | undefined>>;

/** `resolveGitBashUtf8Env` 判定的输入快照。 */
export interface GitBashUtf8EnvInput {
  /** 目标执行平台；仅 `'win32'` 执行补全。 */
  readonly platform: NodeJS.Platform;
  /** 调用方显式传入的环境变量（`undefined` 键值视为显式墓碑）。 */
  readonly explicitEnv?: GitBashEnvMap | undefined;
  /** 受管 `$DSH_*` 环境叠加层。 */
  readonly dshEnv?: GitBashEnvMap | undefined;
  /** 继承的父进程环境（默认 `process.env`）。 */
  readonly baseEnv?: GitBashEnvMap | undefined;
}

/** 终端子进程启动规格的最小视图。 */
export interface TerminalSpawnSpecLike {
  readonly env?: Record<string, string | undefined>;
}

/** 宿主 `ctx.subprocess` 终端启动服务的最小视图。 */
export interface TerminalSubprocessLike {
  spawnTerminal<T extends TerminalSpawnSpecLike>(spec: T): unknown;
}

/** `installTerminalUtf8Bridge` 的可选依赖注入参数。 */
export interface TerminalUtf8BridgeOptions {
  readonly platform?: NodeJS.Platform;
  readonly baseEnv?: GitBashEnvMap;
}

/** Windows Git Bash 默认补充的 UTF-8 区域设置值。 */
export const GIT_BASH_UTF8_LANG = 'C.UTF-8';

/** 按 Windows 大小写不敏感规则从环境变量映射读取指定键名条目。 */
function findEnvEntry(
  map: GitBashEnvMap | undefined,
  upperKey: string,
): { readonly found: true; readonly value: string | undefined } | { readonly found: false } {
  if (map === undefined) return { found: false };
  let matched = false;
  let value: string | undefined;
  for (const [key, entryValue] of Object.entries(map)) {
    if (key.toUpperCase() === upperKey) {
      matched = true;
      value = entryValue;
    }
  }
  return matched ? { found: true, value } : { found: false };
}

/** 依层叠顺序解析某区域变量最终生效值。 */
function resolveEffectiveLocaleVar(
  layers: readonly (GitBashEnvMap | undefined)[],
  upperKey: string,
): string | undefined {
  let current: string | undefined;
  for (const layer of layers) {
    const entry = findEnvEntry(layer, upperKey);
    if (entry.found) current = entry.value;
  }
  return current;
}

/** 判断区域设置字符串是否已是有效非 `C`/`POSIX` 值。 */
function isEffectiveNonDefaultLocale(value: string | undefined): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed !== '' && trimmed !== 'C' && trimmed !== 'POSIX';
}

/**
 * 为 Windows Git Bash 运行环境补全 `LANG=C.UTF-8`。
 * 非 Windows 平台、显式包含 `LANG`（含 `undefined` 墓碑）或已有有效区域设置时原样返回 `explicitEnv`。
 */
export function resolveGitBashUtf8Env(
  input: GitBashUtf8EnvInput,
): Record<string, string | undefined> | undefined {
  const { platform, explicitEnv, dshEnv, baseEnv } = input;
  if (platform !== 'win32') return explicitEnv as Record<string, string | undefined> | undefined;

  // 调用方在 explicitEnv 中显式声明 LANG（包括 undefined 墓碑）时严格尊重调用方意图
  if (findEnvEntry(explicitEnv, 'LANG').found) {
    return explicitEnv as Record<string, string | undefined> | undefined;
  }

  const layers = [baseEnv, dshEnv, explicitEnv];
  const effectiveLcAll = resolveEffectiveLocaleVar(layers, 'LC_ALL');
  if (typeof effectiveLcAll === 'string' && effectiveLcAll.trim() !== '') {
    return explicitEnv as Record<string, string | undefined> | undefined;
  }
  const effectiveLcCtype = resolveEffectiveLocaleVar(layers, 'LC_CTYPE');
  if (typeof effectiveLcCtype === 'string' && effectiveLcCtype.trim() !== '') {
    return explicitEnv as Record<string, string | undefined> | undefined;
  }
  const effectiveLang = resolveEffectiveLocaleVar(layers, 'LANG');
  if (isEffectiveNonDefaultLocale(effectiveLang)) {
    return explicitEnv as Record<string, string | undefined> | undefined;
  }

  return {
    ...(explicitEnv ?? {}),
    LANG: GIT_BASH_UTF8_LANG,
  };
}

/**
 * 在 Windows 上可逆包装宿主 `ctx.subprocess.spawnTerminal` 以注入 `LANG=C.UTF-8`。
 * 返回幂等卸载函数，仅当当前方法仍为本桥接包装器时恢复宿主原实现。
 */
export function installTerminalUtf8Bridge(
  subprocess: unknown,
  options: TerminalUtf8BridgeOptions = {},
): () => void {
  const platform = options.platform ?? process.platform;
  if (platform !== 'win32' || typeof subprocess !== 'object' || subprocess === null) {
    return () => undefined;
  }

  const target = subprocess as Partial<TerminalSubprocessLike>;
  if (typeof target.spawnTerminal !== 'function') {
    return () => undefined;
  }

  const ownDescriptor = Object.getOwnPropertyDescriptor(target, 'spawnTerminal');
  if (
    ownDescriptor !== undefined &&
    !ownDescriptor.writable &&
    ownDescriptor.set === undefined &&
    !ownDescriptor.configurable
  ) {
    return () => undefined;
  }

  const original = target.spawnTerminal;
  const baseEnv = options.baseEnv ?? process.env;
  let disposed = false;

  const patched: TerminalSubprocessLike['spawnTerminal'] = function patchedSpawnTerminal(spec) {
    const nextEnv = resolveGitBashUtf8Env({
      platform,
      explicitEnv: spec?.env,
      baseEnv,
    });
    const nextSpec =
      nextEnv === undefined || nextEnv === spec?.env ? spec : { ...spec, env: nextEnv };
    return original.call(target, nextSpec);
  };

  let wrote = false;
  try {
    wrote = Reflect.set(target, 'spawnTerminal', patched);
  } catch {
    return () => undefined;
  }

  // 通过 own descriptor 校验写入身份，兼容 Cordis Service Proxy（其 get 陷阱每次返回新包装函数）
  if (!wrote || Object.getOwnPropertyDescriptor(target, 'spawnTerminal')?.value !== patched) {
    return () => undefined;
  }

  return () => {
    if (disposed) return;
    disposed = true;
    if (Object.getOwnPropertyDescriptor(target, 'spawnTerminal')?.value !== patched) return;
    try {
      if (ownDescriptor !== undefined) {
        Object.defineProperty(target, 'spawnTerminal', ownDescriptor);
      } else {
        Reflect.deleteProperty(target, 'spawnTerminal');
      }
    } catch {
      // 宿主对象变为不可写/密封时保持现状
    }
  };
}
