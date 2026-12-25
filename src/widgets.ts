/**
 * 「小工具」行入口桶：把 widgets 目录的公开导出汇总为单文件产物。
 * 宿主行与包导出只引用本文件。
 */

export {
  apply,
  Config,
  name,
  type ResolvedWidgetsConfig,
  resolveWidgetsConfig,
  type WidgetsConfig,
  type WidgetsFeatureSet,
} from './widgets/index.ts';
