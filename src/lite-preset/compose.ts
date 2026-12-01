/**
 * 简洁模式预设组合：按平台与引擎状态生成注册用的 plugins 列表。
 * 纯函数，不读写文件，便于单元测试。
 */

/** 一条预设子行；字段按需保留原始配置。 */
export interface PresetRow {
  readonly id: string;
  readonly name: string;
  readonly group?: boolean;
  readonly isolate?: Readonly<Record<string, boolean>>;
  readonly config?: unknown;
  readonly disabled?: boolean | { readonly __jsExpr: string };
}

/** 本包执行器子路径。 */
const EXECUTOR_MODULE = 'dsh-plugin-practical-tool-bundle/lite-bash-executor';

/** 宿主 bash 工具模块。 */
const BASH_TOOL_MODULE = '@deepseek-ai/dsh-tool-bash';

/** Windows 就绪时挂载的 shell 组。 */
export const BASH_SHELL_ROW: PresetRow = {
  id: 'lite-bash-shell',
  name: 'cordis:group',
  group: true,
  isolate: { shell: true },
  config: [
    {
      id: 'bash-native',
      name: EXECUTOR_MODULE,
      config: { confine: true, requireEngineOnLoad: false },
    },
    { id: 'tool-bash', name: BASH_TOOL_MODULE },
  ],
};

/** 把 `tool-pwsh` 行停用。 */
function disablePwsh(row: PresetRow): PresetRow {
  return { ...row, disabled: true };
}

/**
 * 组合 lite 的 plugins。
 * @param plugins - `preset-lite` 行声明的子行，保持原顺序与 `!!js` 节点。
 * @param platform - 运行平台。
 * @param engineReady - Windows 上引擎是否通过校验。
 * @returns 注册用子行：Windows 就绪时用 shell 组替换 `tool-pwsh`，其余情况原样返回。
 */
export function composeLitePlugins(
  plugins: readonly PresetRow[],
  platform: NodeJS.Platform,
  engineReady: boolean,
): PresetRow[] {
  if (platform !== 'win32' || !engineReady) return [...plugins];
  const pwshIndex = plugins.findIndex((row) => row.id === 'tool-pwsh');
  if (pwshIndex < 0) return [...plugins];
  const composed: PresetRow[] = [];
  for (const [index, row] of plugins.entries()) {
    if (index === pwshIndex) {
      composed.push({ ...BASH_SHELL_ROW, config: [...(BASH_SHELL_ROW.config as PresetRow[])] });
      composed.push(disablePwsh(row));
      continue;
    }
    composed.push(row);
  }
  return composed;
}
