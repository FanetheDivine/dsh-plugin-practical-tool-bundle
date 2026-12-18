/**
 * 「优化Agent工具」行入口桶：把 agent-tools 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  type AgentToolsConfig,
  type AgentToolsFeatureSet,
  apply,
  applyAgentTools,
  Config,
  inject,
  name,
  type ResolvedAgentToolsConfig,
  resolveAgentToolsConfig,
} from './agent-tools/index.ts';
