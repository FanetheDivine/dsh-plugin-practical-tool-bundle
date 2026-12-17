/** CodeMirror XML/SVG 按需语言分包入口（`client.lang-xml.js`）。 */
import { xml } from '@codemirror/lang-xml';
import type { Extension } from '@codemirror/state';

/** 创建 XML 族语言扩展。 */
export function createLanguageExtension(): Extension {
  return xml();
}
