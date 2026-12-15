/**
 * 顶部文件 Tab 未保存实心圆标题覆盖、Tab 关闭二次确认弹窗与页面离开保护：
 * 1. 通过 `sidebar.right.pane.tab.title` (priority: -2) 在宿主 FileTypeIcon 左侧原生渲染实心圆点。
 * 2. 捕获 `[data-dockkit-tab-close]` 点击与 Tab 中键关闭，仅在存在未保存内容时弹出三选一确认框。
 * 3. 监听 `beforeunload`，存在任意未保存文档时阻止意外关闭或刷新浏览器页面。
 */
import { classifyFileType, FileTypeIcon } from '@deepseek-ai/dsh-client-ui-primitives';
import { useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PracticalToolKey } from '../locales.ts';
import {
  type ConflictRecord,
  isConflictDiffDirty,
  isConflictDraftDirty,
  sidebarDraftStore,
} from './draft-store.ts';

/** 宿主文本预览 Tab 标题槽位键。 */
export const TEXT_PREVIEW_TAB_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview';

/** 自定义冲突草稿 Tab 类型标识。 */
export const CONFLICT_DRAFT_KIND = 'dsh-sft-conflict-draft';

/** 自定义冲突 Diff Tab 类型标识。 */
export const CONFLICT_DIFF_KIND = 'dsh-sft-conflict-diff';

/** 宿主 Tab 记录最小结构。 */
export interface SidebarTabRecordLike {
  readonly id: string;
  readonly kind: string;
  readonly contentId: string;
  readonly title: string;
}

/** 宿主 `ctx.sidebarRight` 运行时最小接口。 */
export interface SidebarRightLike {
  readonly mounted?: { getSnapshot(): string | undefined };
  tabsIn?(sessionId: string): readonly SidebarTabRecordLike[];
  openTab?(
    kind: string,
    options?: {
      readonly replaceTab?: string | undefined;
      readonly params?: Record<string, unknown> | undefined;
    },
  ): void;
  openResource?(address: string, options?: { readonly revealIfOpened?: boolean }): void;
  focus?(tabId: string): void;
  close?(tabId: string): void;
}

/** `sidebar.right.pane.tab.title` 槽位接收的 props 结构。 */
export interface TabTitleSlotProps {
  readonly useTabInfo: () => {
    readonly tab: SidebarTabRecordLike;
  };
}

