/** CodeMirror Python 按需语言分包入口（`client.lang-python.js`）。 */
import { python } from '@codemirror/lang-python';
import type { Extension } from '@codemirror/state';

/** 创建 Python 语言扩展。 */
export function createLanguageExtension(): Extension {
  return python();
}
