/**
 * 右侧文档区二态文本编辑器：以与 DSH 原版 SourcePreview 一致的视觉呈现覆盖宿主正文槽位，
 * 复用平台图标与 Tooltip、--shiki-token-* 语法配色与右上角悬浮查找卡片；
 * 有渲染预览的文件在顶栏提供渲染名称一键直切按钮，编辑态在查找图标左侧按需展示保存控件。
 */
import {
  IconCheckOutlineRegular,
  IconCopyOutlineRegular,
  IconRefreshOutlineRegular,
  IconSaveOutlineRegular,
  IconSearchOutlineRegular,
  Tooltip,
  writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SIDEBAR_FILE_TOOLS_FILE_PATH } from '../../rows.ts';
import type { NS } from '../locales.ts';
import { EditableCodeEditor, resolveEditorLanguage } from './editor-engine.ts';

/** 相对页面基路径的文本文件读写接口地址。 */
const FILE_API = SIDEBAR_FILE_TOOLS_FILE_PATH.replace(/^\//, '');

/** 宿主文件资源地址前缀。 */
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/';

/** 宿主 `sidebar.right.tab.document` 槽位传入的正文渲染属性最小接口。 */
export interface DocumentBodySlotProps {
  readonly resourceAddress: string;
  readonly content: {
    readonly kind?: string;
    readonly text?: string;
    readonly eof?: boolean;
  };
  readonly wrap: boolean;
  readonly scrollportRef?: (el: HTMLElement | null) => void;
  readonly useTabInfo?: () => {
    readonly tab?: {
      readonly navigation?: {
        readonly params?: Record<string, unknown>;
      };
    };
  };
  readonly t: TranslateNS<typeof NS>;
}

/** 宿主文档区「代码」正文槽位条目 id。 */
export const CODE_BODY_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/code';

/** 宿主文档区「纯文本」正文槽位条目 id。 */
export const PLAIN_BODY_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/text';

/** 覆盖宿主正文条目所用的槽位优先级，高于宿主默认 `0` 与 `-1`。 */
export const SHADOW_PRIORITY = -2;

/** 注入编辑器主题与渲染直切按钮样式的 `<style>` id。 */
export const EDITOR_STYLE_ID = 'dsh-sft-editor-style';

/** 标记编辑器存在未保存修改的属性名。 */
export const DIRTY_ATTR = 'data-dsh-sft-dirty';

/** 标记无富预览态文件容器以隐藏模式切换按钮的属性名。 */
export const NO_PREVIEW_ATTR = 'data-dsh-sft-no-preview';

/** 缓存顶栏渲染按钮展示名称（如 Markdown）的属性名。 */
export const RENDER_LABEL_ATTR = 'data-dsh-sft-render-label';

/** 标记顶栏渲染按钮当前是否处于渲染预览态的属性名。 */
export const RENDER_ACTIVE_ATTR = 'data-dsh-sft-render-active';

/** 记录渲染按钮绑定文件路径的属性名，切文件时刷新渲染标签。 */
const RENDER_PATH_ATTR = 'data-dsh-sft-render-path';

/** 一键直切视图期间用于隐藏宿主门户下拉菜单的根节点属性名。 */
export const SWITCHING_VIEWER_ATTR = 'data-dsh-sft-switching-viewer';

/** 拦截未保存切换预览时派发的自定义事件名。 */
export const UNSAVED_SWITCH_EVENT = 'dsh-sft:unsaved-switch-attempt';

/** 拥有专属富预览态的文本后缀集合。 */
const RICH_PREVIEW_EXTS = new Set(['md', 'markdown', 'html', 'htm', 'svg', 'csv', 'tsv']);

/** 宿主各语言中「代码」与「纯文本」视图标签，避免误记为富渲染名称。 */
const NON_RENDER_LABELS = new Set([
  '代码',
  'code',
  'コード',
  'código',
  'coder',
  '纯文本',
  'plain text',
  'プレーンテキスト',
  'texto plano',
  'texte brut',
  'klartext',
  'обычный текст',
]);

/** 编辑器与顶栏渲染直切按钮样式：完整对齐宿主 SourceBody.module.css 与 --shiki-token-* 配色。 */
export const EDITOR_STYLE_CSS = [
  `[${NO_PREVIEW_ATTR}="true"] [data-document-viewer-menu] { display: none !important; }`,
  `[${SWITCHING_VIEWER_ATTR}="true"] [role="menu"] { opacity: 0 !important; pointer-events: none !important; }`,
  `[data-document-viewer-menu][${RENDER_LABEL_ATTR}] { font-size: 0 !important; gap: 0 !important; }`,
  `[data-document-viewer-menu][${RENDER_LABEL_ATTR}]::after { content: attr(${RENDER_LABEL_ATTR}); font-size: 12px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-secondary); }`,
  `[data-document-viewer-menu][${RENDER_ACTIVE_ATTR}="true"]::after { font-weight: 600; color: var(--dsw-alias-state-business-primary); }`,
  '.dsh-sft-editor-shell { white-space: normal; flex-direction: column; flex: auto; width: 100%; min-width: 0; height: 100%; min-height: 0; display: flex; overflow: hidden; }',
  '.dsh-sft-toolbar { font: 11px/18px var(--dsw-font-family); justify-content: space-between; align-items: center; gap: 12px; padding: 10px 18px 8px 22px; display: flex; flex-shrink: 0; }',
  '.dsh-sft-lang { overflow-wrap: anywhere; min-width: 0; color: var(--dsw-alias-label-tertiary); font-family: var(--ds-font-family-code); }',
  '.dsh-sft-actions { flex: none; gap: 4px; display: flex; align-items: center; }',
  '.dsh-sft-action { border-radius: var(--dsw-radius-sm); width: 24px; height: 24px; color: var(--dsw-alias-label-secondary); cursor: pointer; background: 0 0; border: 0; justify-content: center; align-items: center; padding: 0; display: inline-flex; }',
  '.dsh-sft-action:disabled { opacity: 0.4; cursor: not-allowed; }',
  '.dsh-sft-action-accent { color: var(--dsw-alias-state-business-primary); }',
  '.dsh-sft-dirty-label { display: inline-flex; align-items: center; gap: 5px; font: 11px/18px var(--dsw-font-family); color: var(--dsw-alias-label-tertiary); margin-right: 2px; white-space: nowrap; }',
  '.dsh-sft-dirty-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--dsw-alias-state-business-primary); flex: none; }',
  '.dsh-sft-notice { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; color: var(--dsw-alias-label-secondary); font: var(--dsw-font-markdown-small); margin: 0; padding: 4px 18px 8px 22px; flex-shrink: 0; }',
  '.dsh-sft-notice-error { color: var(--dsw-alias-state-error-primary, #c92a2a); }',
  '.dsh-sft-notice-actions { display: flex; align-items: center; gap: 6px; }',
  '.dsh-sft-notice-btn { min-height: 22px; color: var(--dsw-alias-label-secondary); border-radius: var(--dsw-radius-sm); cursor: pointer; background: 0 0; border: .5px solid var(--dsw-alias-border-l2); padding: 1px 8px; font: inherit; }',
  '.dsh-sft-notice-btn-primary { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); }',
  '.dsh-sft-cm-host { flex: auto; min-width: 0; min-height: 0; position: relative; }',
  '.dsh-sft-cm-host .cm-editor { height: 100%; color: var(--dsw-alias-label-primary); font: var(--dsw-font-markdown-code-block); background: 0 0; }',
  '.dsh-sft-cm-host .cm-cursor { border-left-color: var(--dsw-alias-label-primary); }',
  '.dsh-sft-cm-host .cm-scroller { font: inherit; overflow: auto; }',
  '.dsh-sft-cm-host .cm-content { padding: 12px 0; caret-color: var(--dsw-alias-label-primary); }',
  '.dsh-sft-cm-host .cm-line { padding: 0 16px 0 8px; }',
  '.dsh-sft-cm-host .cm-gutters { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-tertiary); border: 0; }',
  '.dsh-sft-cm-host .cm-lineNumbers .cm-gutterElement { padding: 0 8px 0 16px; }',
  '.dsh-sft-cm-host .cm-selectionBackground, .dsh-sft-cm-host .cm-editor.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground { background: var(--dsw-alias-bg-document-selection); }',
  '.dsh-sft-cm-host .cm-content::selection, .dsh-sft-cm-host .cm-content ::selection { background: var(--dsw-alias-bg-document-selection); }',
  '.dsh-sft-cm-host .cm-searchMatch { background: var(--dsw-alias-bg-document-selection); }',
  '.dsh-sft-cm-host .cm-searchMatch-selected { outline: 1px solid var(--dsw-alias-state-business-primary); }',
  '.dsh-sft-cm-host .cm-panels-top { width: min(400px, 100% - 32px); color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border-radius: var(--dsw-radius-lg); box-shadow: var(--dsw-elevation-panel); border: 0; position: absolute; top: 8px; left: auto; right: 16px; overflow: hidden; z-index: 4; }',
  '.dsh-sft-cm-host .cm-panel.cm-search { font: var(--dsw-font-markdown-small); flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; display: flex; }',
  '.dsh-sft-cm-host .cm-panel.cm-search :is(input, button, label) { font: inherit; margin: 0; }',
  '.dsh-sft-cm-host .cm-panel.cm-search label { white-space: normal; align-items: center; gap: 4px; display: inline-flex; }',
  '.dsh-sft-cm-host .cm-panel.cm-search input[type=checkbox] { accent-color: var(--dsw-alias-state-business-primary); margin: 0; }',
  '.dsh-sft-cm-host .cm-panel.cm-search input[name=search] { width: 0; min-width: 0; color: inherit; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); background: 0 0; flex: 100%; padding: 4px 8px; }',
  '.dsh-sft-cm-host .cm-panel.cm-search button { min-height: 24px; color: var(--dsw-alias-label-secondary); border-radius: var(--dsw-radius-sm); cursor: pointer; background: 0 0; border: 0; padding: 2px 6px; }',
  '.dsh-sft-cm-host .cm-panel.cm-search button[name=close] { width: 24px; margin-left: auto; font-size: 18px; position: static; }',
  '.dsh-sft-cm-host .cm-panel.cm-search :is(br, input[name=replace], button[name=replace], button[name=replaceAll]) { display: none; }',
  '.dsh-sft-cm-host .cm-editor.cm-focused { outline: none; }',
  '.dsh-sft-action:focus-visible, .dsh-sft-cm-host .cm-editor:has(.cm-content:focus-visible), .dsh-sft-cm-host .cm-search :is(input, button):focus-visible { outline: 1px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -1px; }',
  '@media (hover: hover) { .dsh-sft-action:hover:not(:disabled), .dsh-sft-notice-btn:hover:not(:disabled), .dsh-sft-cm-host .cm-panel.cm-search button:hover { background: var(--dsw-alias-interactive-bg-hover); } }',
  '.dsh-sft-cm-host .tok-keyword { color: var(--shiki-token-keyword); }',
  '.dsh-sft-cm-host .tok-comment { color: var(--shiki-token-comment); }',
  '.dsh-sft-cm-host .tok-string, .dsh-sft-cm-host .tok-string2 { color: var(--shiki-token-string); }',
  '.dsh-sft-cm-host .tok-number, .dsh-sft-cm-host .tok-bool, .dsh-sft-cm-host .tok-atom, .dsh-sft-cm-host .tok-typeName, .dsh-sft-cm-host .tok-className { color: var(--shiki-token-constant); }',
  '.dsh-sft-cm-host .tok-punctuation, .dsh-sft-cm-host .tok-operator { color: var(--shiki-token-punctuation); }',
  '.dsh-sft-cm-host .tok-link { color: var(--shiki-token-link); }',
  '.dsh-sft-cm-host .tok-function { color: var(--shiki-token-function); }',
].join('\n');

/** 判断路径是否属于具备专属富预览态的文本文件。 */
export function hasRichPreview(filePath: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return false;
  return RICH_PREVIEW_EXTS.has(base.slice(dot + 1));
}

/** 从宿主 `dsh-resource://file/...` 地址中提取可选会话 id 与目标文件路径。 */
export function parseFileResourceAddress(
  address: string,
): { readonly sessionId?: string | undefined; readonly path: string } | undefined {
  try {
    if (!address.startsWith(FILE_ADDRESS_PREFIX)) return undefined;
    const end = address.search(/[?#]/);
    const [scope, ...rest] = address
      .slice(FILE_ADDRESS_PREFIX.length, end === -1 ? undefined : end)
      .split('/');
    if (scope === 'session') {
      const [id, ...segments] = rest;
      if (id === undefined || id === '' || segments.length === 0) return undefined;
      const sessionId = decodeURIComponent(id);
      const filePath = segments.map(decodeURIComponent).join('/');
      if (sessionId.trim() === '' || filePath.trim() === '') return undefined;
      return { sessionId, path: filePath };
    }
    if (scope === 'absolute') {
      const unc = rest[0] === '' && rest.length > 1;
      const segments = (unc ? rest.slice(1) : rest).map(decodeURIComponent);
      if (segments.length === 0 || segments[0] === '') return undefined;
      if (unc) return { path: `//${segments.join('/')}` };
      const first = segments[0] ?? '';
      return {
        path: /^[A-Za-z]:$/.test(first) ? segments.join('/') : `/${segments.join('/')}`,
      };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** 根据富预览文件扩展名推导兜底渲染标签名称。 */
export function defaultRenderLabelForPath(filePath: string): string {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1) : '';
  switch (ext) {
    case 'md':
    case 'markdown':
      return 'Markdown';
    case 'html':
    case 'htm':
      return 'HTML';
    case 'svg':
      return 'SVG';
    case 'csv':
      return 'CSV';
    case 'tsv':
      return 'TSV';
    default:
      return ext.toUpperCase();
  }
}

/** 扫描文档区，为无富预览文件隐藏切换按钮，为有富预览文件同步渲染名称与高亮状态。 */
export function syncViewerMenus(root: ParentNode): void {
  const previews = root.querySelectorAll('[data-textpreview-url]');
  for (const el of previews) {
    const url = el.getAttribute('data-textpreview-url') ?? '';
    const parsed = parseFileResourceAddress(url);
    const hasPreview = parsed !== undefined && hasRichPreview(parsed.path);
    const trigger = el.querySelector('[data-document-viewer-menu]');

    if (!hasPreview) {
      if (el.getAttribute(NO_PREVIEW_ATTR) !== 'true') el.setAttribute(NO_PREVIEW_ATTR, 'true');
      if (trigger !== null) {
        trigger.removeAttribute(RENDER_LABEL_ATTR);
        trigger.removeAttribute(RENDER_ACTIVE_ATTR);
        trigger.removeAttribute(RENDER_PATH_ATTR);
      }
      continue;
    }

    if (el.hasAttribute(NO_PREVIEW_ATTR)) el.removeAttribute(NO_PREVIEW_ATTR);
    if (trigger === null) continue;

    const isRendered = el.querySelector('[data-dsh-sft-editor="true"]') === null;
    const prevPath = trigger.getAttribute(RENDER_PATH_ATTR);
    const hostText = (trigger.textContent ?? '').trim();
    const isHostRenderLabel = hostText !== '' && !NON_RENDER_LABELS.has(hostText.toLowerCase());

    if (isRendered && isHostRenderLabel) {
      if (trigger.getAttribute(RENDER_LABEL_ATTR) !== hostText) {
        trigger.setAttribute(RENDER_LABEL_ATTR, hostText);
      }
      trigger.setAttribute(RENDER_PATH_ATTR, parsed.path);
    } else if (prevPath !== parsed.path || !trigger.hasAttribute(RENDER_LABEL_ATTR)) {
      trigger.setAttribute(RENDER_LABEL_ATTR, defaultRenderLabelForPath(parsed.path));
      trigger.setAttribute(RENDER_PATH_ATTR, parsed.path);
    }

    const activeFlag = isRendered ? 'true' : 'false';
    if (trigger.getAttribute(RENDER_ACTIVE_ATTR) !== activeFlag) {
      trigger.setAttribute(RENDER_ACTIVE_ATTR, activeFlag);
    }
    trigger.setAttribute('aria-pressed', activeFlag);
  }
}

/** 安装编辑器样式、顶栏渲染名称一键直切按钮与未保存切换拦截监听。 */
export function installViewerMenuCoordinator(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  let style = document.getElementById(EDITOR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement('style');
    style.id = EDITOR_STYLE_ID;
    document.head?.appendChild(style);
  }
  style.textContent = EDITOR_STYLE_CSS;

  let clearSwitchTimer: ReturnType<typeof setTimeout> | undefined;
  const finishSilentSwitch = (): void => {
    if (clearSwitchTimer !== undefined) {
      clearTimeout(clearSwitchTimer);
      clearSwitchTimer = undefined;
    }
    document.documentElement?.removeAttribute(SWITCHING_VIEWER_ATTR);
  };

  /** 在宿主门户菜单挂载瞬间自动点选对侧视图，实现无下拉菜单的一键直切。 */
  const pickOppositeViewer = (wasRendered: boolean, attemptsLeft: number): void => {
    const menus = document.querySelectorAll('[role="menu"]');
    for (const menu of menus) {
      const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      if (items.length < 2) continue;
      let target: HTMLElement | undefined;
      if (wasRendered) {
        target =
          items.find((item) =>
            NON_RENDER_LABELS.has((item.textContent ?? '').trim().toLowerCase()),
          ) ?? items[1];
      } else {
        target =
          items.find(
            (item) => !NON_RENDER_LABELS.has((item.textContent ?? '').trim().toLowerCase()),
          ) ?? items[0];
      }
      target?.click();
      finishSilentSwitch();
      return;
    }
    if (attemptsLeft > 0) {
      setTimeout(() => pickOppositeViewer(wasRendered, attemptsLeft - 1), 16);
    } else {
      finishSilentSwitch();
    }
  };

  const onCaptureClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest('[data-document-viewer-menu]');
    if (trigger === null) return;
    const host = trigger.closest('[data-textpreview-state]');
    const dirtyEditor = host?.querySelector(`[${DIRTY_ATTR}="true"]`);
    if (dirtyEditor !== null && dirtyEditor !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      dirtyEditor.dispatchEvent(new CustomEvent(UNSAVED_SWITCH_EVENT, { bubbles: true }));
      return;
    }
    if (!trigger.hasAttribute(RENDER_LABEL_ATTR)) return;
    const wasRendered = trigger.getAttribute(RENDER_ACTIVE_ATTR) === 'true';
    document.documentElement?.setAttribute(SWITCHING_VIEWER_ATTR, 'true');
    if (clearSwitchTimer !== undefined) clearTimeout(clearSwitchTimer);
    clearSwitchTimer = setTimeout(finishSilentSwitch, 240);
    setTimeout(() => pickOppositeViewer(wasRendered, 10), 0);
  };

  document.addEventListener('click', onCaptureClick, true);
  syncViewerMenus(document);

  let observer: MutationObserver | undefined;
  if (typeof MutationObserver !== 'undefined' && document.body !== null) {
    let scheduled = false;
    observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        syncViewerMenus(document);
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-textpreview-url', 'data-dsh-sft-editor'],
    });
  }

  return () => {
    finishSilentSwitch();
    observer?.disconnect();
    document.removeEventListener('click', onCaptureClick, true);
    document.getElementById(EDITOR_STYLE_ID)?.remove();
    for (const el of document.querySelectorAll(`[${NO_PREVIEW_ATTR}]`)) {
      el.removeAttribute(NO_PREVIEW_ATTR);
    }
    for (const el of document.querySelectorAll(`[${RENDER_LABEL_ATTR}]`)) {
      el.removeAttribute(RENDER_LABEL_ATTR);
      el.removeAttribute(RENDER_ACTIVE_ATTR);
      el.removeAttribute(RENDER_PATH_ATTR);
      el.removeAttribute('aria-pressed');
    }
  };
}

/** 文本读取接口返回结构。 */
interface FileReadPayload {
  readonly ok: boolean;
  readonly text?: string;
  readonly version?: string;
  readonly error?: string;
}

/** 文本保存接口返回结构。 */
interface FileWritePayload {
  readonly ok: boolean;
  readonly version?: string;
  readonly error?: string;
  readonly currentVersion?: string;
}

/** 把宿主文件读写错误码映射为前端字典键。 */
export function errorKeyForCode(
  code: string | undefined,
):
  | 'sidebarFileTools.editor.error.notFound'
  | 'sidebarFileTools.editor.error.permissionDenied'
  | 'sidebarFileTools.editor.error.tooLarge'
  | 'sidebarFileTools.editor.error.notText'
  | 'sidebarFileTools.editor.error.unknown' {
  switch (code) {
    case 'not-found':
      return 'sidebarFileTools.editor.error.notFound';
    case 'permission-denied':
      return 'sidebarFileTools.editor.error.permissionDenied';
    case 'too-large':
      return 'sidebarFileTools.editor.error.tooLarge';
    case 'not-text':
      return 'sidebarFileTools.editor.error.notText';
    default:
      return 'sidebarFileTools.editor.error.unknown';
  }
}

/** 右侧文档区可编辑文本正文，覆盖宿主代码与纯文本槽位。 */
export function EditableDocumentBody(props: DocumentBodySlotProps) {
  const { t } = props;
  const tabInfo = props.useTabInfo?.();
  const targetLineRaw = tabInfo?.tab?.navigation?.params?.line;
  const targetLine =
    typeof targetLineRaw === 'number' && Number.isFinite(targetLineRaw) && targetLineRaw > 0
      ? targetLineRaw
      : undefined;
  const parsed = useMemo(
    () => parseFileResourceAddress(props.resourceAddress),
    [props.resourceAddress],
  );
  const hostText = props.content.text ?? '';

  const [savedText, setSavedText] = useState(hostText);
  const [savedVersion, setSavedVersion] = useState<string | undefined>(undefined);
  const [draftText, setDraftText] = useState(hostText);
  const [readOnly, setReadOnly] = useState(parsed === undefined);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [conflict, setConflict] = useState(false);
  const [externalChanged, setExternalChanged] = useState(false);
  const [switchBlocked, setSwitchBlocked] = useState(false);

  const dirty = draftText !== savedText;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const savedTextRef = useRef(savedText);
  savedTextRef.current = savedText;
  const draftRef = useRef(draftText);
  draftRef.current = draftText;
  const versionRef = useRef(savedVersion);
  versionRef.current = savedVersion;

  const shellRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<EditableCodeEditor | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastAddressRef = useRef<string | undefined>(undefined);
  const lastHostTextRef = useRef<string>(hostText);

  const phrases = useMemo(
    () => ({
      Find: t('sidebarFileTools.search.find'),
      next: t('sidebarFileTools.search.next'),
      previous: t('sidebarFileTools.search.previous'),
      all: t('sidebarFileTools.search.all'),
      'match case': t('sidebarFileTools.search.matchCase'),
      regexp: t('sidebarFileTools.search.regexp'),
      'by word': t('sidebarFileTools.search.wholeWord'),
      close: t('sidebarFileTools.search.close'),
      Replace: t('sidebarFileTools.search.replace'),
      replace: t('sidebarFileTools.search.replace'),
      'replace all': t('sidebarFileTools.search.replaceAll'),
    }),
    [t],
  );

  const loadFullFile = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      if (parsed === undefined) {
        setReadOnly(true);
        return;
      }
      const query = new URLSearchParams({ path: parsed.path });
      if (parsed.sessionId !== undefined) query.set('sessionId', parsed.sessionId);
      try {
        const res = await fetch(`${FILE_API}?${query.toString()}`, {
          cache: 'no-store',
          signal: signal ?? null,
        });
        const body = (await res.json()) as FileReadPayload;
        if (signal?.aborted) return;
        if (!res.ok || !body.ok || typeof body.text !== 'string') {
          setErrorCode(body.error ?? 'unknown');
          if (
            body.error === 'too-large' ||
            body.error === 'not-text' ||
            body.error === 'permission-denied'
          ) {
            setReadOnly(true);
          }
          return;
        }
        setSavedText(body.text);
        setDraftText(body.text);
        setSavedVersion(body.version);
        setReadOnly(false);
        setErrorCode(undefined);
        setConflict(false);
        setExternalChanged(false);
        setSwitchBlocked(false);
        editorRef.current?.setDoc(body.text);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorCode('unknown');
      }
    },
    [parsed],
  );

  const handleSave = useCallback(
    async (force = false): Promise<void> => {
      if (parsed === undefined || readOnly || saving) return;
      if (!force && !dirtyRef.current) return;
      setSaving(true);
      setErrorCode(undefined);
      try {
        const res = await fetch(FILE_API, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId: parsed.sessionId,
            path: parsed.path,
            content: draftRef.current,
            expectedVersion: versionRef.current,
            force,
          }),
        });
        const body = (await res.json()) as FileWritePayload;
        if (res.status === 409 || body.error === 'conflict') {
          setConflict(true);
          return;
        }
        if (!res.ok || !body.ok) {
          setErrorCode(body.error ?? 'unknown');
          return;
        }
        setSavedText(draftRef.current);
        setSavedVersion(body.version);
        setConflict(false);
        setExternalChanged(false);
        setSwitchBlocked(false);
        setSavedFlash(true);
        if (savedTimerRef.current !== undefined) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => setSavedFlash(false), 1800);
      } catch {
        setErrorCode('unknown');
      } finally {
        setSaving(false);
      }
    },
    [parsed, readOnly, saving],
  );

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  const handleDiscard = useCallback((): void => {
    if (externalChanged || conflict) {
      void loadFullFile();
      return;
    }
    setDraftText(savedText);
    setSwitchBlocked(false);
    setErrorCode(undefined);
    editorRef.current?.setDoc(savedText);
  }, [conflict, externalChanged, loadFullFile, savedText]);

  const handleCopy = useCallback(async (): Promise<void> => {
    const ok = await writeClipboard(draftRef.current);
    setCopied(ok ? 'ok' : 'fail');
    setTimeout(() => setCopied('idle'), 1000);
  }, []);

  // 切换文件时拉取全量文本与版本号；同一文件外部刷新时仅在无脏草稿时静默同步
  useEffect(() => {
    const addressChanged = lastAddressRef.current !== props.resourceAddress;
    lastAddressRef.current = props.resourceAddress;
    const prevHostText = lastHostTextRef.current;
    lastHostTextRef.current = hostText;

    if (addressChanged) {
      const controller = new AbortController();
      setSavedText(hostText);
      setDraftText(hostText);
      setSavedVersion(undefined);
      setConflict(false);
      setExternalChanged(false);
      setSwitchBlocked(false);
      setErrorCode(undefined);
      editorRef.current?.setDoc(hostText);
      void loadFullFile(controller.signal);
      return () => {
        controller.abort();
      };
    }

    if (hostText === prevHostText || hostText === savedTextRef.current) return;
    if (dirtyRef.current) {
      setExternalChanged(true);
      return;
    }
    const controller = new AbortController();
    void loadFullFile(controller.signal);
    return () => {
      controller.abort();
    };
  }, [hostText, loadFullFile, props.resourceAddress]);

  // 监听二态切换拦截事件，弹出未保存提醒
  useEffect(() => {
    const shell = shellRef.current;
    if (shell === null) return;
    const onBlocked = (): void => {
      setSwitchBlocked(true);
    };
    shell.addEventListener(UNSAVED_SWITCH_EVENT, onBlocked);
    return () => {
      shell.removeEventListener(UNSAVED_SWITCH_EVENT, onBlocked);
    };
  }, []);

  const initOptsRef = useRef({
    wrap: props.wrap,
    readOnly,
    phrases,
    scrollportRef: props.scrollportRef,
    targetLine,
  });
  initOptsRef.current = {
    wrap: props.wrap,
    readOnly,
    phrases,
    scrollportRef: props.scrollportRef,
    targetLine,
  };

  // 挂载与销毁 CodeMirror 6 实例
  useEffect(() => {
    const mount = mountRef.current;
    if (mount === null) return;
    const init = initOptsRef.current;
    const instance = new EditableCodeEditor(mount, {
      text: draftRef.current,
      path: parsed?.path ?? props.resourceAddress,
      wrap: init.wrap,
      readOnly: init.readOnly,
      phrases: init.phrases,
      onChange: (value) => {
        setDraftText(value);
        setSavedFlash(false);
      },
      onSave: () => {
        void saveRef.current(false);
      },
    });
    editorRef.current = instance;

    init.scrollportRef?.(instance.view.scrollDOM);
    if (init.targetLine !== undefined) instance.revealLine(init.targetLine);

    return () => {
      initOptsRef.current.scrollportRef?.(null);
      instance.destroy();
      editorRef.current = null;
      if (savedTimerRef.current !== undefined) clearTimeout(savedTimerRef.current);
    };
  }, [parsed?.path, props.resourceAddress]);

  // 响应聊天消息行号跳转参数
  useEffect(() => {
    if (targetLine !== undefined) editorRef.current?.revealLine(targetLine);
  }, [targetLine]);

  // 折行、只读与语言短语热更新
  useEffect(() => {
    editorRef.current?.configure({ wrap: props.wrap, readOnly, phrases });
  }, [phrases, props.wrap, readOnly]);

  const langLabel = useMemo(
    () => resolveEditorLanguage(parsed?.path ?? props.resourceAddress).label,
    [parsed?.path, props.resourceAddress],
  );

  if (props.content.kind !== undefined && props.content.kind !== 'text') return null;

  const copyLabel =
    copied === 'ok'
      ? t('sidebarFileTools.editor.copied')
      : copied === 'fail'
        ? t('sidebarFileTools.editor.copyFailed')
        : t('sidebarFileTools.editor.copy');

  return (
    <div
      ref={shellRef}
      className="dsh-sft-editor-shell"
      data-code-preview="true"
      data-dsh-sft-editor="true"
      data-dsh-sft-dirty={dirty ? 'true' : 'false'}
    >
      <div className="dsh-sft-toolbar" data-dsh-sft-toolbar="true">
        <span className="dsh-sft-lang">{langLabel}</span>
        <div className="dsh-sft-actions">
          {dirty && !readOnly ? (
            <>
              <span className="dsh-sft-dirty-label" data-dsh-sft-dirty-badge="true">
                <span className="dsh-sft-dirty-dot" />
                {t('sidebarFileTools.editor.unsaved')}
              </span>
              <Tooltip label={t('sidebarFileTools.editor.discard')} side="bottom" portal>
                <button
                  type="button"
                  className="dsh-sft-action"
                  data-dsh-sft-discard="true"
                  aria-label={t('sidebarFileTools.editor.discard')}
                  disabled={saving}
                  onClick={handleDiscard}
                >
                  <IconRefreshOutlineRegular size={14} />
                </button>
              </Tooltip>
              <Tooltip
                label={
                  saving ? t('sidebarFileTools.editor.saving') : t('sidebarFileTools.editor.save')
                }
                side="bottom"
                portal
              >
                <button
                  type="button"
                  className="dsh-sft-action dsh-sft-action-accent"
                  data-dsh-sft-save="true"
                  aria-label={t('sidebarFileTools.editor.save')}
                  disabled={saving}
                  onClick={() => void handleSave(false)}
                >
                  <IconSaveOutlineRegular size={14} />
                </button>
              </Tooltip>
            </>
          ) : savedFlash ? (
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

      {conflict ? (
        <div className="dsh-sft-notice" role="alert" data-dsh-sft-conflict="true">
          <span>{t('sidebarFileTools.editor.conflict')}</span>
          <div className="dsh-sft-notice-actions">
            <button
              type="button"
              className="dsh-sft-notice-btn"
              data-dsh-sft-reload="true"
              onClick={() => void loadFullFile()}
            >
              {t('sidebarFileTools.editor.reloadDisk')}
            </button>
            <button
              type="button"
              className="dsh-sft-notice-btn dsh-sft-notice-btn-primary"
              data-dsh-sft-overwrite="true"
              disabled={saving}
              onClick={() => void handleSave(true)}
            >
              {t('sidebarFileTools.editor.overwriteSave')}
            </button>
          </div>
        </div>
      ) : null}

      {!conflict && externalChanged ? (
        <div className="dsh-sft-notice" role="status" data-dsh-sft-external="true">
          <span>{t('sidebarFileTools.editor.externalChanged')}</span>
          <div className="dsh-sft-notice-actions">
            <button
              type="button"
              className="dsh-sft-notice-btn"
              onClick={() => void loadFullFile()}
            >
              {t('sidebarFileTools.editor.reloadDisk')}
            </button>
            <button
              type="button"
              className="dsh-sft-notice-btn"
              onClick={() => setExternalChanged(false)}
            >
              {t('sidebarFileTools.editor.dismiss')}
            </button>
          </div>
        </div>
      ) : null}

      {switchBlocked ? (
        <div className="dsh-sft-notice" role="alert" data-dsh-sft-switch-guard="true">
          <span>{t('sidebarFileTools.editor.switchBlocked')}</span>
          <div className="dsh-sft-notice-actions">
            <button
              type="button"
              className="dsh-sft-notice-btn dsh-sft-notice-btn-primary"
              disabled={saving}
              onClick={() => void handleSave(false)}
            >
              {t('sidebarFileTools.editor.save')}
            </button>
            <button type="button" className="dsh-sft-notice-btn" onClick={handleDiscard}>
              {t('sidebarFileTools.editor.discard')}
            </button>
            <button
              type="button"
              className="dsh-sft-notice-btn"
              onClick={() => setSwitchBlocked(false)}
            >
              {t('sidebarFileTools.editor.dismiss')}
            </button>
          </div>
        </div>
      ) : null}

      {errorCode !== undefined ? (
        <div className="dsh-sft-notice dsh-sft-notice-error" role="alert" data-dsh-sft-error="true">
          <span>{t(errorKeyForCode(errorCode))}</span>
          <button
            type="button"
            className="dsh-sft-notice-btn"
            onClick={() => setErrorCode(undefined)}
          >
            {t('sidebarFileTools.editor.dismiss')}
          </button>
        </div>
      ) : null}

      <div ref={mountRef} className="dsh-sft-cm-host" data-dsh-sft-cm-host="true" />
    </div>
  );
}
