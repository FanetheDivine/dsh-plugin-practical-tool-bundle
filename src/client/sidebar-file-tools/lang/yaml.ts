/** CodeMirror YAML 按需语言分包入口（`client.lang-yaml.js`）。 */
import { yaml } from '@codemirror/lang-yaml';
import type { Extension } from '@codemirror/state';

/** 创建 YAML 语言扩展。 */
export function createLanguageExtension(): Extension {
  return yaml();
}
