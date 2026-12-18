/**
 * 「Agent优化」行入口桶：把 agent-optimization 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  type AgentOptimizationConfig,
  type AgentOptimizationFeatureSet,
  apply,
  applyAgentOptimization,
  Config,
  inject,
  name,
  type ResolvedAgentOptimizationConfig,
  resolveAgentOptimizationConfig,
} from './agent-optimization/index.ts';
