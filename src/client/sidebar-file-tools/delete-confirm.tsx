/**
 * 永久删除危险确认弹窗控制器（US4）：
 * 直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Modal`（`tone="warning"`）与 `Button`，
 * 明确提示永久删除不可恢复，防误删并随功能行停用零残留卸载。
 */
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives';
import { useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import { basenameOfPath } from './draft-store.ts';

/** 删除确认弹窗参数。 */
export interface DeleteConfirmOptions {
  readonly targetPath: string;
  readonly entryKind: 'file' | 'directory' | 'symlink';
  readonly t: (key: PracticalToolKey) => string;
  readonly onConfirm: () => Promise<{ readonly ok: boolean; readonly errorMessage?: string }>;
}

/** 活跃弹窗清理句柄。 */
let activeDeleteModalCleanup: (() => void) | undefined;

/** 卸载当前可能存在的删除确认弹窗。 */
export function disposeDeleteConfirm(): void {
  activeDeleteModalCleanup?.();
  activeDeleteModalCleanup = undefined;
}

/** 根据条目类型构造本地化永久删除提示文案。 */
export function formatDeleteWarning(
  targetPath: string,
  entryKind: 'file' | 'directory' | 'symlink',
  t: (key: PracticalToolKey) => string,
): string {
  const name = basenameOfPath(targetPath) || targetPath;
  const key =
    entryKind === 'symlink'
      ? 'sidebarFileTools.ops.delete.descriptionSymlink'
      : entryKind === 'directory'
        ? 'sidebarFileTools.ops.delete.descriptionFolder'
        : 'sidebarFileTools.ops.delete.descriptionFile';
  return t(key).replace('{name}', name);
}

/** 复用 DSH `Modal(tone="warning")` 与 `Button` 的永久删除确认视图。 */
function DeleteConfirmDialog({
  targetPath,
  entryKind,
  t,
  onConfirm,
  onClose,
}: DeleteConfirmOptions & { readonly onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  const handleConfirm = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setErrorText(undefined);
    const res = await onConfirm();
    if (res.ok) {
      onClose();
      return;
    }
    setBusy(false);
    setErrorText(res.errorMessage);
  };

  return (
    <Modal
      open
      tone="warning"
      title={t('sidebarFileTools.ops.delete.title')}
      description={formatDeleteWarning(targetPath, entryKind, t)}
      closeLabel={t('sidebarFileTools.ops.delete.close')}
      onClose={busy ? () => {} : onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            data-dsh-sft-delete-cancel="true"
            onClick={onClose}
          >
            {t('sidebarFileTools.ops.delete.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            data-modal-autofocus="true"
            data-dsh-sft-delete-confirm="true"
            style={{
              background: 'var(--dsw-alias-state-error-primary, #d93025)',
              borderColor: 'var(--dsw-alias-state-error-primary, #d93025)',
              color: '#ffffff',
            }}
            onClick={() => void handleConfirm()}
          >
            {busy
              ? t('sidebarFileTools.ops.delete.deleting')
              : t('sidebarFileTools.ops.delete.confirm')}
          </Button>
        </div>
      }
    >
      {errorText !== undefined && (
        <p
          style={{
            margin: 0,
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
 * 弹出永久删除危险确认框。
 * @param options - 目标条目、类型、翻译与确认执行回调。
 * @returns 手动关闭函数。
 */
export function openDeleteConfirmModal(options: DeleteConfirmOptions): () => void {
  activeDeleteModalCleanup?.();
  if (typeof document === 'undefined') return () => {};

  const host = document.createElement('div');
  host.setAttribute('data-dsh-sft-delete-modal', 'true');
  document.body.appendChild(host);
  const root: Root = createRoot(host);

  let closed = false;
  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (activeDeleteModalCleanup === cleanup) activeDeleteModalCleanup = undefined;
    root.unmount();
    host.remove();
  };
  activeDeleteModalCleanup = cleanup;

  root.render(<DeleteConfirmDialog {...options} onClose={cleanup} />);
  return cleanup;
}
