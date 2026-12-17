/** CodeMirror Markdown 按需语言分包入口（`client.lang-markdown.js`，复用 HTML 语言分包）。 */
import { markdown } from '@codemirror/lang-markdown';
import type { Extension } from '@codemirror/state';

/** 创建 Markdown 语言扩展。 */
export function createLanguageExtension(): Extension {
  return markdown();
}
