/**
 * 冲突分离 Tab 与左右分栏可编辑 Diff Tab：
 * 1. `dsh-sft-conflict-draft`：冲突草稿 Tab，完整保留用户草稿，顶栏同行左侧内联「磁盘已变更 / 对比 Diff / 打开原文件」，释放原文件 Tab 槽位。
 * 2. `dsh-sft-conflict-diff`：左右分栏 Diff Tab，左只读草稿、右可编辑最新磁盘真实文件，120ms 防抖逐行差异高亮并支持一键采纳与手动保存。
 */
import {
  classifyFileType,
  FileTypeIcon,
  IconCheckOutlineRegular,
  IconCopyOutlineRegular,
  IconSaveOutlineRegular,
  IconSearchOutlineRegular,
  Tooltip,
  writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PracticalToolKey } from '../locales.ts';
import {
  type ConflictRecord,
  isConflictDiffDirty,
  isConflictDraftDirty,
  sidebarDraftStore,
} from './draft-store.ts';
import { EditableCodeEditor, resolveEditorLanguage } from './editor-engine.ts';
import { computeLineDiff } from './line-diff.ts';
import {
  CONFLICT_DIFF_KIND,
  findTabById,
  type SidebarRightLike,
  type SidebarTabRecordLike,
} from './tab-title-and-close.tsx';

/** 宿主自定义 Tab 正文与标题槽位接收的 hook props。 */
export interface CustomTabSlotProps {
  readonly useTabInfo: () => {
    readonly tab: SidebarTabRecordLike & {
      readonly navigation?: {
        readonly params?: Record<string, unknown>;
      };
    };
    readonly navigation?: {
      readonly params?: Record<string, unknown>;
    };
  };
}

/** 宿主 `ctx.sidebarRightTabs` 注册接口最小声明。 */
export interface SidebarRightTabRegistryLike {
  register(definition: {
    readonly id: string;
    readonly kind: string;
    readonly multiple?: boolean;
    readonly priority?: 'extension' | 'builtin' | 'fallback';
    readonly title: (address: string) => string;
  }): () => void;
}

/** 从 Tab 参数或绑定索引中解析 conflictId。 */
function resolveConflictId(
  tab: SidebarTabRecordLike,
  params: Record<string, unknown> | undefined,
): string | undefined {
  const fromParam = typeof params?.conflictId === 'string' ? params.conflictId : undefined;
  if (fromParam !== undefined) return fromParam;
  return sidebarDraftStore.findConflictByTab(tab.id, tab.contentId)?.conflictId;
}

/** 冲突草稿与 Diff Tab 专属样式（复用宿主主题变量与行级 Diff 高亮）。 */
export const CONFLICT_TABS_CSS = `
.dsh-sft-inline-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-state-warning-primary, #d97706);
  white-space: nowrap;
  margin-right: 4px;
}
.dsh-sft-inline-tag-error {
  color: var(--dsw-alias-state-error-primary, #d93025);
}
.dsh-sft-inline-tag-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}
.dsh-sft-inline-link {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #61666b);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.dsh-sft-inline-link:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-sft-inline-link-accent {
  color: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 35%, transparent);
}
.dsh-sft-diff-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base, transparent);
}
.dsh-sft-diff-grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}
.dsh-sft-diff-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.dsh-sft-diff-pane + .dsh-sft-diff-pane {
  border-left: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}
.dsh-sft-diff-pane-header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 14px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #7f868d);
  background: var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.04));
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
}
.dsh-sft-diff-removed {
  background: rgba(239, 68, 68, 0.14) !important;
}
.dsh-sft-diff-added {
  background: rgba(34, 197, 94, 0.15) !important;
}
.dsh-sft-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--dsw-alias-label-tertiary, #7f868d);
  font-size: 13px;
}
`;

