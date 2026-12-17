# Contracts: 客户端按需分包与语言包加载契约

**Feature**: `060-lazy-load-client` | **Date**: 2026-12-17

## 1. DSH 宿主分包注册格式

主入口 `dist/client.js`：

```js
window.__ModuleLoader__.load({
  id: "dsh-plugin-practical-tool-bundle",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    // bundle body
    return module.exports;
  },
});
```

所有按需分包 `dist/client.<name>.js`：

```js
window.__ModuleLoader__.load({
  id: "dsh-plugin-practical-tool-bundle",
  chunk: "client.<name>.js",
  deps: ["./client.<dep>.js"], // 无依赖时可省略
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    // chunk body
    return module.exports;
  },
});
```

## 2. 运行时动态加载契约（`loadClientChunk`）

```ts
export async function loadClientChunk<T>(
  chunkFile: `client.${string}.js`,
  devFallback: () => Promise<T>,
): Promise<T>;
```

- 在打包后的 DSH 客户端运行时，通过 `require.async('./' + chunkFile)` 加载分包导出对象；
- 在非打包环境（Vitest 单元测试），`require.async` 不存在时直接调用 `devFallback()` 动态导入源码模块；
- `tsdown` 构建时通过显式注入或保留 `require.async` 调用保证不被 CJS 转换改写为无效的本地 `require`。

## 3. CodeMirror 核心单例共享契约（`client.cm-core.js`）

`client.cm-core.js` 导出全量被编辑器与语言包共用的 CodeMirror / Lezer 包命名空间，供 `client.editor.js` 与各 `client.lang-*.js` 在构建时通过模块别名映射到 `require('./client.cm-core.js').<alias>`：

- `@codemirror/state`
- `@codemirror/view`
- `@codemirror/language`
- `@codemirror/commands`
- `@codemirror/search`
- `@codemirror/autocomplete`
- `@lezer/common`
- `@lezer/highlight`
- `@lezer/lr`

复合语言包之间的依赖同样映射到对应分包导出（如 `@codemirror/lang-html` → `require('./client.lang-html.js')`，`@codemirror/lang-javascript` → `require('./client.lang-javascript.js')`，`@codemirror/lang-css` → `require('./client.lang-css.js')`），并在外层 `window.__ModuleLoader__.load` 声明对应 `deps`。

## 4. 异步语言支持与同步解析边界

- `resolveEditorLanguageSpec(filePath)`：同步纯函数，返回 `{ label: string; chunk?: ClientChunkName }`。
- `EditableCodeEditor` 构造时：
  1. 同步创建含 `this.language.of([])` 的 `EditorView`（纯文本立即交互）。
  2. 若 `spec.chunk` 存在，异步调用 `loadLanguageSupport(filePath)`；返回后若实例未销毁且 `languageEpoch` 未变更，则 `dispatch({ effects: this.language.reconfigure(ext) })`；加载失败静默降级保持纯文本可用。
- `EditableCodeEditor.whenLanguageReady()`（可选测试/诊断辅助 Promise）：便于单元测试确定异步热注入完成时机。
