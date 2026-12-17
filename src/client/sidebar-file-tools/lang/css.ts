/** CodeMirror CSS/SCSS/Less 按需语言分包入口（`client.lang-css.js`）。 */
import * as cmLangCss from '@codemirror/lang-css';
import type { Extension } from '@codemirror/state';

export { cmLangCss };

/** 创建 CSS 族语言扩展。 */
export function createLanguageExtension(): Extension {
  return cmLangCss.css();
}
