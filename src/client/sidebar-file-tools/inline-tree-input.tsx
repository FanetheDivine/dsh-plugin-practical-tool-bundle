/**
 * 文件树行内输入控制器（复用于 US1 重命名与 US2 单级/多级新建）：
 * 直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Input`、`Modal`、`Button`、`FileTypeIcon`
 * 与 `IconFolderCloseRegular`，不在宿主树外自建组件体系。
 */
import {
  Button,
  classifyFileType,
  FileTypeIcon,
  IconFolderCloseRegular,
  Input,
  Modal,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import { basenameOfPath, pathCompareKey } from './draft-store.ts';

/** 行内编辑容器注入的样式表 ID。 */
const INLINE_STYLE_ID = 'dsh-sft-inline-tree-input-style';

/** 行内输入所需最小样式（全部使用 DSH CSS 变量）。 */
const INLINE_INPUT_CSS = `
[data-dsh-sft-inline-host] {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  min-height: 28px;
  box-sizing: border-box;
  width: 100%;
}
[data-dsh-sft-inline-host] input {
  width: 100%;
  min-width: 0;
  height: 24px;
  font-size: 13px;
  padding: 2px 6px;
}
[data-dsh-sft-inline-host] .dsh-sft-inline-icon {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  color: var(--dsw-alias-icon-secondary, currentColor);
}
[data-dsh-sft-inline-host] .dsh-sft-inline-field {
  flex: 1 1 auto;
  min-width: 0;
}
`;

/** 正在进行中的行内编辑会话清理函数。 */
let activeSessionCleanup: (() => void) | undefined;

/** 注入一次行内输入样式。 */
function ensureInlineStyle(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(INLINE_STYLE_ID) !== null) return;
  const style = document.createElement('style');
  style.id = INLINE_STYLE_ID;
  style.textContent = INLINE_INPUT_CSS;
  document.head.appendChild(style);
}

/** 清理注入的行内输入样式与当前活跃编辑态。 */
export function disposeInlineTreeInput(): void {
  activeSessionCleanup?.();
  activeSessionCleanup = undefined;
  if (typeof document !== 'undefined') {
    document.getElementById(INLINE_STYLE_ID)?.remove();
  }
}

/** 按规范化路径在 DOM 中查找对应的文件树 `li[data-files-path]` 行。 */
export function findTreeRowElement(targetPath: string): HTMLLIElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const wanted = pathCompareKey(targetPath);
  const rows = document.querySelectorAll<HTMLLIElement>('li[data-files-path]');
  for (const row of rows) {
    const attr = row.getAttribute('data-files-path');
    if (attr !== null && pathCompareKey(attr) === wanted) return row;
  }
  return undefined;
}

/** 计算重命名时应默认选中的字符范围（常规文件选主干不含扩展名，目录与点文件全选）。 */
export function computeRenameSelection(
  name: string,
  entryKind: 'file' | 'directory',
): { readonly start: number; readonly end: number } {
  if (entryKind === 'directory') return { start: 0, end: name.length };
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx <= 0) return { start: 0, end: name.length };
  return { start: 0, end: dotIdx };
}

/** 行内提交结果。 */
export interface InlineSubmitResult {
  readonly ok: boolean;
  readonly errorMessage?: string | undefined;
}

/** 行内重命名参数。 */
export interface InlineRenameOptions {
  readonly targetPath: string;
  readonly entryKind: 'file' | 'directory';
  readonly t: (key: PracticalToolKey) => string;
  readonly onSubmit: (newName: string) => Promise<InlineSubmitResult>;
}

/** 行内新建文件或文件夹参数。 */
export interface InlineCreateOptions {
  readonly parentPath: string;
  readonly kind: 'file' | 'directory';
  readonly t: (key: PracticalToolKey) => string;
  readonly onSubmit: (relativePath: string) => Promise<InlineSubmitResult>;
}

