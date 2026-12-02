/**
 * 替换判定与告警文本：平台、引擎状态与工具名的唯一来源。
 * 纯函数，不读写文件，便于单元测试。
 */

import type { EngineProbe } from './probe.ts';

/** 被替换的工具名。 */
export const PWSH_TOOL = 'pwsh';

/** 替换后提供的工具名。 */
export const BASH_TOOL = 'bash';

/** 一次替换判定的输入。 */
export interface SwapGate {
  /** 运行平台。 */
  readonly platform: NodeJS.Platform;
  /** 打包引擎校验是否通过。 */
  readonly engineReady: boolean;
}

/**
 * 是否执行替换。
 * @param gate - 平台与引擎状态。
 * @returns Windows 且引擎就绪时为 true；其它平台不介入。
 */
export function shouldSwap(gate: SwapGate): boolean {
  return gate.platform === 'win32' && gate.engineReady;
}

/**
 * 保留 pwsh 时的告警文本。
 * @param probe - 引擎判定结果。
 * @returns 一条包含原因与引擎路径的说明。
 */
export function unavailableWarning(probe: EngineProbe): string {
  const reason = probe.reason ?? 'unknown reason';
  const engine = probe.enginePath === undefined ? '' : ` (engine: ${probe.enginePath})`;
  return `bash-instead-of-pwsh: bash engine unavailable, keeping pwsh. ${reason}${engine}`;
}

/** 宿主 bash 工具模块缺失时的告警文本。 */
export const HOST_TOOL_WARNING =
  'bash-instead-of-pwsh: the host bash tool (@deepseek-ai/dsh-tool-bash) cannot be resolved from this installation, keeping pwsh';
