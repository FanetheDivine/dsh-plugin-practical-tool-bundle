/** CodeMirror SQL 按需语言分包入口（`client.lang-sql.js`）。 */
import { sql } from '@codemirror/lang-sql';
import type { Extension } from '@codemirror/state';

/** 创建 SQL 语言扩展。 */
export function createLanguageExtension(): Extension {
  return sql();
}
