/**
 * 替换行入口桶：把 bash-instead-of-pwsh 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  BASH_TOOL,
  ELIGIBLE_SANDBOX_MODE,
  HOST_PLUGINS_WARNING,
  isSandboxModeEligible,
  PWSH_TOOL,
  type SandboxMode,
  shouldSwap,
  unavailableWarning,
} from './bash-instead-of-pwsh/compose.ts';
export {
  appendGitBashHint,
  BASH_DESCRIPTION,
  type BashToolDefinitionLike,
  decorateBashTool,
  decorateErrorWithGitBashHint,
  type ForegroundBashValueLike,
  GIT_BASH_ERROR_HINT,
  type RenderedBlockLike,
  shouldAttachGitBashHint,
} from './bash-instead-of-pwsh/description.ts';
export {
  createGitBashExecutor,
  type LocalBashExecutorBase,
  type LocalBashExecutorCtor,
} from './bash-instead-of-pwsh/executor.ts';
export type {
  AgentContextLike,
  AgentLike,
  AgentRegistryLike,
  BashInsteadOfPwshConfig,
  HostContextLike,
  SandboxPolicyLike,
  SwapDeps,
} from './bash-instead-of-pwsh/index.ts';
export {
  apply,
  applySwap,
  inject,
  name,
  resolveSessionSandboxMode,
} from './bash-instead-of-pwsh/index.ts';
export type {
  GitBashProbe,
  GitBashSource,
  ProbeIo,
  ProbeOptions,
} from './bash-instead-of-pwsh/probe.ts';
export { GIT_BASH_ENV_KEY, probeGitBash } from './bash-instead-of-pwsh/probe.ts';
export {
  BASH_PROMPT_SECTION,
  type PromptPresentationLike,
  type PromptSectionLike,
  suppressBashExitGuidance,
} from './bash-instead-of-pwsh/prompt.ts';
