<!-- Maintained exclusively by speckit-intake; read-only for all other commands. -->

# Issues: 052-sidebar-file-ops

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-16 | Real-Device Verification | Windows 上应用内复制后立即粘贴仍会重复调用 `powershell.exe` 读取系统剪贴板，造成粘贴耗时超过 900ms 且与异步 `osSnapshot` 存在竞态 | 应用内复制或剪切后若窗口未失焦，直接命中应用内剪贴板并等待未完成的快照 Promise，避免无谓子进程开销与快照竞态 | Implementation Gap | `/speckit-converge` | US5, FR-024, T024 | Resolved | 已通过监听窗口 `blur` 标记与快照 Promise 同步修复（提交 `95c97c0`），实机 E2E 9/9 通过 | `src/client/sidebar-file-tools/file-clipboard.ts` |
| I-002 | 2026-12-17 | Sync with Main | 合并 `main` 后，本分支需与 `057-sync-template-spec` 引入的新版 Spec Kit 流程及宪章 `2.5.0`（新增原则 VI 前端 UI 风格）保持一致；worktree 残留旧流程未跟踪文件 `.specify/feature.json`，`plan.md` 缺少原则 VI 核对，部分新样式使用了非宿主标准 `--dsw-*` 令牌名 | 清理 `.specify/feature.json` 使 `.specify/` 严格对齐 13 个跟踪文件；`plan.md` 补齐宪章 `2.5.0` 原则 I–VI 核对；`delete-confirm.tsx`、`inline-tree-input.tsx`、`dir-browser-tab.tsx` 与 `path-bar-edit.tsx` 统一采用宿主标准 `--dsw-alias-*` 主题令牌 | Spec Mismatch | `/speckit-converge` | T035, T036, T037 | Routed | 按新版 `speckit-intake` 流程拆分为独立文档提交与 Phase 9 实施提交 | `specs/052-sidebar-file-ops/issues.md`, `specs/052-sidebar-file-ops/plan.md`, `specs/052-sidebar-file-ops/tasks.md` |
