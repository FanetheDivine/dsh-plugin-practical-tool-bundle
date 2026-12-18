/**
 * 测试使用的平台组件入口：Node 单元测试环境不拉起宿主 `dsh-client-ui-primitives` 的
 * CSS Module 与未声明传递依赖，仅保留类型重导出与最小运行时桩。
 */
import {
  type ButtonHTMLAttributes,
  createElement,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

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

/** 单元测试用的 DSH Button 桩，保留原生 button 语义与 data 标记。 */
export const Button = forwardRef<
  HTMLButtonElement,
  {
    readonly variant?: ButtonVariant;
    readonly size?: 'md' | 'sm';
    readonly icon?: ReactNode;
    readonly className?: string | undefined;
    readonly children?: ReactNode;
  } & ButtonHTMLAttributes<HTMLButtonElement>
>(function Button({ variant = 'ghost', size = 'md', icon, className, children, ...rest }, ref) {
  return createElement(
    'button',
    {
      ref,
      type: 'button',
      className,
      'data-dsh-primitive': 'button',
      'data-variant': variant,
      'data-size': size,
      ...rest,
    },
    icon ?? null,
    children,
  );
});

/** 单元测试用的 DSH Input 桩，保留原生 input 属性透传。 */
export const Input = forwardRef<
  HTMLInputElement,
  {
    readonly icon?: ReactNode;
    readonly className?: string;
  } & InputHTMLAttributes<HTMLInputElement>
>(function Input({ icon, className, ...rest }, ref) {
  return createElement(
    'span',
    { className, 'data-dsh-primitive': 'input' },
    icon ?? null,
    createElement('input', { ref, ...rest }),
  );
});

/** 单元测试用的 DSH Switch 桩，保留 `role="switch"` 与 `aria-checked`。 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  title,
  className,
  autoFocus,
  describedBy,
}: {
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
  readonly label: string;
  readonly disabled?: boolean;
  readonly title?: string | undefined;
  readonly className?: string | undefined;
  readonly autoFocus?: boolean;
  readonly describedBy?: string | undefined;
}): ReactNode {
  return createElement(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': checked,
      'aria-label': label,
      'aria-describedby': describedBy,
      title,
      disabled,
      autoFocus,
      className,
      'data-dsh-primitive': 'switch',
      onClick: () => onChange(!checked),
    },
    createElement('span', null),
  );
}

/** 单元测试用的 DSH Tag 桩。 */
export function Tag({
  tone = 'outline',
  className,
  children,
}: {
  readonly tone?: TagTone;
  readonly className?: string | undefined;
  readonly children?: ReactNode;
}): ReactNode {
  return createElement(
    'span',
    { className, 'data-dsh-primitive': 'tag', 'data-tone': tone },
    children,
  );
}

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
export const IconFolderCloseRegular = stubIcon;
export const IconFolderOpenOutlineRegular = stubIcon;
export const IconRefreshOutlineRegular = stubIcon;
export const IconSaveOutlineRegular = stubIcon;
export const IconSearchOutlineRegular = stubIcon;

/** 单元测试用的路径标签桩，保留路径文本与透传属性。 */
export function PathLabel({
  path,
  className,
  ...rest
}: {
  readonly path: string;
  readonly className?: string;
  readonly [key: string]: unknown;
}): ReactNode {
  return createElement('span', { ...rest, className, title: path, 'data-path-label': '' }, path);
}

/** 单元测试用的文件类型分类桩。 */
export function classifyFileType(_name: string): string {
  return 'text';
}

/** 单元测试用的文件类型图标桩，标出 kind 以便核验图标类型。 */
export function FileTypeIcon({
  kind,
  size,
  className,
}: {
  readonly kind: string;
  readonly size?: number;
  readonly className?: string;
}): ReactNode {
  return createElement('span', {
    className,
    'data-dsh-primitive': 'file-type-icon',
    'data-kind': kind,
    'data-size': size,
  });
}

/** 单元测试用的 MarkdownText 渲染桩。 */
export function MarkdownText({ text }: { readonly text: string }): string {
  return text;
}
