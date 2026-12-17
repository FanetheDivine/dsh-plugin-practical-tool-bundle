/**
 * 「右侧文件栏增强」轻量常量与纯样式文本：
 * 将 Diff Tab 与草稿预览 CSS 及槽位常量抽离为无依赖模块，避免核心分包静态拉入重型视图。
 */
import { PLUGIN_NAME, ROW_IDS } from '../../rows.ts';

/** 槽位键：本包 `sidebar-file-tools` 行的配置页。 */
export const SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.sidebarFileTools}`;

/** 任意目录浏览 Tab 标识。 */
export const DIR_BROWSER_KIND = 'dsh-sft-dir-browser';

/** 任意目录浏览样式表 DOM id。 */
export const DIR_BROWSER_STYLE_ID = 'dsh-sft-dir-browser-style';

/** 清理目录浏览器注入样式标签与注册的展开缓存。 */
let dirBrowserCacheCleaner: (() => void) | undefined;

/** 注册目录浏览器缓存清理回调（由按需分包挂载时注入）。 */
export function registerDirBrowserCacheCleaner(cleaner: () => void): void {
  dirBrowserCacheCleaner = cleaner;
}

/** 清理目录浏览器注入样式标签。 */
export function disposeDirBrowserStyle(): void {
  dirBrowserCacheCleaner?.();
  if (typeof document !== 'undefined') {
    document.getElementById(DIR_BROWSER_STYLE_ID)?.remove();
  }
}

/** 未保存草稿富预览容器样式。 */
export const DRAFT_PREVIEW_CSS = `
.dsh-sft-draft-preview-host {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  overflow: auto;
  background: var(--dsw-alias-bg-base, transparent);
}
.dsh-sft-draft-md {
  box-sizing: border-box;
  width: 100%;
  padding: 20px 24px 32px;
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-sft-draft-frontmatter {
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.06));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #61666b);
  overflow-x: auto;
  white-space: pre;
}
.dsh-sft-draft-iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #ffffff;
}
.dsh-sft-draft-svg {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 24px;
  box-sizing: border-box;
}
.dsh-sft-draft-svg img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.dsh-sft-draft-table-wrap {
  width: 100%;
  height: 100%;
  overflow: auto;
  padding: 12px 16px 24px;
  box-sizing: border-box;
}
.dsh-sft-draft-table {
  border-collapse: collapse;
  width: max-content;
  min-width: 100%;
  font-size: 12.5px;
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-sft-draft-table th,
.dsh-sft-draft-table td {
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.1));
  text-align: left;
  vertical-align: top;
  white-space: pre-wrap;
}
.dsh-sft-draft-table thead th {
  font-weight: 600;
  background: var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.06));
}
`;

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