function buildSearchPhrases(t: (key: PracticalToolKey) => string): Record<string, string> {
  return {
    Find: t('sidebarFileTools.search.find'),
    next: t('sidebarFileTools.search.next'),
    previous: t('sidebarFileTools.search.previous'),
    all: t('sidebarFileTools.search.all'),
    'match case': t('sidebarFileTools.search.matchCase'),
    regexp: t('sidebarFileTools.search.regexp'),
    'by word': t('sidebarFileTools.search.wholeWord'),
    replace: t('sidebarFileTools.search.replace'),
    'replace all': t('sidebarFileTools.search.replaceAll'),
    close: t('sidebarFileTools.search.close'),
  };
}

/** 打开或聚焦冲突记录对应的 Diff Tab。 */
export function openOrFocusDiffTab(
  sidebarRight: SidebarRightLike | undefined,
  record: ConflictRecord,
): void {
  if (record.diffTabId !== undefined && findTabById(sidebarRight, record.diffTabId) !== undefined) {
    sidebarRight?.focus?.(record.diffTabId);
    return;
  }
  sidebarRight?.openTab?.(CONFLICT_DIFF_KIND, {
    params: { conflictId: record.conflictId },
  });
}

/** 构造冲突草稿 Tab 标题与正文组件集合。 */
export function createConflictTabComponents(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
) {
  function ConflictDraftTabTitle({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const conflictId = resolveConflictId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
    const dirty = isConflictDraftDirty(rec);
    const base = rec?.basename ?? tab.title;
    return (
      <>
        {dirty ? (
          <span
            className="dsh-sft-tab-dot dsh-sft-tab-dot-conflict"
            data-dsh-sft-tab-dirty-dot="true"
            aria-hidden="true"
          />
        ) : null}
        <FileTypeIcon kind={classifyFileType(base)} size={16} className="dsh-sft-tab-file-icon" />
        {rec !== undefined ? `${base} · ${t('sidebarFileTools.conflict.draftSuffix')}` : tab.title}
      </>
    );
  }

  function ConflictDiffTabTitle({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const conflictId = resolveConflictId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
    const dirty = isConflictDiffDirty(rec);
    const base = rec?.basename ?? tab.title;
    return (
      <>
        {dirty ? (
          <span className="dsh-sft-tab-dot" data-dsh-sft-tab-dirty-dot="true" aria-hidden="true" />
        ) : null}
        <FileTypeIcon kind={classifyFileType(base)} size={16} className="dsh-sft-tab-file-icon" />
        {rec !== undefined ? `${base} · ${t('sidebarFileTools.conflict.diffSuffix')}` : tab.title}
      </>
    );
  }

  function ConflictDraftTabBody({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const conflictId = resolveConflictId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
    const mountRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<EditableCodeEditor | null>(null);
    const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');

    useEffect(() => {
      if (conflictId !== undefined) {
        sidebarDraftStore.bindConflictDraftTab(conflictId, tab.id, tab.contentId);
      }
    }, [conflictId, tab.contentId, tab.id]);

    const phrases = useMemo(() => buildSearchPhrases(t), []);
    const recRef = useRef(rec);
    recRef.current = rec;

    useEffect(() => {
      const mount = mountRef.current;
      const cur = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
      if (mount === null || cur === undefined) return;
      const instance = new EditableCodeEditor(mount, {
        text: cur.draftText,
        path: cur.path,
        wrap: true,
        readOnly: false,
        phrases,
        onChange: (value) => {
          sidebarDraftStore.updateConflictDraftText(cur.conflictId, value);
        },
        onSave: () => {
          void sidebarDraftStore.saveConflict(cur.conflictId, 'draft', true);
        },
      });
      editorRef.current = instance;
      return () => {
        instance.destroy();
        editorRef.current = null;
      };
    }, [conflictId, phrases]);

    const handleCopy = useCallback(async (): Promise<void> => {
      const text = recRef.current?.draftText ?? '';
      const ok = await writeClipboard(text);
      setCopied(ok ? 'ok' : 'fail');
      setTimeout(() => setCopied('idle'), 1000);
    }, []);

    if (rec === undefined) {
      return (
        <div className="dsh-sft-empty-state" data-dsh-sft-conflict-empty="true">
          {t('sidebarFileTools.conflict.expired')}
        </div>
      );
    }

    const dirty = isConflictDraftDirty(rec);
    const langLabel = resolveEditorLanguage(rec.path).label;
    const copyLabel =
      copied === 'ok'
        ? t('sidebarFileTools.editor.copied')
        : copied === 'fail'
          ? t('sidebarFileTools.editor.copyFailed')
          : t('sidebarFileTools.editor.copy');

    return (
      <div
        className="dsh-sft-editor-shell"
        data-textpreview-body="true"
        data-code-preview="true"
        data-dsh-sft-conflict-draft="true"
        data-dsh-sft-dirty={dirty ? 'true' : 'false'}
      >
        <div className="dsh-sft-toolbar" data-dsh-sft-toolbar="true">
          <span className="dsh-sft-lang">{langLabel}</span>
          <div className="dsh-sft-actions">
            <span className="dsh-sft-inline-tag" data-dsh-sft-conflict-inline="true">
              <span className="dsh-sft-inline-tag-dot" />
              {t('sidebarFileTools.conflict.diskChanged')}
            </span>
            <button
              type="button"
              className="dsh-sft-inline-link dsh-sft-inline-link-accent"
              data-dsh-sft-open-diff="true"
              onClick={() => openOrFocusDiffTab(sidebarRight, rec)}
            >
              {t('sidebarFileTools.conflict.openDiff')}
            </button>
            <button
              type="button"
              className="dsh-sft-inline-link"
              data-dsh-sft-open-original="true"
              onClick={() => sidebarRight?.openResource?.(rec.address)}
            >
              {t('sidebarFileTools.conflict.openOriginal')}
            </button>
            {dirty && !rec.readOnly ? (
              <Tooltip label={t('sidebarFileTools.conflict.overwriteTooltip')} side="bottom" portal>
                <button
                  type="button"
                  className="dsh-sft-action dsh-sft-action-accent"
                  data-dsh-sft-save="true"
                  aria-label={t('sidebarFileTools.conflict.overwriteTooltip')}
                  disabled={rec.saving}
                  onClick={() => void sidebarDraftStore.saveConflict(rec.conflictId, 'draft', true)}
                >
                  <IconSaveOutlineRegular size={14} />
                </button>
              </Tooltip>
            ) : rec.savedFlash ? (
              <Tooltip label={t('sidebarFileTools.editor.saved')} side="bottom" portal>
                <span
                  className="dsh-sft-action"
                  data-dsh-sft-saved-badge="true"
                  role="status"
                  aria-label={t('sidebarFileTools.editor.saved')}
                >
                  <IconCheckOutlineRegular size={14} />
                </span>
              </Tooltip>
            ) : null}
            <Tooltip label={t('sidebarFileTools.editor.search')} side="bottom" portal>
              <button
                type="button"
                className="dsh-sft-action"
                data-dsh-sft-search="true"
                aria-label={t('sidebarFileTools.editor.search')}
                onClick={() => editorRef.current?.openSearch()}
              >
                <IconSearchOutlineRegular size={14} />
              </button>
            </Tooltip>
            <Tooltip label={copyLabel} side="bottom" portal>
              <button
                type="button"
                className="dsh-sft-action"
                data-dsh-sft-copy="true"
                aria-label={copyLabel}
                onClick={() => void handleCopy()}
              >
                {copied === 'ok' ? (
                  <IconCheckOutlineRegular size={14} />
                ) : (
                  <IconCopyOutlineRegular size={14} />
                )}
              </button>
            </Tooltip>
          </div>
        </div>
        <div ref={mountRef} className="dsh-sft-cm-host" data-dsh-sft-cm-host="true" />
      </div>
    );
  }

  function ConflictDiffTabBody({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const conflictId = resolveConflictId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
    const leftMountRef = useRef<HTMLDivElement | null>(null);
    const rightMountRef = useRef<HTMLDivElement | null>(null);
    const leftEditorRef = useRef<EditableCodeEditor | null>(null);
    const rightEditorRef = useRef<EditableCodeEditor | null>(null);
    const recRef = useRef(rec);
    recRef.current = rec;
    const phrases = useMemo(() => buildSearchPhrases(t), []);

    useEffect(() => {
      if (conflictId !== undefined) {
        sidebarDraftStore.bindConflictDiffTab(conflictId, tab.id, tab.contentId);
        void sidebarDraftStore.refreshConflictDisk(conflictId);
      }
    }, [conflictId, tab.contentId, tab.id]);

    // 挂载左右两个 CodeMirror 6 实例（左只读草稿、右可编辑真实磁盘文件）
    useEffect(() => {
      const leftEl = leftMountRef.current;
      const rightEl = rightMountRef.current;
      const cur = conflictId !== undefined ? sidebarDraftStore.getConflict(conflictId) : undefined;
      if (leftEl === null || rightEl === null || cur === undefined) return;

      const leftEd = new EditableCodeEditor(leftEl, {
        text: cur.draftText,
        path: cur.path,
        wrap: true,
        readOnly: true,
        phrases,
        onChange: () => undefined,
        onSave: () => undefined,
      });
      const rightEd = new EditableCodeEditor(rightEl, {
        text: cur.diffRightText,
        path: cur.path,
        wrap: true,
        readOnly: cur.readOnly,
        phrases,
        onChange: (value) => {
          sidebarDraftStore.updateConflictDiffRightText(cur.conflictId, value);
        },
        onSave: () => {
          void sidebarDraftStore.saveConflict(cur.conflictId, 'diff', false);
        },
      });
      leftEditorRef.current = leftEd;
      rightEditorRef.current = rightEd;

      // 柔和双向滚动同步（带防重入锁）
      let syncing = false;
      const syncScroll = (src: HTMLElement, dst: HTMLElement) => () => {
        if (syncing) return;
        syncing = true;
        dst.scrollTop = src.scrollTop;
        requestAnimationFrame(() => {
          syncing = false;
        });
      };
      const onLeftScroll = syncScroll(leftEd.view.scrollDOM, rightEd.view.scrollDOM);
      const onRightScroll = syncScroll(rightEd.view.scrollDOM, leftEd.view.scrollDOM);
      leftEd.view.scrollDOM.addEventListener('scroll', onLeftScroll, { passive: true });
      rightEd.view.scrollDOM.addEventListener('scroll', onRightScroll, { passive: true });

      return () => {
        leftEd.view.scrollDOM.removeEventListener('scroll', onLeftScroll);
        rightEd.view.scrollDOM.removeEventListener('scroll', onRightScroll);
        leftEd.destroy();
        rightEd.destroy();
        leftEditorRef.current = null;
        rightEditorRef.current = null;
      };
    }, [conflictId, phrases]);

    // 外部变动或一键采纳时同步左右文档内容
    useEffect(() => {
      if (rec === undefined) return;
      leftEditorRef.current?.setDoc(rec.draftText);
      rightEditorRef.current?.setDoc(rec.diffRightText);
    }, [rec?.draftText, rec?.diffRightText, rec]);

    // 120ms 防抖计算逐行差异高亮，避免编辑时频繁全量重算
    useEffect(() => {
      if (rec === undefined) return;
      const timer = setTimeout(() => {
        const diff = computeLineDiff(rec.draftText, rec.diffRightText);
        leftEditorRef.current?.setDiffLines(diff.leftChanged, 'dsh-sft-diff-removed');
        rightEditorRef.current?.setDiffLines(diff.rightChanged, 'dsh-sft-diff-added');
      }, 120);
      return () => clearTimeout(timer);
    }, [rec?.draftText, rec?.diffRightText, rec]);

    if (rec === undefined) {
      return (
        <div className="dsh-sft-empty-state" data-dsh-sft-conflict-empty="true">
          {t('sidebarFileTools.conflict.expired')}
        </div>
      );
    }

    const rightDirty = isConflictDiffDirty(rec);
    const langLabel = resolveEditorLanguage(rec.path).label;

    return (
      <div
        className="dsh-sft-diff-shell"
        data-textpreview-body="true"
        data-code-preview="true"
        data-dsh-sft-conflict-diff="true"
        data-dsh-sft-dirty={rightDirty ? 'true' : 'false'}
      >
        <div className="dsh-sft-toolbar" data-dsh-sft-toolbar="true">
          <span className="dsh-sft-lang">
            {rec.basename} · {langLabel}
          </span>
          <div className="dsh-sft-actions">
            {rec.errorCode === 'conflict' ? (
              <span className="dsh-sft-inline-tag dsh-sft-inline-tag-error">
                <span className="dsh-sft-inline-tag-dot" />
                {t('sidebarFileTools.conflict.diskChangedAgain')}
              </span>
            ) : null}
            <button
              type="button"
              className="dsh-sft-inline-link"
              data-dsh-sft-diff-apply-draft="true"
              disabled={rec.readOnly || rec.diffRightText === rec.draftText}
              onClick={() =>
                sidebarDraftStore.updateConflictDiffRightText(rec.conflictId, rec.draftText)
              }
            >
              {t('sidebarFileTools.conflict.applyDraft')}
            </button>
            <button
              type="button"
              className="dsh-sft-inline-link"
              data-dsh-sft-diff-open-original="true"
              onClick={() => sidebarRight?.openResource?.(rec.address)}
            >
              {t('sidebarFileTools.conflict.openOriginal')}
            </button>
            {rightDirty && !rec.readOnly ? (
              <Tooltip label={t('sidebarFileTools.editor.save')} side="bottom" portal>
                <button
                  type="button"
                  className="dsh-sft-action dsh-sft-action-accent"
                  data-dsh-sft-diff-save="true"
                  aria-label={t('sidebarFileTools.editor.save')}
                  disabled={rec.saving}
                  onClick={() =>
                    void sidebarDraftStore.saveConflict(
                      rec.conflictId,
                      'diff',
                      rec.errorCode === 'conflict',
                    )
                  }
                >
                  <IconSaveOutlineRegular size={14} />
                </button>
              </Tooltip>
            ) : rec.savedFlash ? (
              <Tooltip label={t('sidebarFileTools.editor.saved')} side="bottom" portal>
                <span
                  className="dsh-sft-action"
                  data-dsh-sft-saved-badge="true"
                  role="status"
                  aria-label={t('sidebarFileTools.editor.saved')}
                >
                  <IconCheckOutlineRegular size={14} />
                </span>
              </Tooltip>
            ) : null}
            <Tooltip label={t('sidebarFileTools.editor.search')} side="bottom" portal>
              <button
                type="button"
                className="dsh-sft-action"
                data-dsh-sft-search="true"
                aria-label={t('sidebarFileTools.editor.search')}
                onClick={() => rightEditorRef.current?.openSearch()}
              >
                <IconSearchOutlineRegular size={14} />
              </button>
            </Tooltip>
          </div>
        </div>
        <div className="dsh-sft-diff-grid">
          <div className="dsh-sft-diff-pane" data-dsh-sft-diff-left="true">
            <div className="dsh-sft-diff-pane-header">
              <span>{t('sidebarFileTools.conflict.leftPaneLabel')}</span>
            </div>
            <div ref={leftMountRef} className="dsh-sft-cm-host" />
          </div>
          <div className="dsh-sft-diff-pane" data-dsh-sft-diff-right="true">
            <div className="dsh-sft-diff-pane-header">
              <span>{t('sidebarFileTools.conflict.rightPaneLabel')}</span>
            </div>
            <div ref={rightMountRef} className="dsh-sft-cm-host" />
          </div>
        </div>
      </div>
    );
  }

  return {
    ConflictDraftTabTitle,
    ConflictDraftTabBody,
    ConflictDiffTabTitle,
    ConflictDiffTabBody,
  };
}
