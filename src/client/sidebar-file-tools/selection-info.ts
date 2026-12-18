/**
 * 编辑态选区信息纯逻辑模块：按 Unicode 码点统计选中文本字数，
 * 并格式化 1-based `L行:C列-L行:C列` 行列范围。
 */
import type { CodeEditorSelection } from './editor-engine.ts';

/** 工具栏展示的选区信息摘要。 */
export interface SelectionSummary {
  readonly count: number;
  readonly range: string;
}

/** 按 Unicode 码点统计文本字数，包含空格与换行。 */
export function countSelectionChars(text: string): number {
  let count = 0;
  for (const _char of text) count += 1;
  return count;
}

/** 将 1-based 起止行列格式化为 `L行:C列-L行:C列`。 */
export function formatSelectionRange(
  selection: Pick<CodeEditorSelection, 'startLine' | 'startCol' | 'endLine' | 'endCol'>,
): string {
  return `L${selection.startLine}:C${selection.startCol}-L${selection.endLine}:C${selection.endCol}`;
}

/** 从编辑器选区生成工具栏展示摘要。 */
export function summarizeSelection(
  selection: Pick<CodeEditorSelection, 'startLine' | 'startCol' | 'endLine' | 'endCol' | 'text'>,
): SelectionSummary {
  return {
    count: countSelectionChars(selection.text),
    range: formatSelectionRange(selection),
  };
}
