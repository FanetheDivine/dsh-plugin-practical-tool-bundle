/**
 * 顶部文件 Tab 未保存实心圆标题覆盖、全路径统一保存与冲突弹窗、Tab 关闭二次确认与页面离开保护：
 * 1. 通过 `sidebar.right.pane.tab.title` (priority: -2) 在宿主 FileTypeIcon 左侧原生渲染实心圆点。
 * 2. 提供统一保存入口 `requestUnifiedSave`：Ctrl/Cmd+S、保存图标、「保存并关闭」与 Diff 保存全部走此路径；
 *    遇磁盘冲突弹出「取消 / 覆盖 / 打开 Diff」三选一弹窗。
 * 3. 拦截未保存 Tab 关闭与 `beforeunload`，弹出三选一确认弹窗防止误丢草稿。
 */
import { classifyFileType, FileTypeIcon } from '@deepseek-ai/dsh-client-ui-primitives';
import { useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import { type DiffRecord, isDiffDirty, sidebarDraftStore } from './draft-store.ts';

/** 宿主文本预览 Tab 标题槽位键。 */
export const TEXT_PREVIEW_TAB_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview';

/** 独立 Diff Tab 类型标识。 */
export const CONFLICT_DIFF_KIND = 'dsh-sft-conflict-diff';

/** 宿主 Tab 记录最小结构。 */
export interface SidebarTabRecordLike {
  readonly id: string;
  readonly kind: string;
  readonly contentId: string;
  readonly title: string;
  readonly paneId?: string | undefined;
  readonly params?: Record<string, unknown> | undefined;
}

/** 宿主 `ctx.sidebarRight` 运行时最小接口。 */
export interface SidebarRightLike {
  readonly mounted?: { getSnapshot(): string | undefined };
  readonly tabDomain?: {
    occurrence?(
      sessionId: string,
      tab: { readonly id: string },
    ): {
      readonly navigation?: {
        getSnapshot?: () => { readonly params?: unknown };
      };
    };
  };
  tabsIn?(sessionId: string): readonly SidebarTabRecordLike[];
  openTab?(
    kind: string,
    options?: {
      readonly replaceTab?: string | undefined;
      readonly params?: Record<string, unknown> | undefined;
      readonly paneId?: string | undefined;
    },
  ): void;
  openTabIn?(
    sessionId: string,
    kind: string,
    options?: {
      readonly replaceTab?: string | undefined;
      readonly params?: Record<string, unknown> | undefined;
      readonly paneId?: string | undefined;
    },
  ): void;
  openResource?(
    address: string,
    options?: {
      readonly revealIfOpened?: boolean | undefined;
      readonly replaceTab?: string | undefined;
      readonly paneId?: string | undefined;
    },
  ): void;
  openResourceIn?(
    sessionId: string,
    address: string,
    options?: {
      readonly revealIfOpened?: boolean | undefined;
      readonly replaceTab?: string | undefined;
      readonly paneId?: string | undefined;
    },
  ): void;
  focus?(tabId: string): void;
  close?(tabId: string): void;
  closeIn?(sessionId: string, tabId: string): void;
}

/** `sidebar.right.pane.tab.title` 槽位接收的 props 结构。 */
export interface TabTitleSlotProps {
  readonly useTabInfo: () => {
    readonly tab: SidebarTabRecordLike;
  };
}

/** 统一保存请求载荷。 */
export type UnifiedSaveRequest =
  | {
      readonly kind: 'draft';
      readonly address: string;
      readonly closeTabIdAfterSave?: string | undefined;
    }
  | {
      readonly kind: 'diff';
      readonly diffId: string;
      readonly closeTabIdAfterSave?: string | undefined;
    };

type UnifiedSaveDispatcher = (request: UnifiedSaveRequest) => Promise<boolean>;

let activeSaveDispatcher: UnifiedSaveDispatcher | undefined;

/**
 * 全插件统一保存入口：
 * Ctrl/Cmd+S、工具栏保存图标、「保存更改」弹窗的「保存并关闭」以及 Diff 保存均走此函数。
 */
export async function requestUnifiedSave(request: UnifiedSaveRequest): Promise<boolean> {
  if (activeSaveDispatcher !== undefined) {
    return activeSaveDispatcher(request);
  }
  const res =
    request.kind === 'draft'
      ? await sidebarDraftStore.saveDraft(request.address, false)
      : await sidebarDraftStore.saveDiff(request.diffId, false);
  return res.ok;
}

/**
 * 覆盖宿主文本 Tab 标题芯片：在文件图标左侧按内容实时渲染实心圆点。
 */
export function DocumentTabTitle({ useTabInfo }: TabTitleSlotProps) {
  const { tab } = useTabInfo();
  const dirty = useSyncExternalStore(
    sidebarDraftStore.subscribe,
    () => sidebarDraftStore.isAddressDirty(tab.contentId),
    () => false,
  );
  return (
    <>
      {dirty ? (
        <span className="dsh-sft-tab-dot" data-dsh-sft-tab-dirty-dot="true" aria-hidden="true" />
      ) : null}
      <FileTypeIcon
        kind={classifyFileType(tab.title)}
        size={16}
        className="dsh-sft-tab-file-icon"
      />
      {tab.title}
    </>
  );
}

/** Tab 实心圆、关闭确认与冲突确认弹窗样式。 */
export const TAB_AND_DIALOG_CSS = `
.dsh-sft-tab-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--dsw-alias-state-business-primary, #4176e6);
  flex-shrink: 0;
  margin-right: 4px;
}
.dsh-sft-tab-file-icon {
  flex-shrink: 0;
  margin-right: 4px;
}
.dsh-sft-dir-title-icon {
  flex: none;
}
.dsh-sft-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.36);
  backdrop-filter: blur(2px);
}
.dsh-sft-modal-card {
  width: min(420px, calc(100vw - 32px));
  padding: 20px 22px 18px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer, var(--dsw-alias-bg-base, #ffffff));
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-family: inherit;
}
.dsh-sft-modal-title {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-sft-modal-desc {
  margin: 0 0 18px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary, #61666b);
  word-break: break-word;
}
.dsh-sft-modal-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.dsh-sft-modal-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.dsh-sft-modal-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
.dsh-sft-modal-btn-danger {
  color: var(--dsw-alias-state-error-primary, #d93025);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, transparent);
}
.dsh-sft-modal-btn-primary {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: var(--dsw-alias-state-business-primary, #4176e6);
  color: #ffffff;
}
.dsh-sft-modal-btn-primary:hover {
  opacity: 0.92;
  background: var(--dsw-alias-state-business-primary, #4176e6);
}
.dsh-sft-modal-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
`;

/** 在当前会话已打开 Tab 中按 tabId 查找记录。 */
export function findTabById(
  sidebarRight: SidebarRightLike | undefined,
  tabId: string,
): SidebarTabRecordLike | undefined {
  const sessionId = sidebarRight?.mounted?.getSnapshot();
  if (sessionId === undefined || sidebarRight?.tabsIn === undefined) return undefined;
  return sidebarRight.tabsIn(sessionId).find((item) => item.id === tabId);
}

/** 待确认关闭的目标信息。 */
export interface PendingCloseTarget {
  readonly tabId: string;
  readonly filename: string;
  readonly kind: 'text' | 'conflict-diff';
  readonly address: string;
  readonly diff?: DiffRecord;
}

/** 检查指定 Tab 是否存在未保存内容，有则返回待确认关闭描述符。 */
export function resolveDirtyCloseTarget(
  sidebarRight: SidebarRightLike | undefined,
  tabId: string,
): PendingCloseTarget | undefined {
  const tab = findTabById(sidebarRight, tabId);
  if (tab === undefined) return undefined;

  if (tab.kind === 'text') {
    if (!sidebarDraftStore.isAddressDirty(tab.contentId)) return undefined;
    const draft = sidebarDraftStore.getDraft(tab.contentId);
    return {
      tabId: tab.id,
      filename: draft?.basename ?? tab.title,
      kind: 'text',
      address: tab.contentId,
    };
  }

  if (tab.kind === CONFLICT_DIFF_KIND) {
    const diff = sidebarDraftStore.findDiffByTab(tab.id, tab.contentId);
    if (!isDiffDirty(diff) || diff === undefined) return undefined;
    return {
      tabId: tab.id,
      filename: diff.basename,
      kind: 'conflict-diff',
      address: diff.address,
      diff,
    };
  }

  return undefined;
}

/** 在当前右侧面板直接打开或聚焦独立 Diff Tab（不分栏，保持原编辑 Tab 不动）。 */
export function openOrFocusDiffTab(
  sidebarRight: SidebarRightLike | undefined,
  record: DiffRecord,
): void {
  if (record.diffTabId !== undefined && findTabById(sidebarRight, record.diffTabId) !== undefined) {
    sidebarRight?.focus?.(record.diffTabId);
    return;
  }
  sidebarRight?.openTab?.(CONFLICT_DIFF_KIND, {
    params: { diffId: record.diffId },
  });
}

type ModalState =
  | { readonly mode: 'close'; readonly target: PendingCloseTarget }
  | {
      readonly mode: 'conflict';
      readonly request: UnifiedSaveRequest;
      readonly filename: string;
      readonly resolve: (saved: boolean) => void;
    };

function CloseConfirmModal({
  target,
  busy,
  t,
  onSaveAndClose,
  onDiscardAndClose,
  onCancel,
}: {
  readonly target: PendingCloseTarget;
  readonly busy: boolean;
  readonly t: (key: PracticalToolKey) => string;
  readonly onSaveAndClose: () => void;
  readonly onDiscardAndClose: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <div className="dsh-sft-modal-card">
      <h3 id="dsh-sft-close-title" className="dsh-sft-modal-title">
        {t('sidebarFileTools.closeConfirm.title')}
      </h3>
      <p className="dsh-sft-modal-desc">
        {t('sidebarFileTools.closeConfirm.description').replace('{name}', target.filename)}
      </p>
      <div className="dsh-sft-modal-actions">
        <button
          type="button"
          className="dsh-sft-modal-btn"
          data-dsh-sft-confirm-cancel="true"
          disabled={busy}
          onClick={onCancel}
        >
          {t('sidebarFileTools.closeConfirm.cancel')}
        </button>
        <button
          type="button"
          className="dsh-sft-modal-btn dsh-sft-modal-btn-danger"
          data-dsh-sft-confirm-discard="true"
          disabled={busy}
          onClick={onDiscardAndClose}
        >
          {t('sidebarFileTools.closeConfirm.discard')}
        </button>
        <button
          type="button"
          className="dsh-sft-modal-btn dsh-sft-modal-btn-primary"
          data-dsh-sft-confirm-save="true"
          disabled={busy}
          onClick={onSaveAndClose}
        >
          {busy
            ? t('sidebarFileTools.editor.saving')
            : t('sidebarFileTools.closeConfirm.saveAndClose')}
        </button>
      </div>
    </div>
  );
}

function SaveConflictModal({
  filename,
  busy,
  t,
  onCancel,
  onOverwrite,
  onOpenDiff,
}: {
  readonly filename: string;
  readonly busy: boolean;
  readonly t: (key: PracticalToolKey) => string;
  readonly onCancel: () => void;
  readonly onOverwrite: () => void;
  readonly onOpenDiff: () => void;
}) {
  return (
    <div className="dsh-sft-modal-card">
      <h3 id="dsh-sft-conflict-title" className="dsh-sft-modal-title">
        {t('sidebarFileTools.conflictDialog.title')}
      </h3>
      <p className="dsh-sft-modal-desc">
        {t('sidebarFileTools.conflictDialog.description').replace('{name}', filename)}
      </p>
      <div className="dsh-sft-modal-actions">
        <button
          type="button"
          className="dsh-sft-modal-btn"
          data-dsh-sft-conflict-cancel="true"
          disabled={busy}
          onClick={onCancel}
        >
          {t('sidebarFileTools.conflictDialog.cancel')}
        </button>
        <button
          type="button"
          className="dsh-sft-modal-btn dsh-sft-modal-btn-danger"
          data-dsh-sft-conflict-overwrite="true"
          disabled={busy}
          onClick={onOverwrite}
        >
          {busy
            ? t('sidebarFileTools.editor.saving')
            : t('sidebarFileTools.conflictDialog.overwrite')}
        </button>
        <button
          type="button"
          className="dsh-sft-modal-btn dsh-sft-modal-btn-primary"
          data-dsh-sft-conflict-open-diff="true"
          disabled={busy}
          onClick={onOpenDiff}
        >
          {t('sidebarFileTools.conflictDialog.openDiff')}
        </button>
      </div>
    </div>
  );
}

/**
 * 安装统一保存冲突弹窗与未保存关闭保护。
 */
export function installCloseGuard(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => undefined;

  let container: HTMLDivElement | undefined;
  let root: Root | undefined;
  let modalState: ModalState | undefined;
  let busy = false;

  const dismissModal = (): void => {
    const prev = modalState;
    modalState = undefined;
    busy = false;
    if (root !== undefined) {
      root.unmount();
      root = undefined;
    }
    if (container !== undefined) {
      container.remove();
      container = undefined;
    }
    if (prev?.mode === 'conflict') {
      prev.resolve(false);
    }
  };

  const finalizeCloseAfterSave = (request: UnifiedSaveRequest): void => {
    if (request.closeTabIdAfterSave === undefined) return;
    if (request.kind === 'diff') {
      sidebarDraftStore.detachDiffTab(request.diffId);
    }
    sidebarRight?.close?.(request.closeTabIdAfterSave);
  };

  const renderModal = (): void => {
    if (modalState === undefined) {
      if (root !== undefined) {
        root.unmount();
        root = undefined;
      }
      if (container !== undefined) {
        container.remove();
        container = undefined;
      }
      return;
    }
    if (container === undefined) {
      container = document.createElement('div');
      container.setAttribute('data-dsh-sft-modal-host', 'true');
      document.body.appendChild(container);
      root = createRoot(container);
    }

    const current = modalState;
    const modalBody =
      current.mode === 'close' ? (
        <CloseConfirmModal
          target={current.target}
          busy={busy}
          t={t}
          onCancel={dismissModal}
          onDiscardAndClose={() => {
            if (current.target.kind === 'text') {
              sidebarDraftStore.discardDraft(current.target.address);
            } else if (current.target.diff !== undefined) {
              sidebarDraftStore.detachDiffTab(current.target.diff.diffId);
            }
            const id = current.target.tabId;
            modalState = undefined;
            busy = false;
            renderModal();
            sidebarRight?.close?.(id);
          }}
          onSaveAndClose={() => {
            // 保持同一遮罩节点挂载不卸载，若触发冲突则原地无缝切换为冲突弹窗，零闪烁
            busy = true;
            renderModal();
            const req: UnifiedSaveRequest =
              current.target.kind === 'text'
                ? {
                    kind: 'draft',
                    address: current.target.address,
                    closeTabIdAfterSave: current.target.tabId,
                  }
                : {
                    kind: 'diff',
                    diffId: current.target.diff?.diffId ?? '',
                    closeTabIdAfterSave: current.target.tabId,
                  };
            void runUnifiedSave(req);
          }}
        />
      ) : (
        <SaveConflictModal
          filename={current.filename}
          busy={busy}
          t={t}
          onCancel={dismissModal}
          onOverwrite={() => {
            void (async () => {
              busy = true;
              renderModal();
              const res =
                current.request.kind === 'draft'
                  ? await sidebarDraftStore.saveDraft(current.request.address, true)
                  : await sidebarDraftStore.saveDiff(current.request.diffId, true);
              const resolve = current.resolve;
              const req = current.request;
              modalState = undefined;
              busy = false;
              renderModal();
              if (res.ok) finalizeCloseAfterSave(req);
              resolve(res.ok);
            })();
          }}
          onOpenDiff={() => {
            const resolve = current.resolve;
            const req = current.request;
            modalState = undefined;
            busy = false;
            renderModal();
            if (req.kind === 'draft') {
              const diffRec = sidebarDraftStore.prepareDiffForAddress(req.address);
              if (diffRec !== undefined) openOrFocusDiffTab(sidebarRight, diffRec);
            } else {
              const diffRec = sidebarDraftStore.getDiff(req.diffId);
              if (diffRec !== undefined) {
                void sidebarDraftStore.refreshDiffDisk(diffRec.diffId);
                openOrFocusDiffTab(sidebarRight, diffRec);
              }
            }
            resolve(false);
          }}
        />
      );

    // 统一外层遮罩容器，保证「保存更改 -> 保存冲突」切换时复用同一 DOM 节点不闪烁
    root?.render(
      <div
        className="dsh-sft-modal-backdrop"
        data-dsh-sft-modal-backdrop="true"
        data-dsh-sft-close-dialog={current.mode === 'close' ? 'true' : undefined}
        data-dsh-sft-conflict-dialog={current.mode === 'conflict' ? 'true' : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          current.mode === 'close' ? 'dsh-sft-close-title' : 'dsh-sft-conflict-title'
        }
      >
        {modalBody}
      </div>,
    );
  };

  const runUnifiedSave = async (request: UnifiedSaveRequest): Promise<boolean> => {
    const res =
      request.kind === 'draft'
        ? await sidebarDraftStore.saveDraft(request.address, false)
        : await sidebarDraftStore.saveDiff(request.diffId, false);

    if (res.ok) {
      if (modalState?.mode === 'close') {
        modalState = undefined;
        busy = false;
        renderModal();
      }
      finalizeCloseAfterSave(request);
      return true;
    }

    if (res.conflict === true) {
      const filename =
        request.kind === 'draft'
          ? (sidebarDraftStore.getDraft(request.address)?.basename ?? request.address)
          : (sidebarDraftStore.getDiff(request.diffId)?.basename ?? request.diffId);
      return new Promise<boolean>((resolve) => {
        if (modalState?.mode === 'conflict') modalState.resolve(false);
        modalState = { mode: 'conflict', request, filename, resolve };
        busy = false;
        renderModal();
      });
    }

    if (modalState?.mode === 'close') {
      modalState = undefined;
      busy = false;
      renderModal();
    }
    return false;
  };

  activeSaveDispatcher = runUnifiedSave;

  const interceptTabClose = (event: MouseEvent, tabId: string | null): void => {
    if (tabId === null || tabId === '') return;
    const target = resolveDirtyCloseTarget(sidebarRight, tabId);
    if (target === undefined) {
      const tab = findTabById(sidebarRight, tabId);
      if (tab?.kind === CONFLICT_DIFF_KIND) {
        const rec = sidebarDraftStore.findDiffByTab(tab.id, tab.contentId);
        if (rec !== undefined) sidebarDraftStore.detachDiffTab(rec.diffId);
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (modalState?.mode === 'conflict') modalState.resolve(false);
    modalState = { mode: 'close', target };
    busy = false;
    renderModal();
  };

  const onClickCapture = (event: MouseEvent): void => {
    const el = event.target instanceof Element ? event.target : null;
    const closeBtn = el?.closest('[data-dockkit-tab-close]');
    if (closeBtn === null || closeBtn === undefined) return;
    interceptTabClose(event, closeBtn.getAttribute('data-dockkit-tab-close'));
  };

  const onAuxClickCapture = (event: MouseEvent): void => {
    if (event.button !== 1) return;
    const el = event.target instanceof Element ? event.target : null;
    const tabEl = el?.closest('[data-dockkit-tab]');
    if (tabEl === null || tabEl === undefined) return;
    interceptTabClose(event, tabEl.getAttribute('data-dockkit-tab'));
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && modalState !== undefined && !busy) {
      event.preventDefault();
      dismissModal();
    }
  };

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!sidebarDraftStore.hasAnyDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  };

  document.addEventListener('click', onClickCapture, true);
  document.addEventListener('auxclick', onAuxClickCapture, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('beforeunload', onBeforeUnload);

  return () => {
    if (activeSaveDispatcher === runUnifiedSave) activeSaveDispatcher = undefined;
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('auxclick', onAuxClickCapture, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('beforeunload', onBeforeUnload);
    dismissModal();
  };
}
