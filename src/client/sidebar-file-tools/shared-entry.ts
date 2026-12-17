/**
 * 「右侧文件栏增强」共享轻量门面：
 * 集中导出跨分包共享的单例状态存储、引用跳转存储、统一保存入口、文件操作 API 与轻工具函数，
 * 确保 `sidebar-file-tools` 主分包、编辑器分包、配置面板与目录浏览器分包引用同一份实例。
 */
export {
  PLUGIN_NAME,
  ROW_IDS,
  SIDEBAR_FILE_TOOLS_CONFIG_PATH,
  SIDEBAR_FILE_TOOLS_FILE_PATH,
  SIDEBAR_FILE_TOOLS_OPS_PATHS,
} from '../../rows.ts';
export { en, NS, type PracticalToolKey, zh } from '../locales.ts';
export {
  basenameOfPath,
  buildSessionFileAddress,
  type DiffRecord,
  type DiskReadResult,
  type DocumentDraft,
  isAbsolutePosixPath,
  isDiffDirty,
  isDraftDirty,
  isTextDirty,
  normalizePosixPath,
  type ParsedFileAddress,
  parseFileResourceAddress,
  pathCompareKey,
  readDiskFile,
  remapPathPrefix,
  resolveAddressAbsolutePath,
  type SaveDraftResult,
  SidebarDraftStore,
  sidebarDraftStore,
  writeDiskFile,
} from './draft-store.ts';
export {
  clearFileClipboard,
  executePasteIntoDirectory,
  getFileClipboard,
  triggerEntryCopy,
} from './file-clipboard.ts';
export {
  apiCreateEntry,
  apiDeleteEntry,
  apiListDirectory,
  apiPasteEntries,
  apiReadOsClipboard,
  apiRenameEntry,
  apiResolvePath,
  formatOpsError,
  notifyFileTreeChanged,
} from './file-ops-api.ts';
export {
  applyFontSizeStyle,
  buildFontSizeCss,
  defaultSidebarFileToolsConfigApi,
  FONT_SIZE_STYLE_ID,
  installFontSizeController,
  isValidFontSize,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  parseFontSizeDraft,
  type SidebarFileToolsConfigApi,
  type SidebarFileToolsConfigPayload,
} from './font-size.ts';
export {
  type EditorLanguageKey,
  type EditorLanguageMeta,
  resolveEditorLanguageMeta,
  resolveLanguageLabel,
} from './language-meta.ts';
export {
  CONFLICT_TABS_CSS,
  DIR_BROWSER_KIND,
  DIR_BROWSER_STYLE_ID,
  DRAFT_PREVIEW_CSS,
  disposeDirBrowserStyle,
  registerDirBrowserCacheCleaner,
  SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
} from './sft-styles.ts';
export { syncDeletedPath, syncRenamedPath } from './tab-sync.ts';
export {
  CONFLICT_DIFF_KIND,
  DocumentTabTitle,
  installCloseGuard,
  requestUnifiedSave,
  type SidebarRightLike,
  type SidebarTabRecordLike,
  TAB_AND_DIALOG_CSS,
  TEXT_PREVIEW_TAB_ID,
} from './tab-title-and-close.tsx';
export { formatQuotePath, isAbsolutePath, type LineColRange } from './text-quote-format.ts';
export {
  EXIT_DRAFT_PREVIEW_EVENT,
  jumpToTextQuote,
  resolveSessionCwd,
  textQuoteJumpStore,
} from './text-quote-jump.ts';
