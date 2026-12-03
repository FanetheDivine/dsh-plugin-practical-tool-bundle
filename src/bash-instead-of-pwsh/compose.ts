/**
 * 替换判定与告警文本：平台、本机 Git Bash 状态、会话沙箱模式与工具名的唯一来源。
 * 纯函数，不读写文件，便于单元测试。
 */

import type { GitBashProbe } from './probe.ts';

/** 被替换的工具名。 */
export const PWSH_TOOL = 'pwsh';

/** 替换后提供的工具名。 */
export const BASH_TOOL = 'bash';

/** 宿主文件沙箱模式。 */
export type SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access';

/** 允许替换为本机 Git Bash 的沙箱模式：Git Bash（MSYS2）不兼容 Windows 受限令牌沙箱。 */
export const ELIGIBLE_SANDBOX_MODE: SandboxMode = 'danger-full-access';

/** 一次替换判定的输入。 */
export interface SwapGate {
  /** 运行平台。 */
  readonly platform: NodeJS.Platform;
  /** 本机 Git Bash 探测是否通过。 */
  readonly engineReady: boolean;
}

/**
 * 是否启用替换行。
 * @param gate - 平台与本机 Git Bash 状态。
 * @returns Windows 且本机 Git Bash 就绪时为 true；其它平台不介入。
 */
export function shouldSwap(gate: SwapGate): boolean {
  return gate.platform === 'win32' && gate.engineReady;
}

/**
 * 当前会话的沙箱模式是否允许替换为本机 Git Bash。
 * 未部署 `sandboxPolicy`（`undefined`）或模式为 `danger-full-access` 时允许；受限模式保留 `pwsh`。
 * @param mode - 会话解析出的沙箱模式。
 * @returns 允许替换为 true。
 */
export function isSandboxModeEligible(mode: string | undefined): boolean {
  return mode === undefined || mode === ELIGIBLE_SANDBOX_MODE;
}

/**
 * 本机 Git Bash 不可用并保留 `pwsh` 时的告警文本。
 * @param probe - 探测结果。
 * @returns 一条包含原因与候选路径的说明。
 */
export function unavailableWarning(probe: GitBashProbe): string {
  const reason = probe.reason ?? 'unknown reason';
  const target = probe.bashPath === undefined ? '' : ` (path: ${probe.bashPath})`;
  return `bash-instead-of-pwsh: local Git Bash unavailable, keeping pwsh. ${reason}${target}`;
}

/** 宿主 bash 工具或执行器模块缺失时的告警文本。 */
export const HOST_PLUGINS_WARNING =
  'bash-instead-of-pwsh: host bash packages (@deepseek-ai/dsh-bash-local / @deepseek-ai/dsh-tool-bash) cannot be resolved from this installation, keeping pwsh';
