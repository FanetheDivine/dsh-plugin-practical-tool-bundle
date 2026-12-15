/**
 * 右侧文档区二态文本编辑器：覆盖宿主「代码」与「纯文本」正文槽位，
 * 提供行号、手动保存、脏状态保护、冲突处理、二态菜单收敛与宿主一致的查找面板。
 */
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

/** 注入编辑器主题与二态菜单收敛样式的 `<style>` id。 */
export const EDITOR_STYLE_ID = 'dsh-sft-editor-style';

/** 标记编辑器存在未保存修改的属性名。 */
export const DIRTY_ATTR = 'data-dsh-sft-dirty';

/** 标记无富预览态文件容器以隐藏模式切换菜单的属性名。 */
export const NO_PREVIEW_ATTR = 'data-dsh-sft-no-preview';

/** 标记三态菜单中冗余「纯文本」项的属性名。 */
export const HIDE_PLAIN_ITEM_ATTR = 'data-dsh-sft-hide-plain-item';

/** 拦截未保存切换预览时派发的自定义事件名。 */
export const UNSAVED_SWITCH_EVENT = 'dsh-sft:unsaved-switch-attempt';

/** 拥有专属富预览态的文本后缀集合。 */
const RICH_PREVIEW_EXTS = new Set(['md', 'markdown', 'html', 'htm', 'svg', 'csv', 'tsv']);

/** 宿主各语言中「纯文本」菜单项的标签文本，用于在三态菜单中收敛为二态。 */
const PLAIN_TEXT_LABELS = new Set([
  '纯文本',
  'plain text',
  'プレーンテキスト',
  'texto plano',
  'texte brut',
  'klartext',
  'обычный текст',
]);

