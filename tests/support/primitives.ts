/**
 * 测试使用的平台组件入口：Node 单元测试环境不拉起宿主 `dsh-client-ui-primitives` 的
 * CSS Module 与未声明传递依赖，仅保留类型重导出与最小运行时桩。
 */
import type { ReactNode } from 'react';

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

/** 单元测试用的 Tooltip 透传桩。 */
export function Tooltip({ children }: { readonly children: ReactNode }): ReactNode {
  return children;
}

/** 单元测试用的剪贴板写入桩。 */
export async function writeClipboard(_text: string): Promise<boolean> {
  return true;
}

/** 单元测试用的图标占位组件。 */
function stubIcon(): null {
  return null;
}

export const IconCheckOutlineRegular = stubIcon;
export const IconCopyOutlineRegular = stubIcon;
export const IconRefreshOutlineRegular = stubIcon;
export const IconSaveOutlineRegular = stubIcon;
export const IconSearchOutlineRegular = stubIcon;

/** 单元测试用的文件类型分类桩。 */
export function classifyFileType(_name: string): string {
  return 'text';
}

/** 单元测试用的文件类型图标桩。 */
export const FileTypeIcon = stubIcon;

/** 单元测试用的 MarkdownText 渲染桩。 */
export function MarkdownText({ text }: { readonly text: string }): string {
  return text;
}
