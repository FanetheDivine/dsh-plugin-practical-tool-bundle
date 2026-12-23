/**
 * 右侧文档区二态文本编辑器：以与 DSH 原版 SourcePreview 一致的视觉呈现覆盖宿主正文槽位，
 * 复用平台图标与 Tooltip、--shiki-token-* 语法配色与右上角悬浮查找卡片；
 * 有渲染预览的文件在顶栏提供渲染名称一键直切按钮，编辑态在查找图标左侧按需展示保存控件。
 */
import {
  IconCheckOutlineRegular,
  IconCopyOutlineRegular,
  IconSaveOutlineRegular,
  IconSearchOutlineRegular,
  Tooltip,
  writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import {
  type ComponentType,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { loadClientChunk } from '../chunk-loader.ts';
import type { NS } from '../locales.ts';
import { isDraftDirty, parseFileResourceAddress, sidebarDraftStore } from './draft-store.ts';
import type { EditableCodeEditor } from './editor-engine.ts';
import { resolveLanguageLabel } from './language-meta.ts';
import { lineNavigationTracker, resolveNavigationKey } from './line-navigation.ts';
import { revealMarkdownRenderedLine } from './markdown-line-highlight.tsx';
import { isMarkdownFilePath } from './markdown-line-map.ts';
import { type SelectionSummary, summarizeSelection } from './selection-info.ts';
import { CONFLICT_TABS_CSS, DRAFT_PREVIEW_CSS } from './sft-styles.ts';
import { requestUnifiedSave, TAB_AND_DIALOG_CSS } from './tab-title-and-close.tsx';
import { EXIT_DRAFT_PREVIEW_EVENT, textQuoteJumpStore } from './text-quote-jump.ts';
import { reportCodeEditorSelection } from './text-quote-popover.ts';

export { parseFileResourceAddress } from './draft-store.ts';

/** 按需加载未保存草稿富预览组件。 */
function LazyDraftRichPreview(props: { readonly path: string; readonly text: string }) {
  const [Preview, setPreview] = useState<ComponentType<{
    readonly path: string;
    readonly text: string;
  }> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadClientChunk<{
      readonly DraftRichPreview: ComponentType<{ readonly path: string; readonly text: string }>;
    }>(
      'client.sft-draft-preview.js',
      process.env.VITEST ? () => import('./draft-preview.tsx') : undefined,
    ).then((mod) => {
      if (!cancelled) setPreview(() => mod.DraftRichPreview);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (Preview === null) return null;
  return <Preview {...props} />;
}

/** 宿主 `sidebar.right.tab.document` 槽位传入的正文渲染属性最小接口（兼容 text 与 renderer 模式）。 */
export interface DocumentBodySlotProps {
  readonly resourceAddress: string;
  readonly content: {
    readonly kind?: string;
    readonly text?: string;
    readonly eof?: boolean;
    readonly revision?: number;
    readonly loaded?: (version: string) => void;
    readonly failed?: () => void;
  };
  readonly wrap: boolean;
  readonly scrollportRef?: (el: HTMLElement | null) => void;
  readonly useTabInfo?: () => {
    readonly tab?: {
      readonly id?: string;
      readonly navigation?: {
        readonly revision?: number;
        readonly params?: Record<string, unknown>;
      };
    };
  };
  readonly t: TranslateNS<typeof NS>;
}

/** 宿主文档区「代码」正文槽位条目 id（供未知无后缀文件兜底）。 */
export const CODE_BODY_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/code';

/** 宿主文档区「纯文本」正文槽位条目 id（供未知无后缀文件兜底）。 */
export const PLAIN_BODY_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/text';

/** 零 loading 常规文本编辑器渲染器 id（priority: extension, loading: renderer）。 */
export const EDITABLE_TEXT_RENDERER_ID = 'dsh-plugin-practical-tool-bundle/editable-text';

/** 零 loading 富预览源码编辑器渲染器 id（priority: builtin, loading: renderer，供 Markdown 等一键切至编辑态）。 */
export const EDITABLE_RICH_SOURCE_RENDERER_ID =
  'dsh-plugin-practical-tool-bundle/editable-rich-source';

/** 富预览源码渲染器的菜单项标识（用于无下拉直切优先命中零 loading 渲染器）。 */
export const EDITABLE_SOURCE_MENU_LABEL = '源码';

/** 覆盖宿主正文条目所用的槽位优先级，高于宿主默认 `0` 与 `-1`。 */
export const SHADOW_PRIORITY = -2;

/** 由 `loading: 'renderer'` 接管的常规非富预览文本后缀，彻底消除编辑与 Ctrl+S 时的宿主 loading。 */
export const EDITABLE_TEXT_EXTENSIONS: readonly string[] = [
  'txt',
  'text',
  'log',
  'yaml',
  'yml',
  'json',
  'jsonc',
  'jsonl',
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'pyw',
  'pyi',
  'css',
  'scss',
  'sass',
  'less',
  'xml',
  'xsd',
  'xsl',
  'plist',
  'sql',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'psm1',
  'bat',
  'cmd',
  'toml',
  'ini',
  'conf',
  'cfg',
  'env',
  'properties',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'scala',
  'c',
  'h',
  'cpp',
  'cc',
  'cxx',
  'hpp',
  'cs',
  'rb',
  'php',
  'lua',
  'swift',
  'm',
  'mm',
  'dart',
  'vue',
  'svelte',
  'astro',
  'graphql',
  'gql',
  'proto',
  'prisma',
  'tf',
  'tfvars',
  'hcl',
  'dockerfile',
  'gitignore',
  'gitattributes',
  'dockerignore',
  'editorconfig',
  'npmrc',
  'nvmrc',
  'eslintrc',
  'prettierrc',
  'babelrc',
  'lock',
  'mdx',
  'rst',
  'tex',
  'bib',
  'r',
  'jl',
  'ex',
  'exs',
  'erl',
  'hs',
  'ml',
  'clj',
  'vim',
  'diff',
  'patch',
  'cmake',
  'gradle',
  'groovy',
  'nix',
  'zig',
  'sol',
  'wgsl',
  'glsl',
  'hlsl',
];

/** 具备宿主富渲染预览的文本后缀，由 builtin 优先级 renderer 承接未渲染编辑态。 */
export const RICH_PREVIEW_EXTENSIONS: readonly string[] = [
  'md',
  'markdown',
  'html',
  'htm',
  'svg',
  'csv',
  'tsv',
];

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

/** 标记当前编辑器正原地渲染未保存临时草稿的属性名。 */
export const DRAFT_PREVIEW_ATTR = 'data-dsh-sft-draft-preview';

/** 切换临时草稿实时渲染态时派发的自定义事件名。 */
export const TOGGLE_DRAFT_PREVIEW_EVENT = 'dsh-sft:toggle-draft-preview';

/** 拥有专属富预览态的文本后缀集合。 */
const RICH_PREVIEW_EXTS = new Set(RICH_PREVIEW_EXTENSIONS);

/** 宿主各语言中「代码」「纯文本」与本插件零 loading「源码」视图标签，避免误记为富渲染名称。 */
const NON_RENDER_LABELS = new Set([
  EDITABLE_SOURCE_MENU_LABEL.toLowerCase(),
  'source',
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
  `[data-textpreview-body]:has([data-dsh-sft-editor="true"]) > [data-document-loading="true"] { display: none !important; }`,
  `[${NO_PREVIEW_ATTR}="true"] [data-document-viewer-menu] { display: none !important; }`,
  `[${SWITCHING_VIEWER_ATTR}="true"] [role="menu"] { opacity: 0 !important; pointer-events: none !important; }`,
  `[data-document-viewer-menu][${RENDER_LABEL_ATTR}] { font-size: 0 !important; gap: 0 !important; }`,
  `[data-document-viewer-menu][${RENDER_LABEL_ATTR}]::after { content: attr(${RENDER_LABEL_ATTR}); font-size: 12px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-secondary); }`,
  `[data-document-viewer-menu][${RENDER_ACTIVE_ATTR}="true"]::after { font-weight: 600; color: var(--dsw-alias-state-business-primary); }`,
  '.dsh-sft-editor-shell { white-space: normal; flex-direction: column; flex: auto; width: 100%; min-width: 0; height: 100%; min-height: 0; display: flex; overflow: hidden; }',
  '.dsh-sft-toolbar { font: 11px/18px var(--dsw-font-family); justify-content: space-between; align-items: center; gap: 12px; padding: 10px 18px 8px 22px; display: flex; flex-shrink: 0; }',
  '.dsh-sft-toolbar-main { flex: 1 1 auto; min-width: 0; gap: 8px; align-items: center; display: flex; }',
  '.dsh-sft-lang { flex: none; overflow-wrap: anywhere; min-width: 0; color: var(--dsw-alias-label-tertiary); font-family: var(--ds-font-family-code); }',
  '.dsh-sft-selection-info { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font-weight: 600; font-family: var(--ds-font-family-code); }',
  '.dsh-sft-actions { flex: none; gap: 4px; display: flex; align-items: center; }',
  '.dsh-sft-action { border-radius: var(--dsw-radius-sm); width: 24px; height: 24px; color: var(--dsw-alias-label-secondary); cursor: pointer; background: 0 0; border: 0; justify-content: center; align-items: center; padding: 0; display: inline-flex; }',
  '.dsh-sft-action:disabled { opacity: 0.4; cursor: not-allowed; }',
  '.dsh-sft-action-accent { color: var(--dsw-alias-state-business-primary); }',
  '.dsh-sft-cm-host { flex: auto; min-width: 0; min-height: 0; position: relative; }',
  '.dsh-sft-cm-host .cm-editor { height: 100%; color: var(--dsw-alias-label-primary); font-family: var(--ds-font-family-code); font-size: var(--dsh-content-font-size, 14px); line-height: 1.6; background: 0 0; }',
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
  '.dsh-sft-cm-host .tok-keyword, .dsh-sft-cm-host .tok-meta { color: var(--shiki-token-keyword); }',
  '.dsh-sft-cm-host .tok-comment { color: var(--shiki-token-comment); }',
  '.dsh-sft-cm-host .tok-string, .dsh-sft-cm-host .tok-string2 { color: var(--shiki-token-string); }',
  '.dsh-sft-cm-host .tok-number, .dsh-sft-cm-host .tok-bool, .dsh-sft-cm-host .tok-atom, .dsh-sft-cm-host .tok-literal, .dsh-sft-cm-host .tok-typeName, .dsh-sft-cm-host .tok-tagName, .dsh-sft-cm-host .tok-className, .dsh-sft-cm-host .tok-labelName, .dsh-sft-cm-host .tok-namespace, .dsh-sft-cm-host .tok-variableName2 { color: var(--shiki-token-constant); }',
  '.dsh-sft-cm-host .tok-punctuation, .dsh-sft-cm-host .tok-operator { color: var(--shiki-token-punctuation); }',
  '.dsh-sft-cm-host .tok-link, .dsh-sft-cm-host .tok-url, .dsh-sft-cm-host .tok-propertyName { color: var(--shiki-token-link); }',
  '.dsh-sft-cm-host .tok-function, .dsh-sft-cm-host .tok-macroName { color: var(--shiki-token-function); }',
  '.dsh-sft-cm-host .tok-attributeName { color: var(--shiki-token-parameter); }',
  '.dsh-sft-cm-host .tok-invalid { color: var(--dsw-alias-state-error-primary, var(--shiki-token-keyword)); }',
  '.dsh-sft-cm-host [data-textpreview-mark] { animation: dsh-sft-reveal-line-a 2s ease-in forwards; }',
  '.dsh-sft-cm-host [data-textpreview-mark][data-dsh-sft-mark-phase="b"] { animation-name: dsh-sft-reveal-line-b; }',
  '[data-document-markdown] [data-dsh-sft-md-mark], [data-document-markdown] tr[data-dsh-sft-md-mark] > :is(th, td) { border-radius: var(--dsw-radius-sm, 4px); animation: dsh-sft-reveal-line-a 2s ease-in forwards; }',
  '[data-document-markdown] [data-dsh-sft-md-mark][data-dsh-sft-mark-phase="b"], [data-document-markdown] tr[data-dsh-sft-md-mark][data-dsh-sft-mark-phase="b"] > :is(th, td) { animation-name: dsh-sft-reveal-line-b; }',
  '@keyframes dsh-sft-reveal-line-a { 0%, 30% { background: var(--dsw-alias-interactive-bg-hover-accent); } to { background: transparent; } }',
  '@keyframes dsh-sft-reveal-line-b { 0%, 30% { background: var(--dsw-alias-interactive-bg-hover-accent); } to { background: transparent; } }',
].join('\n');

/** 判断路径是否属于具备专属富预览态的文本文件。 */
export function hasRichPreview(filePath: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return false;
  return RICH_PREVIEW_EXTS.has(base.slice(dot + 1));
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

    const editorEl = el.querySelector('[data-dsh-sft-editor="true"]');
    const isRendered = editorEl === null || editorEl.getAttribute?.(DRAFT_PREVIEW_ATTR) === 'true';
    const prevPath = trigger.getAttribute(RENDER_PATH_ATTR);
    const hostText = (trigger.textContent ?? '').trim();
    const isHostRenderLabel = hostText !== '' && !NON_RENDER_LABELS.has(hostText.toLowerCase());

    if (isRendered && isHostRenderLabel) {
      if (trigger.getAttribute(RENDER_LABEL_ATTR) !== hostText) {
        trigger.setAttribute(RENDER_LABEL_ATTR, hostText);
      }
      if (trigger.getAttribute(RENDER_PATH_ATTR) !== parsed.path) {
        trigger.setAttribute(RENDER_PATH_ATTR, parsed.path);
      }
    } else if (prevPath !== parsed.path || !trigger.hasAttribute(RENDER_LABEL_ATTR)) {
      const nextLabel = defaultRenderLabelForPath(parsed.path);
      if (trigger.getAttribute(RENDER_LABEL_ATTR) !== nextLabel) {
        trigger.setAttribute(RENDER_LABEL_ATTR, nextLabel);
      }
      if (trigger.getAttribute(RENDER_PATH_ATTR) !== parsed.path) {
        trigger.setAttribute(RENDER_PATH_ATTR, parsed.path);
      }
    }

    const activeFlag = isRendered ? 'true' : 'false';
    if (trigger.getAttribute(RENDER_ACTIVE_ATTR) !== activeFlag) {
      trigger.setAttribute(RENDER_ACTIVE_ATTR, activeFlag);
    }
    if (trigger.getAttribute('aria-pressed') !== activeFlag) {
      trigger.setAttribute('aria-pressed', activeFlag);
    }
  }
}

/** 当前已安装的视图菜单协调器重连钩子，供编辑器挂载时自愈同步右侧栏监听。 */
let coordinatorEnsureHook: (() => void) | undefined;

/** 安装编辑器样式、顶栏渲染名称一键直切按钮与未保存切换拦截监听。 */
export function installViewerMenuCoordinator(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  let style = document.getElementById(EDITOR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement('style');
    style.id = EDITOR_STYLE_ID;
    document.head?.appendChild(style);
  }
  style.textContent = `${EDITOR_STYLE_CSS}\n${TAB_AND_DIALOG_CSS}\n${CONFLICT_TABS_CSS}\n${DRAFT_PREVIEW_CSS}`;

  let disposed = false;
  let clearSwitchTimer: ReturnType<typeof setTimeout> | undefined;
  let ensureRightbar = (): void => undefined;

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
        // 优先命中本插件注册的零 loading「源码」renderer 项，避免切回编辑态出现宿主 loading
        target =
          items.find(
            (item) =>
              (item.textContent ?? '').trim().toLowerCase() ===
              EDITABLE_SOURCE_MENU_LABEL.toLowerCase(),
          ) ??
          items.find((item) =>
            NON_RENDER_LABELS.has((item.textContent ?? '').trim().toLowerCase()),
          ) ??
          items[1];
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
    ensureRightbar();
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest('[data-document-viewer-menu]');
    if (trigger === null) return;
    const host = trigger.closest('[data-textpreview-state]');
    const editorEl = host?.querySelector('[data-dsh-sft-editor="true"]');
    // 未保存态（或已处于临时草稿渲染态）点击渲染按钮：不要求保存，直接原地实时渲染编辑中的临时内容
    if (
      editorEl !== null &&
      editorEl !== undefined &&
      (editorEl.getAttribute(DIRTY_ATTR) === 'true' ||
        editorEl.getAttribute(DRAFT_PREVIEW_ATTR) === 'true')
    ) {
      event.preventDefault();
      event.stopPropagation();
      editorEl.dispatchEvent(new CustomEvent(TOGGLE_DRAFT_PREVIEW_EVENT, { bubbles: true }));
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

  let rightbarObserver: MutationObserver | undefined;
  let frameObserver: MutationObserver | undefined;
  let portalObserver: MutationObserver | undefined;
  let waitObserver: MutationObserver | undefined;
  let observedRightbar: Element | null = null;
  let observedFrame: Element | null = null;

  if (typeof MutationObserver !== 'undefined') {
    let scheduled = false;
    let waitedTargets = new WeakSet<Element>();
    const isViewerNode = (node: Node): boolean => {
      if (!(node instanceof Element)) return false;
      if (
        node.matches('[data-textpreview-url], [data-dsh-sft-editor], [data-document-viewer-menu]')
      ) {
        return true;
      }
      if (node.closest('[data-textpreview-url]') !== null) return true;
      return (
        node.querySelector(
          '[data-textpreview-url], [data-dsh-sft-editor], [data-document-viewer-menu]',
        ) !== null
      );
    };

    const scheduleSync = (): void => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        syncViewerMenus(document);
      });
    };

    const handleRecords = (records: readonly MutationRecord[]): void => {
      let relevant = false;
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.target instanceof Element && isViewerNode(record.target)) {
            relevant = true;
            break;
          }
          continue;
        }
        if (record.type !== 'childList') continue;
        if (
          record.target instanceof Element &&
          record.target.closest('[data-textpreview-url]') !== null
        ) {
          relevant = true;
          break;
        }
        for (const node of record.addedNodes) {
          if (isViewerNode(node)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
        for (const node of record.removedNodes) {
          if (isViewerNode(node)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
      }
      if (relevant) scheduleSync();
    };

    const findRightbar = (): Element | null =>
      typeof document.querySelector === 'function'
        ? document.querySelector('[data-rightbar-col]')
        : null;

    const detachRightbar = (): void => {
      rightbarObserver?.disconnect();
      frameObserver?.disconnect();
      observedRightbar = null;
      observedFrame = null;
    };

    const stopShallowWait = (): void => {
      waitObserver?.disconnect();
      waitObserver = undefined;
      waitedTargets = new WeakSet<Element>();
    };

    /** 浅层监听 body 直接子容器及其直接子级（最多两层且全部 subtree: false），绝不监听深层子树。 */
    const armShallowWait = (): void => {
      if (disposed || document.body === null) return;
      if (waitObserver === undefined) {
        waitObserver = new MutationObserver(() => {
          syncRightbarBinding();
        });
      }
      const watchShallow = (el: Element): void => {
        if (waitedTargets.has(el)) return;
        waitedTargets.add(el);
        waitObserver?.observe(el, { childList: true, subtree: false });
      };
      const bodyChildren = (document.body as { readonly children?: ArrayLike<Element> }).children;
      if (bodyChildren === undefined) return;
      for (let i = 0; i < bodyChildren.length; i += 1) {
        const rootChild = bodyChildren[i];
        if (rootChild === undefined) continue;
        watchShallow(rootChild);
        const frameChildren = (rootChild as { readonly children?: ArrayLike<Element> }).children;
        if (frameChildren === undefined) continue;
        for (let j = 0; j < frameChildren.length; j += 1) {
          const frameChild = frameChildren[j];
          if (frameChild !== undefined) watchShallow(frameChild);
        }
      }
    };

    const bindRightbar = (rightbar: Element): void => {
      if (observedRightbar === rightbar && rightbar.isConnected !== false) return;
      detachRightbar();
      stopShallowWait();
      observedRightbar = rightbar;
      rightbarObserver?.observe(rightbar, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-textpreview-url', 'data-dsh-sft-editor', DRAFT_PREVIEW_ATTR],
      });
      const parent =
        (rightbar as { readonly parentElement?: Element | null }).parentElement ?? null;
      if (parent !== null && parent !== document.body && parent !== document.documentElement) {
        observedFrame = parent;
        frameObserver?.observe(parent, { childList: true, subtree: false });
      }
      syncViewerMenus(document);
    };

    const syncRightbarBinding = (): void => {
      if (disposed) return;
      const current = findRightbar();
      if (current === null) {
        if (observedRightbar !== null) detachRightbar();
        armShallowWait();
        return;
      }
      if (current !== observedRightbar || observedRightbar.isConnected === false) {
        bindRightbar(current);
      } else if (observedFrame === null) {
        const parent =
          (current as { readonly parentElement?: Element | null }).parentElement ?? null;
        if (parent !== null && parent !== document.body && parent !== document.documentElement) {
          observedFrame = parent;
          frameObserver?.observe(parent, { childList: true, subtree: false });
        }
      }
    };

    ensureRightbar = syncRightbarBinding;
    coordinatorEnsureHook = syncRightbarBinding;

    rightbarObserver = new MutationObserver((records) => {
      if (observedRightbar !== null && observedRightbar.isConnected === false) {
        syncRightbarBinding();
      }
      handleRecords(records);
    });

    // 浅层监听 [data-rightbar-col] 父容器，仅感知右侧栏容器本身的卸载与重建
    frameObserver = new MutationObserver(() => {
      syncRightbarBinding();
    });

    const initialRightbar = findRightbar();
    if (initialRightbar !== null) {
      bindRightbar(initialRightbar);
    } else {
      armShallowWait();
    }

    if (document.body !== null) {
      // 仅对 body 直接子节点做浅层监听，捕获挂到顶层的文档菜单 Portal 弹层及顶层右栏容器出现，隔离聊天区深层更新
      portalObserver = new MutationObserver((records) => {
        if (observedRightbar === null || observedRightbar.isConnected === false) {
          syncRightbarBinding();
        }
        let relevant = false;
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (isViewerNode(node)) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
          for (const node of record.removedNodes) {
            if (isViewerNode(node)) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
        }
        if (relevant) scheduleSync();
      });
      portalObserver.observe(document.body, { childList: true, subtree: false });
    }
  }

  return () => {
    disposed = true;
    if (coordinatorEnsureHook === ensureRightbar) coordinatorEnsureHook = undefined;
    finishSilentSwitch();
    waitObserver?.disconnect();
    frameObserver?.disconnect();
    rightbarObserver?.disconnect();
    portalObserver?.disconnect();
    observedRightbar = null;
    observedFrame = null;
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

/** 仅在页面可见且存在未保存编辑时运行的低频磁盘核验兜底间隔。 */
const DIRTY_WATCH_FALLBACK_MS = 4000;

/** 渲染编辑态主选区信息，文案随宿主语言切换。 */
export function SelectionInfoBadge({
  info,
  t,
}: {
  readonly info: SelectionSummary;
  readonly t: TranslateNS<typeof NS>;
}) {
  return (
    <span className="dsh-sft-selection-info" data-dsh-sft-selection-info="true">
      {t('sidebarFileTools.editor.selectionInfo', { count: info.count, range: info.range })}
    </span>
  );
}

/** 右侧文档区可编辑文本正文，覆盖宿主代码与纯文本槽位。 */
export function EditableDocumentBody(props: DocumentBodySlotProps) {
  const { t } = props;
  const tabInfo = props.useTabInfo?.();
  const navKey = resolveNavigationKey(tabInfo?.tab?.id, props.resourceAddress);
  const navRevision = tabInfo?.tab?.navigation?.revision;
  const targetLineRaw = tabInfo?.tab?.navigation?.params?.line;
  const parsed = useMemo(
    () => parseFileResourceAddress(props.resourceAddress),
    [props.resourceAddress],
  );
  const hostText = props.content.text ?? '';

  const initialDraft = sidebarDraftStore.ensureDraft(
    props.resourceAddress,
    hostText,
    parsed === undefined,
  );

  useSyncExternalStore(
    sidebarDraftStore.subscribe,
    sidebarDraftStore.getRevision,
    sidebarDraftStore.getRevision,
  );
  const draft = sidebarDraftStore.getDraft(props.resourceAddress) ?? initialDraft;
  const dirty = isDraftDirty(draft);
  const readOnly = draft.readOnly;

  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [previewDraft, setPreviewDraft] = useState(false);
  const [selectionInfo, setSelectionInfo] = useState<SelectionSummary | null>(null);
  const [editorReadyTick, setEditorReadyTick] = useState(0);

  const jumpRevision = useSyncExternalStore(
    textQuoteJumpStore.subscribe,
    textQuoteJumpStore.getRevision,
    textQuoteJumpStore.getRevision,
  );

  const shellRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<EditableCodeEditor | null>(null);
  const selectingJumpRef = useRef(false);
  const suppressedJumpRangeRef = useRef<{ readonly from: number; readonly to: number } | null>(
    null,
  );
  const lastAddressRef = useRef<string>(props.resourceAddress);
  const lastHostTextRef = useRef<string>(hostText);
  const switchedToMdRenderRevRef = useRef<number | undefined>(undefined);
  const draftRef = useRef(draft);
  draftRef.current = draft;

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

  const handleSave = useCallback(async (): Promise<void> => {
    await requestUnifiedSave({ kind: 'draft', address: props.resourceAddress });
  }, [props.resourceAddress]);

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  const handleCopy = useCallback(async (): Promise<void> => {
    const ok = await writeClipboard(draftRef.current.draftText);
    setCopied(ok ? 'ok' : 'fail');
    setTimeout(() => setCopied('idle'), 1000);
  }, []);

  const hostTextRef = useRef<string>(hostText);
  hostTextRef.current = hostText;

  // 首次挂载拉取全量内容与版本；组件重挂时复用持久草稿并做防抖磁盘核验，杜绝丢稿与闪烁
  useEffect(() => {
    coordinatorEnsureHook?.();
    const cur = sidebarDraftStore.ensureDraft(
      props.resourceAddress,
      hostTextRef.current,
      parsed === undefined,
    );
    lastAddressRef.current = props.resourceAddress;
    lastHostTextRef.current = hostTextRef.current;
    setPreviewDraft(false);
    setSelectionInfo(null);
    sidebarDraftStore.scheduleDiskCheck(props.resourceAddress, cur.loaded ? 150 : 0);
  }, [parsed, props.resourceAddress]);

  const rendererRevision = props.content.kind === 'renderer' ? props.content.revision : undefined;
  const rendererLoaded = props.content.kind === 'renderer' ? props.content.loaded : undefined;
  const rendererFailed = props.content.kind === 'renderer' ? props.content.failed : undefined;

  // renderer 模式下，宿主文件监听到磁盘变化时递增 revision（不卸载组件、不闪 loading），触发防抖单飞核验
  useEffect(() => {
    if (rendererRevision === undefined) return;
    sidebarDraftStore.scheduleDiskCheck(props.resourceAddress, draftRef.current.loaded ? 120 : 0);
  }, [props.resourceAddress, rendererRevision]);

  // renderer 模式下回报已处理的磁盘版本，让宿主 TextPreview 保持同步而不循环重载
  useEffect(() => {
    if (rendererLoaded !== undefined && draft.loaded && draft.diskVersion !== undefined) {
      rendererLoaded(draft.diskVersion);
    }
  }, [draft.diskVersion, draft.loaded, rendererLoaded]);

  useEffect(() => {
    if (rendererFailed !== undefined && !draft.loaded && draft.errorCode !== undefined) {
      rendererFailed();
    }
  }, [draft.errorCode, draft.loaded, rendererFailed]);

  // 宿主 text-pages 兜底模式推送新文本时触发 150ms 防抖单飞核验
  useEffect(() => {
    if (props.content.kind === 'renderer') return;
    if (lastAddressRef.current !== props.resourceAddress) return;
    const prev = lastHostTextRef.current;
    lastHostTextRef.current = hostText;
    if (hostText === prev || hostText === draftRef.current.diskText) return;
    sidebarDraftStore.scheduleDiskCheck(props.resourceAddress, 150);
  }, [hostText, props.content.kind, props.resourceAddress]);

  // 窗口回焦/恢复可见时核验一次磁盘；仅在可见且存在未保存编辑时启用 4s 低频兜底检测
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const triggerCheck = (): void => {
      if (document.visibilityState === 'hidden') return;
      sidebarDraftStore.scheduleDiskCheck(props.resourceAddress, 150);
    };
    window.addEventListener('focus', triggerCheck);
    document.addEventListener('visibilitychange', triggerCheck);
    const interval = dirty
      ? setInterval(() => {
          if (document.visibilityState === 'visible') {
            sidebarDraftStore.scheduleDiskCheck(props.resourceAddress, 0);
          }
        }, DIRTY_WATCH_FALLBACK_MS)
      : undefined;
    return () => {
      window.removeEventListener('focus', triggerCheck);
      document.removeEventListener('visibilitychange', triggerCheck);
      if (interval !== undefined) clearInterval(interval);
    };
  }, [dirty, props.resourceAddress]);

  // 监听顶栏渲染按钮与文本引用跳转退出事件：未保存时原地切草稿渲染，跳转时强制退回代码态
  useEffect(() => {
    const shell = shellRef.current;
    if (shell === null) return;
    const onTogglePreview = (): void => {
      setPreviewDraft((prev) => !prev);
    };
    const onExitPreview = (): void => {
      setPreviewDraft(false);
    };
    shell.addEventListener(TOGGLE_DRAFT_PREVIEW_EVENT, onTogglePreview);
    shell.addEventListener(EXIT_DRAFT_PREVIEW_EVENT, onExitPreview);
    return () => {
      shell.removeEventListener(TOGGLE_DRAFT_PREVIEW_EVENT, onTogglePreview);
      shell.removeEventListener(EXIT_DRAFT_PREVIEW_EVENT, onExitPreview);
    };
  }, []);

  // 临时草稿渲染态下同样支持 Ctrl/Cmd+S 走统一保存路径
  useEffect(() => {
    if (!previewDraft || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewDraft]);

  const initOptsRef = useRef({
    wrap: props.wrap,
    readOnly,
    phrases,
    scrollportRef: props.scrollportRef,
  });
  initOptsRef.current = {
    wrap: props.wrap,
    readOnly,
    phrases,
    scrollportRef: props.scrollportRef,
  };

  // 挂载与销毁 CodeMirror 6 实例：按需加载 client.editor.js，以存储中的草稿直接初始化，重挂零闪烁
  useEffect(() => {
    const mount = mountRef.current;
    if (mount === null) return;
    let disposed = false;
    let instance: EditableCodeEditor | null = null;

    void loadClientChunk<{ readonly EditableCodeEditor: typeof EditableCodeEditor }>(
      'client.editor.js',
      process.env.VITEST ? () => import('./editor-entry.ts') : undefined,
    ).then(
      ({ EditableCodeEditor: EditorCtor }) => {
        if (disposed) return;
        const init = initOptsRef.current;
        instance = new EditorCtor(mount, {
          text: draftRef.current.draftText,
          path: parsed?.path ?? props.resourceAddress,
          wrap: init.wrap,
          readOnly: init.readOnly,
          phrases: init.phrases,
          onChange: (value) => {
            sidebarDraftStore.updateDraftText(props.resourceAddress, value);
          },
          onSave: () => {
            void saveRef.current();
          },
          onSelectionChange: (selection) => {
            setSelectionInfo(selection === null ? null : summarizeSelection(selection));
            if (selectingJumpRef.current) {
              reportCodeEditorSelection(null);
              return;
            }
            if (selection === null) {
              suppressedJumpRangeRef.current = null;
              reportCodeEditorSelection(null);
              return;
            }
            const suppressed = suppressedJumpRangeRef.current;
            if (
              suppressed !== null &&
              selection.from === suppressed.from &&
              selection.to === suppressed.to
            ) {
              reportCodeEditorSelection(null);
              return;
            }
            suppressedJumpRangeRef.current = null;
            const shell = shellRef.current;
            if (shell === null || isDraftDirty(draftRef.current)) {
              reportCodeEditorSelection(null);
              return;
            }
            const activeInstance = instance;
            if (activeInstance === null) return;
            reportCodeEditorSelection({
              address: props.resourceAddress,
              shellEl: shell,
              selection,
              getAnchorRect: () => activeInstance.getSelectionAnchorRect(),
              clearSelection: () => activeInstance.clearSelection(),
            });
          },
        });
        editorRef.current = instance;

        init.scrollportRef?.(instance.view.scrollDOM);
        setEditorReadyTick((tick) => tick + 1);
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
      if (instance !== null) {
        reportCodeEditorSelection(null);
        initOptsRef.current.scrollportRef?.(null);
        instance.destroy();
        editorRef.current = null;
      }
    };
  }, [parsed?.path, props.resourceAddress]);

  // 仅当存储文本与编辑器不一致时静默同步（例如干净态外部同步或首次拉取完成）
  useEffect(() => {
    void editorReadyTick;
    const editor = editorRef.current;
    if (editor === null) return;
    if (editor.getValue() !== draft.draftText) {
      editor.setDoc(draft.draftText);
    }
  }, [draft.draftText, editorReadyTick]);

  const isMarkdownDoc = useMemo(
    () => isMarkdownFilePath(parsed?.path ?? props.resourceAddress),
    [parsed?.path, props.resourceAddress],
  );

  // 响应聊天消息行号跳转参数：
  // - Markdown 文件：干净态自动切回宿主渲染态由 MarkdownLineHighlighter 定位高亮；未保存态切至草稿渲染态定位高亮
  // - 其他代码/文本文件：等待正文加载并同步进编辑器后滚动至视口顶部高亮
  useEffect(() => {
    void editorReadyTick;
    // 若存在选中文本引用跳转意图，优先保持代码编辑态供行列范围选中逻辑消费
    if (textQuoteJumpStore.peekForAddress(props.resourceAddress) !== undefined) return;

    const fallbackTextReady =
      props.content.kind === 'text' && draft.errorCode !== undefined && draft.draftText.length > 0;
    const contentReady = draft.loaded || fallbackTextReady;
    const contentFailed = draft.errorCode !== undefined && !fallbackTextReady;

    if (isMarkdownDoc) {
      const action = lineNavigationTracker.plan({
        key: navKey,
        revision: navRevision,
        rawLine: targetLineRaw,
        draftLoaded: contentReady,
        draftFailed: contentFailed,
        editorReady: true,
        previewDraft: false,
      });
      if (action.kind === 'noop' || action.kind === 'wait') return;
      if (action.kind === 'settle') {
        lineNavigationTracker.commit(navKey, action.revision);
        return;
      }
      if (action.kind !== 'reveal') return;

      // 干净态（且未停留在草稿预览态）：静默切回宿主 Markdown 渲染态，保留未消费的 revision 交由宿主渲染态定位高亮
      if (!dirty && !previewDraft) {
        if (navRevision !== undefined && switchedToMdRenderRevRef.current === navRevision) return;
        const preview = shellRef.current?.closest('[data-textpreview-url]');
        const trigger = preview?.querySelector<HTMLElement>('[data-document-viewer-menu]');
        if (trigger !== null && trigger !== undefined) {
          switchedToMdRenderRevRef.current = navRevision;
          trigger.click();
          return;
        }
      }

      // 存在未保存草稿（或已处于草稿渲染态）：切至草稿渲染预览态并在渲染容器内滚顶高亮
      if (!previewDraft) {
        setPreviewDraft(true);
        return;
      }

      let raf1 = 0;
      let raf2 = 0;
      let cancelled = false;
      const tryRevealDraft = (attemptsLeft: number): void => {
        if (cancelled) return;
        const previewHost = shellRef.current?.querySelector<HTMLElement>(
          '[data-dsh-sft-draft-preview-body]',
        );
        const mdContainer = previewHost?.querySelector('[data-document-markdown]');
        if (mdContainer !== null && mdContainer !== undefined) {
          revealMarkdownRenderedLine({
            markdownContainer: mdContainer,
            scrollport: previewHost ?? null,
            source: draft.draftText,
            line: action.line,
          });
          lineNavigationTracker.commit(navKey, action.revision, action.line);
          return;
        }
        if (attemptsLeft > 0) {
          raf2 = requestAnimationFrame(() => tryRevealDraft(attemptsLeft - 1));
        }
      };
      raf1 = requestAnimationFrame(() => tryRevealDraft(30));
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    const editor = editorRef.current;
    const action = lineNavigationTracker.plan({
      key: navKey,
      revision: navRevision,
      rawLine: targetLineRaw,
      draftLoaded: contentReady,
      draftFailed: contentFailed,
      editorReady: editor !== null,
      previewDraft,
    });
    switch (action.kind) {
      case 'noop':
      case 'wait':
        return;
      case 'exit-preview':
        setPreviewDraft(false);
        return;
      case 'settle':
        lineNavigationTracker.commit(navKey, action.revision);
        return;
      case 'reveal': {
        if (editor === null) return;
        if (editor.getValue() !== draft.draftText) {
          editor.setDoc(draft.draftText);
        }
        editor.revealLine(action.line);
        lineNavigationTracker.commit(navKey, action.revision, action.line);
        return;
      }
    }
  }, [
    dirty,
    draft.draftText,
    draft.errorCode,
    draft.loaded,
    editorReadyTick,
    isMarkdownDoc,
    navKey,
    navRevision,
    previewDraft,
    props.content.kind,
    props.resourceAddress,
    targetLineRaw,
  ]);

  // 响应文本引用点击跳转：等待正文就绪并退回代码态后，按 1-based 行列钳制选中目标范围
  useEffect(() => {
    void jumpRevision;
    void editorReadyTick;
    const pending = textQuoteJumpStore.peekForAddress(props.resourceAddress);
    if (pending === undefined) return;
    if (previewDraft) {
      setPreviewDraft(false);
      return;
    }
    if (!draft.loaded) {
      if (draft.errorCode !== undefined) {
        textQuoteJumpStore.consume(pending.id);
      }
      return;
    }
    const editor = editorRef.current;
    if (editor === null) return;
    if (editor.getValue() !== draft.draftText) {
      editor.setDoc(draft.draftText);
    }
    selectingJumpRef.current = true;
    try {
      const selected = editor.selectLineColRange(
        pending.startLine,
        pending.startCol,
        pending.endLine,
        pending.endCol,
      );
      suppressedJumpRangeRef.current = selected ?? null;
    } finally {
      selectingJumpRef.current = false;
    }
    textQuoteJumpStore.consume(pending.id);
  }, [
    draft.draftText,
    draft.errorCode,
    draft.loaded,
    editorReadyTick,
    jumpRevision,
    previewDraft,
    props.resourceAddress,
  ]);

  // 折行、只读与语言短语热更新
  useEffect(() => {
    void editorReadyTick;
    editorRef.current?.configure({ wrap: props.wrap, readOnly, phrases });
  }, [editorReadyTick, phrases, props.wrap, readOnly]);

  const langLabel = useMemo(
    () => resolveLanguageLabel(parsed?.path ?? props.resourceAddress),
    [parsed?.path, props.resourceAddress],
  );

  if (
    props.content.kind !== undefined &&
    props.content.kind !== 'text' &&
    props.content.kind !== 'renderer'
  ) {
    return null;
  }

  const copyLabel =
    copied === 'ok'
      ? t('sidebarFileTools.editor.copied')
      : copied === 'fail'
        ? t('sidebarFileTools.editor.copyFailed')
        : t('sidebarFileTools.editor.copy');

  const effectivePath = parsed?.path ?? props.resourceAddress;

  return (
    <div
      ref={shellRef}
      className="dsh-sft-editor-shell"
      data-code-preview="true"
      data-dsh-sft-editor="true"
      data-dsh-sft-dirty={dirty ? 'true' : 'false'}
      data-dsh-sft-draft-preview={previewDraft ? 'true' : 'false'}
    >
      {previewDraft ? <LazyDraftRichPreview path={effectivePath} text={draft.draftText} /> : null}

      <div
        className="dsh-sft-toolbar"
        data-dsh-sft-toolbar="true"
        style={previewDraft ? { display: 'none' } : undefined}
      >
        <div className="dsh-sft-toolbar-main">
          <span className="dsh-sft-lang">{langLabel}</span>
          {!previewDraft && selectionInfo !== null ? (
            <SelectionInfoBadge info={selectionInfo} t={t} />
          ) : null}
        </div>
        <div className="dsh-sft-actions">
          {draft.errorCode !== undefined ? (
            <span
              className="dsh-sft-inline-tag dsh-sft-inline-tag-error"
              role="alert"
              data-dsh-sft-error="true"
            >
              <span className="dsh-sft-inline-tag-dot" />
              {t(errorKeyForCode(draft.errorCode))}
            </span>
          ) : null}
          {dirty && !readOnly ? (
            <Tooltip
              label={
                draft.saving
                  ? t('sidebarFileTools.editor.saving')
                  : t('sidebarFileTools.editor.save')
              }
              side="bottom"
              portal
            >
              <button
                type="button"
                className="dsh-sft-action dsh-sft-action-accent"
                data-dsh-sft-save="true"
                aria-label={t('sidebarFileTools.editor.save')}
                disabled={draft.saving}
                onClick={() => void handleSave()}
              >
                <IconSaveOutlineRegular size={14} />
              </button>
            </Tooltip>
          ) : draft.savedFlash ? (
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

      <div
        ref={mountRef}
        className="dsh-sft-cm-host"
        data-dsh-sft-cm-host="true"
        style={previewDraft ? { display: 'none' } : undefined}
      />
    </div>
  );
}