/** 复用 DSH `Input` 的行内编辑表单组件。 */
function InlineInputRow({
  mode,
  initialValue,
  entryKind,
  label,
  placeholder,
  onSubmit,
  onCancel,
}: {
  readonly mode: 'rename' | 'create-file' | 'create-dir';
  readonly initialValue: string;
  readonly entryKind: 'file' | 'directory';
  readonly label: string;
  readonly placeholder?: string | undefined;
  readonly onSubmit: (value: string) => Promise<InlineSubmitResult>;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const settledRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (el === null) return;
    el.focus();
    if (mode === 'rename') {
      const { start, end } = computeRenameSelection(initialValue, entryKind);
      el.setSelectionRange(start, end);
    } else {
      el.select();
    }
  }, [entryKind, initialValue, mode]);

  const commit = async (raw: string): Promise<void> => {
    if (settledRef.current || busy) return;
    const trimmed = raw.trim();
    if (trimmed === '' || (mode === 'rename' && trimmed === initialValue)) {
      settledRef.current = true;
      onCancel();
      return;
    }
    setBusy(true);
    setErrorText(undefined);
    const res = await onSubmit(trimmed);
    if (res.ok) {
      settledRef.current = true;
      onCancel();
      return;
    }
    setBusy(false);
    setErrorText(res.errorMessage);
    queueMicrotask(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  const iconKind =
    mode === 'create-dir' || (mode === 'rename' && entryKind === 'directory')
      ? 'directory'
      : 'file';

  return (
    <>
      <span className="dsh-sft-inline-icon" aria-hidden="true">
        {iconKind === 'directory' ? (
          <IconFolderCloseRegular />
        ) : (
          <FileTypeIcon kind={classifyFileType(value || 'file.txt')} size={16} />
        )}
      </span>
      <span className="dsh-sft-inline-field">
        <Input
          ref={inputRef}
          value={value}
          disabled={busy}
          aria-label={label}
          aria-invalid={errorText !== undefined}
          title={errorText}
          placeholder={placeholder}
          data-dsh-sft-inline-input={mode}
          onChange={(e) => {
            setValue(e.target.value);
            if (errorText !== undefined) setErrorText(undefined);
          }}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              settledRef.current = true;
              onCancel();
              return;
            }
            if (e.key === 'Enter' && !composingRef.current && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void commit(value);
            }
          }}
          onBlur={() => {
            if (busy || settledRef.current) return;
            void commit(value);
          }}
        />
      </span>
    </>
  );
}

/** 当目标行未出现在当前 DOM 中时，使用 DSH 原生 `Modal` + `Input` + `Button` 作为兜底输入弹窗。 */
function FallbackPromptModal({
  title,
  initialValue,
  entryKind,
  mode,
  placeholder,
  t,
  onSubmit,
  onCancel,
}: {
  readonly title: string;
  readonly initialValue: string;
  readonly entryKind: 'file' | 'directory';
  readonly mode: 'rename' | 'create-file' | 'create-dir';
  readonly placeholder?: string | undefined;
  readonly t: (key: PracticalToolKey) => string;
  readonly onSubmit: (value: string) => Promise<InlineSubmitResult>;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el === null) return;
    el.focus();
    if (mode === 'rename') {
      const { start, end } = computeRenameSelection(initialValue, entryKind);
      el.setSelectionRange(start, end);
    }
  }, [entryKind, initialValue, mode]);

  const submit = async (): Promise<void> => {
    if (busy) return;
    const trimmed = value.trim();
    if (trimmed === '' || (mode === 'rename' && trimmed === initialValue)) {
      onCancel();
      return;
    }
    setBusy(true);
    setErrorText(undefined);
    const res = await onSubmit(trimmed);
    if (res.ok) {
      onCancel();
      return;
    }
    setBusy(false);
    setErrorText(res.errorMessage);
  };

  return (
    <Modal
      open
      onClose={busy ? () => {} : onCancel}
      title={title}
      closeLabel={t('sidebarFileTools.ops.delete.close')}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            {t('sidebarFileTools.ops.delete.cancel')}
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void submit()}>
            {title}
          </Button>
        </div>
      }
    >
      <Input
        ref={inputRef}
        value={value}
        disabled={busy}
        placeholder={placeholder}
        data-modal-autofocus="true"
        data-dsh-sft-inline-input={mode}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {errorText !== undefined && (
        <p
          style={{
            margin: '8px 0 0',
            fontSize: 12,
            color: 'var(--dsw-alias-state-error-primary, #d93025)',
          }}
        >
          {errorText}
        </p>
      )}
    </Modal>
  );
}

