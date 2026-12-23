/**
 * 共享可逆原地补丁：在作用域自有层已存在同名工具（如 `bashInsteadOfPwsh` 挂载的 `bash`）时，
 * 通过单一 `WeakMap` 记录原始字段与补丁字段，支持外部局部覆写捕获与卸载后无损恢复。
 */
import type { ToolDefinitionLike } from './transform.ts';

/** 原地补丁覆盖的五个工具定义字段。 */
const PATCHED_FIELDS = [
  'description',
  'parameters',
  'execute',
  'presentCall',
  'presentResult',
] as const;

/** 单个可补丁字段名。 */
type PatchedField = (typeof PATCHED_FIELDS)[number];

/** 单字段的原始存在状态与值。 */
interface SavedField {
  existed: boolean;
  value: unknown;
}

/** 单个工具对象的原地补丁快照。 */
interface SavedInPlaceTool {
  readonly original: Record<PatchedField, SavedField>;
  readonly patched: Record<PatchedField, unknown>;
}

/** 原地补丁过的工具对象状态表，由 `slimToolSchema` 与 `changeWorkdir` 共享。 */
const patchedTools = new WeakMap<object, SavedInPlaceTool>();

/** 读取工具对象当前字段快照。 */
function captureOriginalFields(mutable: Record<string, unknown>): Record<PatchedField, SavedField> {
  return {
    description: { existed: Object.hasOwn(mutable, 'description'), value: mutable.description },
    parameters: { existed: Object.hasOwn(mutable, 'parameters'), value: mutable.parameters },
    execute: { existed: Object.hasOwn(mutable, 'execute'), value: mutable.execute },
    presentCall: { existed: Object.hasOwn(mutable, 'presentCall'), value: mutable.presentCall },
    presentResult: {
      existed: Object.hasOwn(mutable, 'presentResult'),
      value: mutable.presentResult,
    },
  };
}

/** 读取补丁后字段值快照。 */
function capturePatchedValues(mutable: Record<string, unknown>): Record<PatchedField, unknown> {
  return {
    description: mutable.description,
    parameters: mutable.parameters,
    execute: mutable.execute,
    presentCall: mutable.presentCall,
    presentResult: mutable.presentResult,
  };
}

/**
 * 将已记录原始字段写回原地补丁对象并清除记录；保留补丁后被外部覆盖的字段。
 * @param tool - 待恢复的工具定义对象。
 */
export function restoreInPlaceTool(tool: ToolDefinitionLike): void {
  const saved = patchedTools.get(tool);
  if (saved === undefined) return;
  const mutable = tool as Record<string, unknown>;
  for (const field of PATCHED_FIELDS) {
    if (mutable[field] !== saved.patched[field]) continue;
    const orig = saved.original[field];
    if (orig.existed) {
      mutable[field] = orig.value;
    } else {
      delete mutable[field];
    }
  }
  patchedTools.delete(tool);
}

/**
 * 对 `agent.ctx` 自有层中的工具执行可逆原地补丁。
 * 若对象已打过补丁，先捕获外部更新并恢复基线，再基于最新原始对象重新构建补丁。
 * @param tool - 目标工具定义对象。
 * @param build - 基于干净原始对象构造补丁结果的纯函数；返回 `undefined` 表示无需补丁。
 * @returns 是否成功应用了新补丁。
 */
export function applyInPlaceToolPatch(
  tool: ToolDefinitionLike,
  build: (base: ToolDefinitionLike) => ToolDefinitionLike | undefined,
): boolean {
  const mutable = tool as Record<string, unknown>;
  const existing = patchedTools.get(tool);
  if (existing !== undefined) {
    for (const field of PATCHED_FIELDS) {
      if (mutable[field] !== existing.patched[field]) {
        existing.original[field] = {
          existed: Object.hasOwn(mutable, field),
          value: mutable[field],
        };
      }
    }
    restoreInPlaceTool(tool);
  }

  const original = captureOriginalFields(mutable);
  const built = build(tool);
  if (built === undefined) return false;

  const builtRecord = built as Record<string, unknown>;
  for (const field of PATCHED_FIELDS) {
    if (builtRecord[field] !== undefined) {
      mutable[field] = builtRecord[field];
    }
  }

  patchedTools.set(tool, {
    original,
    patched: capturePatchedValues(mutable),
  });
  return true;
}
