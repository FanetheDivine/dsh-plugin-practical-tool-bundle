<!-- Maintained exclusively by speckit-intake; read-only for all other Spec Kit commands. -->

# Issues: 060-lazy-load-client

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | Phase 7 | 实机选中右侧文档正文（代码与 Markdown 渲染态）后不显示「引用文本」浮窗，控制台报错 `resolveAbsoluteQuotePath is not a function` 与 `resolveMarkdownSourceRange is not a function` | 选中未修改文件内容后正常展示「引用文本」浮窗并支持点击插入引用芯片 | Implementation Gap | /speckit-converge | FR-005, SC-005, T003, T007 | Routed | `SFT_SHARED_ALIASES` 将 `text-quote-format.ts` 重定向至 `client.sft-shared.js`，但 `shared-entry.ts` 未完整再导出其全部运行时符号 | `src/client/sidebar-file-tools/shared-entry.ts` |
| I-002 | 2026-12-18 | Phase 7 | 未打开任何文件夹时按 `Ctrl+V` 粘贴文件失效，控制台报错 `extractUploadFilesFromDataTransfer is not a function`，且未点击树体仅停留在文件页/工作区时上下文未回退到可见树根或工作区根路径 | 未打开文件夹时直接 `Ctrl+V` 应将剪贴板文件粘贴到工作区根路径 | Implementation Gap | /speckit-converge | FR-005, SC-005, T003, T007 | Routed | `shared-entry.ts` 缺失 `extractUploadFilesFromDataTransfer` 等导出，且 `file-shortcuts.ts` 需在未选定目录但非文本编辑态时回退到可见文件树根或会话 `cwd` | `src/client/sidebar-file-tools/shared-entry.ts`, `src/client/sidebar-file-tools/file-shortcuts.ts` |
