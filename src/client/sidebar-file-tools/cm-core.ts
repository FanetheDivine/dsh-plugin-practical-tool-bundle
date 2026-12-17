/**
 * CodeMirror 6 单例核心分包入口（`client.cm-core.js`）：
 * 统一导出编辑器核心与语法树基础包，供 `client.editor.js` 及各语言包分包共享同一份运行时实例，
 * 避免多份 `@codemirror/state` / `@codemirror/language` / `@lezer/common` 导致 Facet 或 NodeProp 失配。
 */

import { cmAutocomplete, lezerCommon, lezerLr } from 'virtual:cm-transitive';
import * as cmCommands from '@codemirror/commands';
import * as cmLanguage from '@codemirror/language';
import * as cmSearch from '@codemirror/search';
import * as cmState from '@codemirror/state';
import * as cmView from '@codemirror/view';
import * as lezerHighlight from '@lezer/highlight';

export {
  cmAutocomplete,
  cmCommands,
  cmLanguage,
  cmSearch,
  cmState,
  cmView,
  lezerCommon,
  lezerHighlight,
  lezerLr,
};