/**
 * 覆盖宿主文本 Tab 标题芯片：在文件图标左侧按内容实时渲染实心圆点。
 * 仅在当前 Tab 的脏态布尔值变化时重渲染，避免输入期多余更新。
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

/** Tab 实心圆与关闭确认弹窗样式。 */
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
.dsh-sft-tab-dot-conflict {
  background: var(--dsw-alias-state-warning-primary, #d97706);
}
.dsh-sft-tab-file-icon {
  flex-shrink: 0;
  margin-right: 4px;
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
  width: min(400px, calc(100vw - 32px));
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

/** 在当前会话已打开 Tab 中按资源地址查找宿主 `text` Tab。 */
export function findTextTabByAddress(
  sidebarRight: SidebarRightLike | undefined,
  address: string,
): SidebarTabRecordLike | undefined {
  const sessionId = sidebarRight?.mounted?.getSnapshot();
  if (sessionId === undefined || sidebarRight?.tabsIn === undefined) return undefined;
  return sidebarRight
    .tabsIn(sessionId)
    .find((item) => item.kind === 'text' && item.contentId === address);
}

/** 待确认关闭的目标信息。 */
interface PendingCloseTarget {
  readonly tabId: string;
  readonly filename: string;
  readonly kind: 'text' | 'conflict-draft' | 'conflict-diff';
  readonly address: string;
  readonly conflict?: ConflictRecord;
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

  if (tab.kind === CONFLICT_DRAFT_KIND) {
    const conflict = sidebarDraftStore.findConflictByTab(tab.id, tab.contentId);
    if (!isConflictDraftDirty(conflict) || conflict === undefined) return undefined;
    return {
      tabId: tab.id,
      filename: conflict.basename,
      kind: 'conflict-draft',
      address: conflict.address,
      conflict,
    };
  }

  if (tab.kind === CONFLICT_DIFF_KIND) {
    const conflict = sidebarDraftStore.findConflictByTab(tab.id, tab.contentId);
    if (!isConflictDiffDirty(conflict) || conflict === undefined) return undefined;
    return {
      tabId: tab.id,
      filename: conflict.basename,
      kind: 'conflict-diff',
      address: conflict.address,
      conflict,
    };
  }

  return undefined;
}

interface CloseConfirmModalProps {
  readonly target: PendingCloseTarget;
  readonly busy: boolean;
  readonly t: (key: PracticalToolKey) => string;
  readonly onSaveAndClose: () => void;
  readonly onDiscardAndClose: () => void;
  readonly onCancel: () => void;
}

function CloseConfirmModal({
  target,
  busy,
  t,
  onSaveAndClose,
  onDiscardAndClose,
  onCancel,
}: CloseConfirmModalProps) {
  return (
    <div
      className="dsh-sft-modal-backdrop"
      data-dsh-sft-close-dialog="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dsh-sft-close-title"
    >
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
    </div>
  );
}

/**
 * 安装未保存关闭保护：
 * 1. 拦截右侧未保存 Tab 的关闭按钮与中键关闭，弹出三选一确认弹窗。
 * 2. 监听 `beforeunload` 保护浏览器标签页关闭与刷新。
 */
export function installCloseGuard(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => undefined;

  let container: HTMLDivElement | undefined;
  let root: Root | undefined;
  let activeTarget: PendingCloseTarget | undefined;
  let busy = false;

  const closeDialog = (): void => {
    activeTarget = undefined;
    busy = false;
    if (root !== undefined) {
      root.unmount();
      root = undefined;
    }
    if (container !== undefined) {
      container.remove();
      container = undefined;
    }
  };

  const renderDialog = (): void => {
    if (activeTarget === undefined) {
      closeDialog();
      return;
    }
    if (container === undefined) {
      container = document.createElement('div');
      container.setAttribute('data-dsh-sft-modal-host', 'true');
      document.body.appendChild(container);
      root = createRoot(container);
    }
    const target = activeTarget;
    root?.render(
      <CloseConfirmModal
        target={target}
        busy={busy}
        t={t}
        onCancel={closeDialog}
        onDiscardAndClose={() => {
          if (target.kind === 'text') {
            sidebarDraftStore.discardDraft(target.address);
          } else if (target.conflict !== undefined) {
            sidebarDraftStore.detachConflictTab(
              target.conflict.conflictId,
              target.kind === 'conflict-draft' ? 'draft' : 'diff',
            );
          }
          const id = target.tabId;
          closeDialog();
          sidebarRight?.close?.(id);
        }}
        onSaveAndClose={() => {
          void (async () => {
            busy = true;
            renderDialog();
            let ok = false;
            if (target.kind === 'text') {
              const res = await sidebarDraftStore.saveDraft(target.address);
              ok = res.ok;
            } else if (target.conflict !== undefined) {
              ok = await sidebarDraftStore.saveConflict(
                target.conflict.conflictId,
                target.kind === 'conflict-draft' ? 'draft' : 'diff',
                target.kind === 'conflict-draft',
              );
              if (ok) {
                sidebarDraftStore.detachConflictTab(
                  target.conflict.conflictId,
                  target.kind === 'conflict-draft' ? 'draft' : 'diff',
                );
              }
            }
            const id = target.tabId;
            closeDialog();
            if (ok) sidebarRight?.close?.(id);
          })();
        }}
      />,
    );
  };

  const interceptTabClose = (event: MouseEvent, tabId: string | null): void => {
    if (tabId === null || tabId === '') return;
    const target = resolveDirtyCloseTarget(sidebarRight, tabId);
    if (target === undefined) {
      // 干净的冲突草稿/Diff Tab 正常放行关闭并清理记录
      const tab = findTabById(sidebarRight, tabId);
      if (tab?.kind === CONFLICT_DRAFT_KIND || tab?.kind === CONFLICT_DIFF_KIND) {
        const rec = sidebarDraftStore.findConflictByTab(tab.id, tab.contentId);
        if (rec !== undefined) {
          sidebarDraftStore.detachConflictTab(
            rec.conflictId,
            tab.kind === CONFLICT_DRAFT_KIND ? 'draft' : 'diff',
          );
        }
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    activeTarget = target;
    busy = false;
    renderDialog();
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
    if (event.key === 'Escape' && activeTarget !== undefined && !busy) {
      event.preventDefault();
      closeDialog();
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
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('auxclick', onAuxClickCapture, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('beforeunload', onBeforeUnload);
    closeDialog();
  };
}
