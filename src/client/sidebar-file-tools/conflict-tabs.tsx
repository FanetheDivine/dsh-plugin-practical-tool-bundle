/**
 * 独立 Diff Tab（D-017, D-018）：
 * 在当前右侧面板直接作为独立 Tab 打开（不分栏），左侧为只读草稿并在每处差异行旁提供
 * VS Code 风格向右箭头（`→`）整行替换按钮，右侧为可编辑最新磁盘真实文件，
 * 支持 `Ctrl/Cmd+Z` 撤销并通过统一保存入口 `requestUnifiedSave` 落盘。
 */
import {
  classifyFileType,
  FileTypeIcon,
  IconCheckOutlineRegular,
  IconSaveOutlineRegular,
  IconSearchOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { PracticalToolKey } from '../locales.ts';
import { isDiffDirty, sidebarDraftStore } from './draft-store.ts';
import { EditableCodeEditor, resolveEditorLanguage } from './editor-engine.ts';
import { applyLeftLineToRight, computeLineDiff } from './line-diff.ts';
import {
  requestUnifiedSave,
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

/** 从 Tab 参数或绑定索引中解析 diffId。 */
function resolveDiffId(
  tab: SidebarTabRecordLike,
  params: Record<string, unknown> | undefined,
): string | undefined {
  const fromParam = typeof params?.diffId === 'string' ? params.diffId : undefined;
  if (fromParam !== undefined) return fromParam;
  return sidebarDraftStore.findDiffByTab(tab.id, tab.contentId)?.diffId;
}

/** Diff Tab 与向右整行替换箭头样式。 */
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
.dsh-sft-inline-link:disabled {
  opacity: 0.45;
  cursor: default;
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
[data-dsh-sft-diff-left="true"] .cm-content {
  flex: 1 1 0% !important;
  min-width: 0 !important;
}
.dsh-sft-diff-arrow-col {
  flex: 0 0 26px;
  width: 26px;
  position: relative;
  align-self: stretch;
  background: var(--dsw-alias-bg-base, transparent);
  border-left: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
  user-select: none;
  box-sizing: border-box;
}
.dsh-sft-diff-arrow {
  position: absolute;
  left: 0;
  right: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--dsw-alias-state-business-primary, #4176e6);
  font-family: inherit;
  font-size: inherit;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  opacity: 0.86;
  transition: background-color 120ms ease, opacity 120ms ease;
}
.dsh-sft-diff-arrow:hover {
  opacity: 1;
  background: var(--dsw-alias-interactive-bg-hover, rgba(65, 118, 230, 0.14));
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

/** 构造独立 Diff Tab 的标题与正文组件。 */
export function createDiffTabComponents(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
) {
  function ConflictDiffTabTitle({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const diffId = resolveDiffId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = diffId !== undefined ? sidebarDraftStore.getDiff(diffId) : undefined;
    const dirty = isDiffDirty(rec);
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

  function ConflictDiffTabBody({ useTabInfo }: CustomTabSlotProps) {
    const info = useTabInfo();
    const { tab } = info;
    const diffId = resolveDiffId(tab, tab.navigation?.params ?? info.navigation?.params);
    useSyncExternalStore(
      sidebarDraftStore.subscribe,
      sidebarDraftStore.getRevision,
      sidebarDraftStore.getRevision,
    );
    const rec = diffId !== undefined ? sidebarDraftStore.getDiff(diffId) : undefined;
    const leftMountRef = useRef<HTMLDivElement | null>(null);
    const rightMountRef = useRef<HTMLDivElement | null>(null);
    const leftEditorRef = useRef<EditableCodeEditor | null>(null);
    const rightEditorRef = useRef<EditableCodeEditor | null>(null);
    const phrases = useMemo(() => buildSearchPhrases(t), []);

    useEffect(() => {
      if (diffId !== undefined) {
        sidebarDraftStore.bindDiffTab(diffId, tab.id, tab.contentId);
        void sidebarDraftStore.refreshDiffDisk(diffId);
      }
    }, [diffId, tab.contentId, tab.id]);

    // 挂载左右两个 CodeMirror 6 实例（左只读草稿含 → 整行替换槽，右可编辑真实磁盘文件）
    useEffect(() => {
      const leftEl = leftMountRef.current;
      const rightEl = rightMountRef.current;
      const cur = diffId !== undefined ? sidebarDraftStore.getDiff(diffId) : undefined;
      if (leftEl === null || rightEl === null || cur === undefined) return;

      const id = cur.diffId;
      const leftEd = new EditableCodeEditor(leftEl, {
        text: cur.draftText,
        path: cur.path,
        wrap: true,
        readOnly: true,
        phrases,
        onChange: () => undefined,
        onSave: () => undefined,
        applyDiffLineLabel: t('sidebarFileTools.conflict.applyLine'),
        onApplyDiffLine: (lineNumber) => {
          const latest = sidebarDraftStore.getDiff(id);
          const rightEd = rightEditorRef.current;
          if (latest === undefined || latest.readOnly || rightEd === null) return;
          const nextRight = applyLeftLineToRight(latest.draftText, rightEd.getValue(), lineNumber);
          if (nextRight !== rightEd.getValue()) {
            // 走普通编辑事务，天然支持 Ctrl/Cmd+Z 撤销
            rightEd.replaceDocAsUserEdit(nextRight);
          }
        },
      });
      const rightEd = new EditableCodeEditor(rightEl, {
        text: cur.diffRightText,
        path: cur.path,
        wrap: true,
        readOnly: cur.readOnly,
        phrases,
        onChange: (value) => {
          sidebarDraftStore.updateDiffRightText(id, value);
        },
        onSave: () => {
          void requestUnifiedSave({ kind: 'diff', diffId: id });
        },
      });
      leftEditorRef.current = leftEd;
      rightEditorRef.current = rightEd;

      // 柔和双向滚动同步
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
    }, [diffId, phrases]);

    // 外部刷新时同步左右文档内容（用户编辑右侧时不重置光标）
    useEffect(() => {
      if (rec === undefined) return;
      leftEditorRef.current?.setDoc(rec.draftText);
      const rightEd = rightEditorRef.current;
      if (rightEd !== null && rightEd.getValue() !== rec.diffRightText) {
        rightEd.setDoc(rec.diffRightText);
      }
    }, [rec?.draftText, rec?.diffRightText, rec]);

    // 80ms 防抖计算逐行差异高亮与左侧 → 箭头集合
    useEffect(() => {
      if (rec === undefined) return;
      const applyDiffVisuals = (): void => {
        const diff = computeLineDiff(rec.draftText, rec.diffRightText);
        leftEditorRef.current?.setDiffLines(diff.leftChanged, 'dsh-sft-diff-removed');
        leftEditorRef.current?.setDiffApplyLines(rec.readOnly ? new Set() : diff.leftChanged);
        rightEditorRef.current?.setDiffLines(diff.rightChanged, 'dsh-sft-diff-added');
      };
      const timer = setTimeout(applyDiffVisuals, 80);
      return () => clearTimeout(timer);
    }, [rec?.draftText, rec?.diffRightText, rec?.readOnly, rec]);

    if (rec === undefined) {
      return (
        <div className="dsh-sft-empty-state" data-dsh-sft-conflict-empty="true">
          {t('sidebarFileTools.conflict.expired')}
        </div>
      );
    }

    const rightDirty = isDiffDirty(rec);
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
            <button
              type="button"
              className="dsh-sft-inline-link"
              data-dsh-sft-diff-apply-draft="true"
              disabled={rec.readOnly || rec.diffRightText === rec.draftText}
              onClick={() => rightEditorRef.current?.replaceDocAsUserEdit(rec.draftText)}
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
                  onClick={() => void requestUnifiedSave({ kind: 'diff', diffId: rec.diffId })}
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
    ConflictDiffTabTitle,
    ConflictDiffTabBody,
  };
}
