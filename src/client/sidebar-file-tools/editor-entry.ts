/**
 * 编辑器与冲突 Diff 核心按需分包入口（`client.editor.js`）：
 * 仅在打开可编辑文本文件或 Diff 对比页时加载，依赖 `client.cm-core.js` 单例实例。
 */
export {
  type CodeEditorSelection,
  EditableCodeEditor,
  type EditableCodeEditorOptions,
  type ViewportRect,
} from './editor-engine.ts';
export { applyLeftLineToRight, computeLineDiff, type LineDiffResult } from './line-diff.ts';
