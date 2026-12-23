/**
 * Node 单元测试使用的平台组件与模型入口：仅重导出类型与非 DOM 占位符号，
 * 避开已发布 lib 内联的 shiki/katex 与 CSS Module。
 */

export type { SettingsFieldProps } from '@deepseek-ai/dsh-client-ui-primitives/src/client/settings-form/fields.tsx';
export type {
  SettingsFieldSpec,
  SettingsFieldState,
  SettingsFieldWrite,
  SettingsFormActions,
  SettingsFormPathOp,
  SettingsFormScope,
  SettingsFormScopeSnapshot,
  SettingsFormShell,
  SettingsSecretSpec,
} from '@deepseek-ai/dsh-client-ui-primitives/src/client/settings-form/form-model.ts';
export type {
  SettingsFormLabels,
  SettingsFormProps,
} from '@deepseek-ai/dsh-client-ui-primitives/src/client/settings-form/SettingsForm.tsx';

/** Button 变体类型。 */
export type ButtonVariant = 'primary' | 'ghost' | 'outline' | 'toolbar';

/** Tag 色调类型。 */
export type TagTone =
  | 'outline'
  | 'solid'
  | 'neutral'
  | 'quiet'
  | 'success'
  | 'info'
  | 'warning'
  | 'danger';

/** MarkdownText 标签配置类型。 */
export interface MarkdownLabels {
  readonly copyCode?: string;
  readonly copiedCode?: string;
}

const noop = () => null;

export const Button = noop;
export const Input = noop;
export const Switch = noop;
export const Tag = noop;
export const Modal = noop;
export const Menu = noop;
export const StateDot = noop;
export const Tooltip = noop;
export const PathLabel = noop;
export const FileTypeIcon = noop;
export const MarkdownText = noop;
export const ReferenceChip = noop;

export const IconCheckOutlineRegular = noop;
export const IconChevronDownOutlineRegular = noop;
export const IconCloseOutlineRegular = noop;
export const IconCopyOutlineRegular = noop;
export const IconEditOutlineRegular = noop;
export const IconEyeOffOutlineRegular = noop;
export const IconEyeOutlineRegular = noop;
export const IconFolderCloseRegular = noop;
export const IconFolderOpenOutlineRegular = noop;
export const IconInfoOutlineRegular = noop;
export const IconPlusOutlineRegular = noop;
export const IconRefreshOutlineRegular = noop;
export const IconRightUpOutlineRegular = noop;
export const IconSaveOutlineRegular = noop;
export const IconSearchOutlineRegular = noop;
export const IconTrashOutlineRegular = noop;
export const IconWindowOutlineRegular = noop;

export async function writeClipboard(_text: string): Promise<boolean> {
  return true;
}

export function classifyFileType(_name: string): string {
  return 'text';
}