/**
 * 在右侧文件树对应条目行就地打开重命名输入框（行不在当前 DOM 时自动回退原生 Modal）。
 * @param options - 目标条目路径、类型、翻译与提交回调。
 * @returns 手动取消函数。
 */
export function startInlineRename(options: InlineRenameOptions): () => void {
  activeSessionCleanup?.();
  ensureInlineStyle();

  const initialName = basenameOfPath(options.targetPath);
  const row = findTreeRowElement(options.targetPath);

  if (row !== undefined) {
    const originalRowDiv = row.querySelector<HTMLElement>(':scope > div');
    const prevDisplay = originalRowDiv?.style.display ?? '';
    if (originalRowDiv !== null) originalRowDiv.style.display = 'none';

    const host = document.createElement('div');
    host.setAttribute('data-dsh-sft-inline-host', 'rename');
    row.insertBefore(host, row.firstChild);

    const root: Root = createRoot(host);
    let cleaned = false;
    const cleanup = (): void => {
      if (cleaned) return;
      cleaned = true;
      if (activeSessionCleanup === cleanup) activeSessionCleanup = undefined;
      root.unmount();
      host.remove();
      if (originalRowDiv !== null) originalRowDiv.style.display = prevDisplay;
    };
    activeSessionCleanup = cleanup;

    root.render(
      <InlineInputRow
        mode="rename"
        initialValue={initialName}
        entryKind={options.entryKind}
        label={options.t('sidebarFileTools.ops.input.renameLabel')}
        onSubmit={options.onSubmit}
        onCancel={cleanup}
      />,
    );
    return cleanup;
  }

  // 兜底：原生 Modal + Input
  const modalHost = document.createElement('div');
  modalHost.setAttribute('data-dsh-sft-inline-modal', 'rename');
  document.body.appendChild(modalHost);
  const root: Root = createRoot(modalHost);
  let cleaned = false;
  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    if (activeSessionCleanup === cleanup) activeSessionCleanup = undefined;
    root.unmount();
    modalHost.remove();
  };
  activeSessionCleanup = cleanup;

  root.render(
    <FallbackPromptModal
      title={options.t('sidebarFileTools.ops.menu.rename')}
      initialValue={initialName}
      entryKind={options.entryKind}
      mode="rename"
      t={options.t}
      onSubmit={options.onSubmit}
      onCancel={cleanup}
    />,
  );
  return cleanup;
}

/** 在当前可见文件树中定位指定目录对应的子列表 `<ul>`。 */
function findTargetListForDirectory(parentPath: string): HTMLUListElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const dirRow = findTreeRowElement(parentPath);
  if (dirRow !== undefined) {
    const childList = dirRow.querySelector<HTMLUListElement>(':scope > ul');
    if (childList !== null) return childList;
    return undefined;
  }
  // 根目录或当前浏览根：定位包含匹配 `[data-files-path]` 的页面内的顶层 `<ul>`
  const wanted = pathCompareKey(parentPath);
  const pathLabels = document.querySelectorAll<HTMLElement>('[data-files-path]');
  for (const label of pathLabels) {
    const labelPath = label.getAttribute('title') ?? label.textContent?.trim() ?? '';
    if (labelPath !== '' && pathCompareKey(labelPath) === wanted) {
      const page = label.closest('[data-files-page]') ?? label.closest('[data-dsh-sft-dir-page]');
      const rootList = page?.querySelector<HTMLUListElement>('[data-files-body] ul, ul');
      if (rootList !== null && rootList !== undefined) return rootList;
    }
  }
  const fallbackList = document.querySelector<HTMLUListElement>('[data-files-body] ul');
  return fallbackList ?? undefined;
}

