/**
 * 「体验优化」行入口桶：把 experience-optimization 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  apply,
  Config,
  type ExperienceOptimizationConfig,
  type ExperienceOptimizationFeatureSet,
  name,
  type ResolvedExperienceOptimizationConfig,
  resolveExperienceOptimizationConfig,
} from './experience-optimization/index.ts';
