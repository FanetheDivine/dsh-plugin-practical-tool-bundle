<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | Implementation | `tests/client-language-loader.test.ts` 的 MockEditorView 未提供 `contentDOM`，`EditableCodeEditor` 构造时注册注释切换回调对 `undefined` 调用 `WeakMap.set` 抛错 | 编辑器正文元素缺失或非对象时桥接注册安全降级为空操作，现有语言热注入测试通过 | Implementation Gap | `/speckit-converge` | FR-009, T005, T013 | Resolved | 自测发现；2026-12-18 已为缺失正文元素增加安全降级并验证语言热注入与快捷键桥接单测通过 | `tests/client-language-loader.test.ts`, `src/client/sidebar-file-tools/editor-shortcut-bridge.ts` |
