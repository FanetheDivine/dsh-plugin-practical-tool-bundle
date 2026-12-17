/** CodeMirror JS/TS/JSX/TSX 按需语言分包入口（`client.lang-javascript.js`）。 */
import * as cmLangJavascript from '@codemirror/lang-javascript';
import type { Extension } from '@codemirror/state';

export { cmLangJavascript };

/** 按子方言创建 JS/TS/JSX/TSX 语言扩展。 */
export function createLanguageExtension(variant = 'js'): Extension {
  switch (variant) {
    case 'ts':
      return cmLangJavascript.javascript({ typescript: true });
    case 'tsx':
      return cmLangJavascript.javascript({ typescript: true, jsx: true });
    case 'jsx':
      return cmLangJavascript.javascript({ jsx: true });
    default:
      return cmLangJavascript.javascript();
  }
}