/**
 * 在右侧文件树目标目录顶部就地插入新建文件或文件夹输入框（支持单级与 `/xx/xx` 多级路径）。
 * 若目标目录当前折叠，先触发展开再挂载；若不在当前 DOM 中则自动回退原生 Modal。
 * @param options - 基准目录、新建类型、翻译与提交回调。
 * @returns 手动取消函数。
 */
export function startInlineCreate(options: InlineCreateOptions): () => void {
  activeSessionCleanup?.();
  ensureInlineStyle();

  const mode = options.kind === 'directory' ? 'create-dir' : 'create-file';
  const title = options.t(
    options.kind === 'directory'
      ? 'sidebarFileTools.ops.menu.newFolder'
      : 'sidebarFileTools.ops.menu.newFile',
  );
  const placeholder = options.t(
    options.kind === 'directory'
      ? 'sidebarFileTools.ops.input.newFolderPlaceholder'
      : 'sidebarFileTools.ops.input.newFilePlaceholder',
  );

  let cancelled = false;
  let innerCleanup: (() => void) | undefined;
  const cancelAll = (): void => {
    cancelled = true;
    innerCleanup?.();
    innerCleanup = undefined;
    if (activeSessionCleanup === cancelAll) activeSessionCleanup = undefined;
  };
  activeSessionCleanup = cancelAll;

  const mountIntoList = (listEl: HTMLUListElement): void => {
    if (cancelled) return;
    const item = document.createElement('li');
    item.setAttribute('data-dsh-sft-inline-host', mode);
    item.style.listStyle = 'none';
    listEl.insertBefore(item, listEl.firstChild);
    const root: Root = createRoot(item);
    let cleaned = false;
    innerCleanup = () => {
      if (cleaned) return;
      cleaned = true;
      root.unmount();
      item.remove();
    };
    root.render(
      <InlineInputRow
        mode={mode}
        initialValue=""
        entryKind={options.kind}
        label={title}
        placeholder={placeholder}
        onSubmit={options.onSubmit}
        onCancel={cancelAll}
      />,
    );
  };

  const mountFallbackModal = (): void => {
    if (cancelled) return;
    const modalHost = document.createElement('div');
    modalHost.setAttribute('data-dsh-sft-inline-modal', mode);
    document.body.appendChild(modalHost);
    const root: Root = createRoot(modalHost);
    let cleaned = false;
    innerCleanup = () => {
      if (cleaned) return;
      cleaned = true;
      root.unmount();
      modalHost.remove();
    };
    root.render(
      <FallbackPromptModal
        title={title}
        initialValue=""
        entryKind={options.kind}
        mode={mode}
        placeholder={placeholder}
        t={options.t}
        onSubmit={options.onSubmit}
        onCancel={cancelAll}
      />,
    );
  };

  const dirRow = findTreeRowElement(options.parentPath);
  if (dirRow !== undefined) {
    const toggleBtn = dirRow.querySelector<HTMLButtonElement>(
      ':scope > div > button[aria-expanded]',
    );
    const isCollapsed = toggleBtn?.getAttribute('aria-expanded') === 'false';
    if (isCollapsed && toggleBtn !== null) {
      toggleBtn.click();
      // 等待展开后的子列表 `<ul>` 挂载，超时后回退原生 Modal
      let attempts = 0;
      const poll = (): void => {
        if (cancelled) return;
        const expandedList = dirRow.querySelector<HTMLUListElement>(':scope > ul');
        if (expandedList !== null) {
          mountIntoList(expandedList);
          return;
        }
        attempts += 1;
        if (attempts < 10) {
          setTimeout(poll, 35);
        } else {
          mountFallbackModal();
        }
      };
      setTimeout(poll, 35);
      return cancelAll;
    }
  }

  const targetList = findTargetListForDirectory(options.parentPath);
  if (targetList !== undefined) {
    mountIntoList(targetList);
  } else {
    mountFallbackModal();
  }
  return cancelAll;
}
