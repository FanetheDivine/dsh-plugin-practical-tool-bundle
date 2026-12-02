/**
 * 预设入口桶：把 lite-preset 目录的公开导出汇总为单文件产物。
 * 预设行与包导出只引用本文件。
 */

export type {
  LitePresetConfig,
  LitePresetRegistry,
  LiteRegistrationDeps,
  PresetRow,
} from './lite-preset/index.ts';
export { apply, inject, name, registerLite } from './lite-preset/index.ts';
