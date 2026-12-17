/**
 * 轻量级语言后缀映射元信息：无 CodeMirror 依赖，供工具栏、Diff 标题及按需语言分包加载器复用。
 */

/** 支持的按需语言分包键名。 */
export type EditorLanguageKey =
  | 'css'
  | 'html'
  | 'javascript'
  | 'json'
  | 'markdown'
  | 'python'
  | 'sql'
  | 'vue'
  | 'xml'
  | 'yaml';

/** 语言解析元信息。 */
export interface EditorLanguageMeta {
  /** 工具栏展示的语言名称。 */
  readonly label: string;
  /** 对应的语言分包键名；纯文本或未知后缀为 `undefined`。 */
  readonly languageKey: EditorLanguageKey | undefined;
  /** 同分包内的子方言后缀（如 `ts`、`tsx`、`jsx`、`js`）。 */
  readonly variant: string;
}

/** 根据文件路径解析语言显示名、分包键名与方言标识（零 CodeMirror 依赖）。 */
export function resolveEditorLanguageMeta(filePath: string): EditorLanguageMeta {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1) : '';
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return { label: 'typescript', languageKey: 'javascript', variant: 'ts' };
    case 'tsx':
      return { label: 'tsx', languageKey: 'javascript', variant: 'tsx' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { label: 'javascript', languageKey: 'javascript', variant: 'js' };
    case 'jsx':
      return { label: 'jsx', languageKey: 'javascript', variant: 'jsx' };
    case 'json':
    case 'jsonc':
    case 'jsonl':
      return { label: 'json', languageKey: 'json', variant: 'json' };
    case 'md':
    case 'markdown':
    case 'mdx':
      return { label: 'markdown', languageKey: 'markdown', variant: 'markdown' };
    case 'yaml':
    case 'yml':
      return { label: 'yaml', languageKey: 'yaml', variant: 'yaml' };
    case 'html':
    case 'htm':
    case 'xhtml':
      return { label: 'html', languageKey: 'html', variant: 'html' };
    case 'vue':
      return { label: 'vue', languageKey: 'vue', variant: 'vue' };
    case 'css':
    case 'scss':
    case 'less':
      return { label: ext, languageKey: 'css', variant: ext };
    case 'py':
    case 'pyw':
    case 'pyi':
      return { label: 'python', languageKey: 'python', variant: 'python' };
    case 'xml':
    case 'svg':
    case 'xsd':
    case 'xsl':
    case 'plist':
      return { label: ext, languageKey: 'xml', variant: ext };
    case 'sql':
      return { label: 'sql', languageKey: 'sql', variant: 'sql' };
    default:
      return { label: ext || 'text', languageKey: undefined, variant: ext || 'text' };
  }
}

/** 仅返回工具栏展示的语言标签名称。 */
export function resolveLanguageLabel(filePath: string): string {
  return resolveEditorLanguageMeta(filePath).label;
}