/** 编辑器内联样式：对齐宿主 `--dsw-*` 设计令牌与 CodeMirror 6 顶部查找条。 */
export const EDITOR_STYLE_CSS = [
  `[${NO_PREVIEW_ATTR}="true"] [data-document-viewer-menu] { display: none !important; }`,
  `[${HIDE_PLAIN_ITEM_ATTR}="true"] { display: none !important; }`,
  '.dsh-sft-editor-shell { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--dsw-color-surface-primary, transparent); }',
  '.dsh-sft-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.18)); background: var(--dsw-color-surface-secondary, transparent); flex-shrink: 0; font-size: 12px; }',
  '.dsh-sft-toolbar-group { display: flex; align-items: center; gap: 6px; min-width: 0; }',
  '.dsh-sft-lang { color: var(--dsw-color-text-tertiary, #888); text-transform: uppercase; letter-spacing: 0.04em; font-size: 11px; font-weight: 500; }',
  '.dsh-sft-status { font-size: 11px; padding: 1px 6px; border-radius: 4px; white-space: nowrap; }',
  '.dsh-sft-status-dirty { color: var(--dsw-color-text-warning, #b45309); background: rgba(245, 158, 11, 0.14); }',
  '.dsh-sft-status-saved { color: var(--dsw-color-text-success, #15803d); background: rgba(34, 197, 94, 0.12); }',
  '.dsh-sft-btn { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.24)); background: transparent; color: var(--dsw-color-text-secondary, inherit); font-size: 12px; cursor: pointer; }',
  '.dsh-sft-btn:hover:not(:disabled) { background: var(--dsw-color-surface-hover, rgba(127,127,127,0.12)); color: var(--dsw-color-text-primary, inherit); }',
  '.dsh-sft-btn:disabled { opacity: 0.45; cursor: not-allowed; }',
  '.dsh-sft-btn-primary { background: var(--dsw-color-accent-primary, #3e5ce6); border-color: transparent; color: #fff; }',
  '.dsh-sft-btn-primary:hover:not(:disabled) { opacity: 0.92; background: var(--dsw-color-accent-primary, #3e5ce6); color: #fff; }',
  '.dsh-sft-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 6px 10px; font-size: 12px; border-bottom: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.18)); flex-shrink: 0; }',
  '.dsh-sft-banner-warn { background: rgba(245, 158, 11, 0.12); color: var(--dsw-color-text-primary, inherit); }',
  '.dsh-sft-banner-error { background: rgba(239, 68, 68, 0.12); color: var(--dsw-color-text-danger, #dc2626); }',
  '.dsh-sft-banner-actions { display: flex; align-items: center; gap: 6px; }',
  '.dsh-sft-cm-host { flex: 1 1 auto; min-height: 0; overflow: hidden; }',
  '.dsh-sft-cm-host .cm-editor { height: 100%; font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); font-size: var(--dsh-sft-font-size, 13px); line-height: 1.55; color: var(--dsw-color-text-primary, inherit); background: transparent; }',
  '.dsh-sft-cm-host .cm-editor.cm-focused { outline: none; }',
  '.dsh-sft-cm-host .cm-scroller { overflow: auto; font-family: inherit; }',
  '.dsh-sft-cm-host .cm-content { padding: 8px 0; caret-color: var(--dsw-color-text-primary, currentColor); }',
  '.dsh-sft-cm-host .cm-line { padding: 0 12px; }',
  '.dsh-sft-cm-host .cm-gutters { background: var(--dsw-color-surface-secondary, transparent); color: var(--dsw-color-text-tertiary, #888); border-right: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.18)); }',
  '.dsh-sft-cm-host .cm-lineNumbers .cm-gutterElement { padding: 0 8px 0 12px; min-width: 36px; }',
  '.dsh-sft-cm-host .cm-activeLine { background: var(--dsw-color-surface-hover, rgba(127,127,127,0.08)); }',
  '.dsh-sft-cm-host .cm-activeLineGutter { background: var(--dsw-color-surface-hover, rgba(127,127,127,0.1)); }',
  '.dsh-sft-cm-host .cm-panels { background: var(--dsw-color-surface-secondary, transparent); color: var(--dsw-color-text-primary, inherit); border-bottom: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.18)); }',
  '.dsh-sft-cm-host .cm-search { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 10px; font-size: 12px; }',
  '.dsh-sft-cm-host .cm-search input.cm-textfield { background: var(--dsw-color-surface-primary, transparent); color: inherit; border: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.28)); border-radius: 5px; padding: 3px 6px; font-size: 12px; }',
  '.dsh-sft-cm-host .cm-search button.cm-button { background: transparent; color: inherit; border: 1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.28)); border-radius: 5px; padding: 2px 7px; font-size: 12px; cursor: pointer; }',
  '.dsh-sft-cm-host .cm-search label { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; }',
  '.dsh-sft-cm-host .cm-search button[name="close"] { margin-left: auto; border: none; background: transparent; cursor: pointer; color: inherit; font-size: 14px; }',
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

/** 扫描文档区与弹出菜单，收敛无富预览文件的切换入口及三态菜单中的冗余「纯文本」项。 */
export function syncViewerMenus(root: ParentNode): void {
  const previews = root.querySelectorAll('[data-textpreview-url]');
  for (const el of previews) {
    const url = el.getAttribute('data-textpreview-url') ?? '';
    const parsed = parseFileResourceAddress(url);
    const shouldHideMenu = parsed !== undefined && !hasRichPreview(parsed.path);
    if (shouldHideMenu) {
      if (el.getAttribute(NO_PREVIEW_ATTR) !== 'true') el.setAttribute(NO_PREVIEW_ATTR, 'true');
    } else if (el.hasAttribute(NO_PREVIEW_ATTR)) {
      el.removeAttribute(NO_PREVIEW_ATTR);
    }
  }

  const menus = root.querySelectorAll('[role="menu"]');
  for (const menu of menus) {
    const items = menu.querySelectorAll('[role="menuitem"]');
    if (items.length < 3) continue;
    for (const item of items) {
      const label = (item.textContent ?? '').trim().toLowerCase();
      if (PLAIN_TEXT_LABELS.has(label)) {
        item.setAttribute(HIDE_PLAIN_ITEM_ATTR, 'true');
      }
    }
  }
}

/** 安装编辑器样式、二态视图菜单收敛与未保存切换拦截监听。 */
export function installViewerMenuCoordinator(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  let style = document.getElementById(EDITOR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement('style');
    style.id = EDITOR_STYLE_ID;
    document.head?.appendChild(style);
  }
  style.textContent = EDITOR_STYLE_CSS;

  const onCaptureClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest('[data-document-viewer-menu]');
    if (trigger === null) return;
    const host = trigger.closest('[data-textpreview-state]');
    const dirtyEditor = host?.querySelector(`[${DIRTY_ATTR}="true"]`);
    if (dirtyEditor === null || dirtyEditor === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    dirtyEditor.dispatchEvent(new CustomEvent(UNSAVED_SWITCH_EVENT, { bubbles: true }));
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
      attributeFilter: ['data-textpreview-url', 'aria-expanded'],
    });
  }

  return () => {
    observer?.disconnect();
    document.removeEventListener('click', onCaptureClick, true);
    document.getElementById(EDITOR_STYLE_ID)?.remove();
    for (const el of document.querySelectorAll(`[${NO_PREVIEW_ATTR}]`)) {
      el.removeAttribute(NO_PREVIEW_ATTR);
    }
    for (const el of document.querySelectorAll(`[${HIDE_PLAIN_ITEM_ATTR}]`)) {
      el.removeAttribute(HIDE_PLAIN_ITEM_ATTR);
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
    try {
      await navigator.clipboard.writeText(draftRef.current);
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
    setTimeout(() => setCopied('idle'), 1500);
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

  return (
    <div
      ref={shellRef}
      className="dsh-sft-editor-shell"
      data-dsh-sft-editor="true"
      data-dsh-sft-dirty={dirty ? 'true' : 'false'}
    >
      <div className="dsh-sft-toolbar" data-dsh-sft-toolbar="true">
        <div className="dsh-sft-toolbar-group">
          <span className="dsh-sft-lang">{langLabel}</span>
          {dirty ? (
            <span className="dsh-sft-status dsh-sft-status-dirty" data-dsh-sft-dirty-badge="true">
              {t('sidebarFileTools.editor.unsaved')}
            </span>
          ) : savedFlash ? (
            <span className="dsh-sft-status dsh-sft-status-saved" data-dsh-sft-saved-badge="true">
              {t('sidebarFileTools.editor.saved')}
            </span>
          ) : null}
        </div>
        <div className="dsh-sft-toolbar-group">
          {dirty && !readOnly ? (
            <button
              type="button"
              className="dsh-sft-btn"
              data-dsh-sft-discard="true"
              disabled={saving}
              onClick={handleDiscard}
            >
              {t('sidebarFileTools.editor.discard')}
            </button>
          ) : null}
          {!readOnly ? (
            <button
              type="button"
              className={dirty ? 'dsh-sft-btn dsh-sft-btn-primary' : 'dsh-sft-btn'}
              data-dsh-sft-save="true"
              disabled={!dirty || saving}
              onClick={() => void handleSave(false)}
            >
              {saving ? t('sidebarFileTools.editor.saving') : t('sidebarFileTools.editor.save')}
            </button>
          ) : null}
          <button
            type="button"
            className="dsh-sft-btn"
            data-dsh-sft-search="true"
            aria-label={t('sidebarFileTools.editor.search')}
            title={t('sidebarFileTools.editor.search')}
            onClick={() => editorRef.current?.openSearch()}
          >
            {t('sidebarFileTools.search.find')}
          </button>
          <button
            type="button"
            className="dsh-sft-btn"
            data-dsh-sft-copy="true"
            onClick={() => void handleCopy()}
          >
            {copied === 'ok'
              ? t('sidebarFileTools.editor.copied')
              : copied === 'fail'
                ? t('sidebarFileTools.editor.copyFailed')
                : t('sidebarFileTools.editor.copy')}
          </button>
        </div>
      </div>

      {conflict ? (
        <div
          className="dsh-sft-banner dsh-sft-banner-warn"
          role="alert"
          data-dsh-sft-conflict="true"
        >
          <span>{t('sidebarFileTools.editor.conflict')}</span>
          <div className="dsh-sft-banner-actions">
            <button
              type="button"
              className="dsh-sft-btn"
              data-dsh-sft-reload="true"
              onClick={() => void loadFullFile()}
            >
              {t('sidebarFileTools.editor.reloadDisk')}
            </button>
            <button
              type="button"
              className="dsh-sft-btn dsh-sft-btn-primary"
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
        <div
          className="dsh-sft-banner dsh-sft-banner-warn"
          role="status"
          data-dsh-sft-external="true"
        >
          <span>{t('sidebarFileTools.editor.externalChanged')}</span>
          <div className="dsh-sft-banner-actions">
            <button type="button" className="dsh-sft-btn" onClick={() => void loadFullFile()}>
              {t('sidebarFileTools.editor.reloadDisk')}
            </button>
            <button type="button" className="dsh-sft-btn" onClick={() => setExternalChanged(false)}>
              {t('sidebarFileTools.editor.dismiss')}
            </button>
          </div>
        </div>
      ) : null}

      {switchBlocked ? (
        <div
          className="dsh-sft-banner dsh-sft-banner-warn"
          role="alert"
          data-dsh-sft-switch-guard="true"
        >
          <span>{t('sidebarFileTools.editor.switchBlocked')}</span>
          <div className="dsh-sft-banner-actions">
            <button
              type="button"
              className="dsh-sft-btn dsh-sft-btn-primary"
              disabled={saving}
              onClick={() => void handleSave(false)}
            >
              {t('sidebarFileTools.editor.save')}
            </button>
            <button type="button" className="dsh-sft-btn" onClick={handleDiscard}>
              {t('sidebarFileTools.editor.discard')}
            </button>
            <button type="button" className="dsh-sft-btn" onClick={() => setSwitchBlocked(false)}>
              {t('sidebarFileTools.editor.dismiss')}
            </button>
          </div>
        </div>
      ) : null}

      {errorCode !== undefined ? (
        <div className="dsh-sft-banner dsh-sft-banner-error" role="alert" data-dsh-sft-error="true">
          <span>{t(errorKeyForCode(errorCode))}</span>
          <button type="button" className="dsh-sft-btn" onClick={() => setErrorCode(undefined)}>
            {t('sidebarFileTools.editor.dismiss')}
          </button>
        </div>
      ) : null}

      <div ref={mountRef} className="dsh-sft-cm-host" data-dsh-sft-cm-host="true" />
    </div>
  );
}
