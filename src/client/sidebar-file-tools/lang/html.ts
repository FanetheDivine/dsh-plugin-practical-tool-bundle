/** CodeMirror HTML 按需语言分包入口（`client.lang-html.js`，复用 CSS 与 JS 语言分包）。 */
import * as cmLangHtml from '@codemirror/lang-html';
import type { Extension } from '@codemirror/state';

export { cmLangHtml };

/** 创建 HTML 语言扩展。 */
export function createLanguageExtension(): Extension {
  return cmLangHtml.html();
}
