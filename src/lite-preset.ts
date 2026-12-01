/**
 * 预设入口桶：把 lite-preset 目录的公开导出汇总为单文件产物。
 * 预设行与包导出只引用本文件。
 */

export type { PresetRow } from './lite-preset/compose.ts';
export { BASH_SHELL_ROW, composeLitePlugins } from './lite-preset/compose.ts';
export type {
  LitePresetConfig,
  LitePresetRegistry,
  LiteRegistrationDeps,
} from './lite-preset/index.ts';
export { apply, inject, name, registerLite, unavailableWarning } from './lite-preset/index.ts';
export type { EngineProbe, ProbeIo } from './lite-preset/probe.ts';
export { probeBashEngine } from './lite-preset/probe.ts';
