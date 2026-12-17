/** CodeMirror JSON 按需语言分包入口（`client.lang-json.js`）。 */
import { json } from '@codemirror/lang-json';
import type { Extension } from '@codemirror/state';

/** 创建 JSON 语言扩展。 */
export function createLanguageExtension(): Extension {
  return json();
}
