// Node 单元测试模块隔离桩：导入 src/client/*.tsx 中的纯函数时避免拉起宿主 UI 包的 CSS Module。

/** 仅用于满足模块顶层具名导入的空组件占位（前端交互由隔离 DSH 实机验证）。 */
function noopComponent(): null {
  return null;
}

export const Button = noopComponent;
export const FileTypeIcon = noopComponent;
export const IconCheckOutlineRegular = noopComponent;
export const IconCopyOutlineRegular = noopComponent;
export const IconEditOutlineRegular = noopComponent;
export const IconFolderCloseRegular = noopComponent;
export const IconFolderOpenOutlineRegular = noopComponent;
export const IconPlusOutlineRegular = noopComponent;
export const IconRefreshOutlineRegular = noopComponent;
export const IconSaveOutlineRegular = noopComponent;
export const IconSearchOutlineRegular = noopComponent;
export const IconTrashOutlineRegular = noopComponent;
export const IconWindowOutlineRegular = noopComponent;
export const Input = noopComponent;
export const MarkdownText = noopComponent;
export const Modal = noopComponent;
export const PathLabel = noopComponent;
export const ReferenceChip = noopComponent;
export const Switch = noopComponent;
export const Tag = noopComponent;
export const Tooltip = noopComponent;

/** 纯模块导入占位函数。 */
export function classifyFileType(_name: string): string {
  return 'text';
}

/** 纯模块导入占位函数。 */
export async function writeClipboard(_text: string): Promise<boolean> {
  return true;
}
