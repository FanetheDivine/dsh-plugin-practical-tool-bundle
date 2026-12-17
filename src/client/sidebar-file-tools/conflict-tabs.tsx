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
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { loadClientChunk } from '../chunk-loader.ts';
import type { PracticalToolKey } from '../locales.ts';
import { isDiffDirty, sidebarDraftStore } from './draft-store.ts';
import type { EditableCodeEditor } from './editor-engine.ts';
import { resolveLanguageLabel } from './language-meta.ts';
import type { applyLeftLineToRight, computeLineDiff } from './line-diff.ts';
import {
  requestUnifiedSave,
  type SidebarRightLike,
  type SidebarTabRecordLike,
} from './tab-title-and-close.tsx';

export { CONFLICT_TABS_CSS } from './sft-styles.ts';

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
    const computeDiffRef = useRef<typeof computeLineDiff | null>(null);
    const [diffReadyTick, setDiffReadyTick] = useState(0);
    const phrases = useMemo(() => buildSearchPhrases(t), []);

    useEffect(() => {
      if (diffId !== undefined) {
        sidebarDraftStore.bindDiffTab(diffId, tab.id, tab.contentId);
        void sidebarDraftStore.refreshDiffDisk(diffId);
      }
    }, [diffId, tab.contentId, tab.id]);

    // 按需加载 client.editor.js 并挂载左右两个 CodeMirror 6 实例
    useEffect(() => {
      const leftEl = leftMountRef.current;
      const rightEl = rightMountRef.current;
      const initial = diffId !== undefined ? sidebarDraftStore.getDiff(diffId) : undefined;
      if (leftEl === null || rightEl === null || initial === undefined) return;

      let disposed = false;
      let leftEd: EditableCodeEditor | null = null;
      let rightEd: EditableCodeEditor | null = null;
      let cleanupScroll: (() => void) | null = null;

      void loadClientChunk<{
        readonly EditableCodeEditor: typeof EditableCodeEditor;
        readonly computeLineDiff: typeof computeLineDiff;
        readonly applyLeftLineToRight: typeof applyLeftLineToRight;
      }>(
        'client.editor.js',
        process.env.VITEST ? () => import('./editor-entry.ts') : undefined,
      ).then(
        ({
          EditableCodeEditor: EditorCtor,
          computeLineDiff: diffFn,
          applyLeftLineToRight: applyFn,
        }) => {
          if (disposed) return;
          const cur = diffId !== undefined ? sidebarDraftStore.getDiff(diffId) : undefined;
          if (cur === undefined) return;
          computeDiffRef.current = diffFn;

          const id = cur.diffId;
          leftEd = new EditorCtor(leftEl, {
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
              const activeRight = rightEditorRef.current;
              if (latest === undefined || latest.readOnly || activeRight === null) return;
              const nextRight = applyFn(latest.draftText, activeRight.getValue(), lineNumber);
              if (nextRight !== activeRight.getValue()) {
                // 走普通编辑事务，天然支持 Ctrl/Cmd+Z 撤销
                activeRight.replaceDocAsUserEdit(nextRight);
              }
            },
          });
          rightEd = new EditorCtor(rightEl, {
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
          const leftScrollDom = leftEd.view.scrollDOM;
          const rightScrollDom = rightEd.view.scrollDOM;
          const onLeftScroll = syncScroll(leftScrollDom, rightScrollDom);
          const onRightScroll = syncScroll(rightScrollDom, leftScrollDom);
          leftScrollDom.addEventListener('scroll', onLeftScroll, { passive: true });
          rightScrollDom.addEventListener('scroll', onRightScroll, { passive: true });
          cleanupScroll = () => {
            leftScrollDom.removeEventListener('scroll', onLeftScroll);
            rightScrollDom.removeEventListener('scroll', onRightScroll);
          };

          setDiffReadyTick((tick) => tick + 1);
        },
        (error: unknown) => {
          if (!disposed) {
            console.error(
              '[dsh-plugin-practical-tool-bundle] client.editor.js failed to load',
              error,
            );
          }
        },
      );

      return () => {
        disposed = true;
        cleanupScroll?.();
        leftEd?.destroy();
        rightEd?.destroy();
        leftEditorRef.current = null;
        rightEditorRef.current = null;
      };
    }, [diffId, phrases]);

    // 外部刷新时同步左右文档内容（用户编辑右侧时不重置光标）
    useEffect(() => {
      void diffReadyTick;
      if (rec === undefined) return;
      leftEditorRef.current?.setDoc(rec.draftText);
      const rightEd = rightEditorRef.current;
      if (rightEd !== null && rightEd.getValue() !== rec.diffRightText) {
        rightEd.setDoc(rec.diffRightText);
      }
    }, [diffReadyTick, rec?.draftText, rec?.diffRightText, rec]);

    // 80ms 防抖计算逐行差异高亮与左侧 → 箭头集合
    useEffect(() => {
      void diffReadyTick;
      const diffFn = computeDiffRef.current;
      if (rec === undefined || diffFn === null) return;
      const applyDiffVisuals = (): void => {
        const diff = diffFn(rec.draftText, rec.diffRightText);
        leftEditorRef.current?.setDiffLines(diff.leftChanged, 'dsh-sft-diff-removed');
        leftEditorRef.current?.setDiffApplyLines(rec.readOnly ? new Set() : diff.leftChanged);
        rightEditorRef.current?.setDiffLines(diff.rightChanged, 'dsh-sft-diff-added');
      };
      const timer = setTimeout(applyDiffVisuals, 80);
      return () => clearTimeout(timer);
    }, [diffReadyTick, rec?.draftText, rec?.diffRightText, rec?.readOnly, rec]);

    if (rec === undefined) {
      return (
        <div className="dsh-sft-empty-state" data-dsh-sft-conflict-empty="true">
          {t('sidebarFileTools.conflict.expired')}
        </div>
      );
    }

    const rightDirty = isDiffDirty(rec);
    const langLabel = resolveLanguageLabel(rec.path);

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
