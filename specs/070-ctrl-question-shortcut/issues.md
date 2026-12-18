<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | Implementation | `tests/client-language-loader.test.ts` 的 MockEditorView 未提供 `contentDOM`，`EditableCodeEditor` 构造时注册注释切换回调对 `undefined` 调用 `WeakMap.set` 抛错 | 编辑器正文元素缺失或非对象时桥接注册安全降级为空操作，现有语言热注入测试通过 | Implementation Gap | `/speckit-converge` | FR-009, T005, T013 | Resolved | 自测发现；2026-12-18 已为缺失正文元素增加安全降级并验证语言热注入与快捷键桥接单测通过 | `tests/client-language-loader.test.ts`, `src/client/sidebar-file-tools/editor-shortcut-bridge.ts` |
| I-002 | 2026-12-18 | Implementation | `dsh plugin --profile desktop add <local-plugin-dir>` 被 CLI 以 `profile "desktop" is managed exclusively by the Electron application` 拒绝，无法按任务描述安装本地测试插件 | 本地测试插件成功链接安装到当前 desktop profile，`sidebar-file-tools` 行启用且仅包含根行与文件增强行 | Implementation Gap | `/speckit-converge` | T009, T013, `quickstart.md`, `research.md` | Resolved | 自测发现；已改用 DSH Desktop 自带 pnpm 11 在 profile 目录离线链接安装，并同步快速验证与调研文档 | `specs/070-ctrl-question-shortcut/quickstart.md`, `specs/070-ctrl-question-shortcut/research.md` |
