/**
 * 替换行入口桶：把 bash-instead-of-pwsh 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  BASH_TOOL,
  PWSH_TOOL,
  shouldSwap,
  unavailableWarning,
} from './bash-instead-of-pwsh/compose.ts';
export { BASH_DESCRIPTION } from './bash-instead-of-pwsh/description.ts';
export type {
  AgentContextLike,
  AgentLike,
  AgentRegistryLike,
  HostContextLike,
  SwapDeps,
} from './bash-instead-of-pwsh/index.ts';
export { apply, applySwap, inject, name } from './bash-instead-of-pwsh/index.ts';
export type { EngineProbe, ProbeIo } from './bash-instead-of-pwsh/probe.ts';
export { probeBashEngine } from './bash-instead-of-pwsh/probe.ts';
