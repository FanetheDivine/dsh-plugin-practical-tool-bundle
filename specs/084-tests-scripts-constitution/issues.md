<!-- Maintained exclusively by speckit-intake. Read-only for all other commands. -->

# Issues

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-20 | Phase 6 (T024) | 隔离实机 `browser-test.mjs` 用例 `E1` 调用 `POST /api/dsh-practical-tools/agent-optimization/probe` 返回 HTTP 403，连带触发 `C4` 控制台 403 报错 | 隔离实机启动脚本 `.dsh/skills/real-device-test/scripts/gui-up.sh` 注入 `DSH_PRACTICAL_TOOLS_PROBE=1`，`E1` 与 `C4` 均通过 | Implementation Gap | /speckit-converge | FR-013, T016 | Resolved | 探针写操作受 `DSH_PRACTICAL_TOOLS_PROBE=1` 门控，`gui-up.sh` 需默认开启；`3e5ae7c` 已修复，重测后 `reset` 返回 200 且 `C4` 零报错 | `.dsh/skills/real-device-test/scripts/gui-up.sh` |
| I-002 | 2026-12-20 | Phase 6 (T024) | 隔离实机 `E1` 在 `selectWorkspaceDraft()` 之后调用 `reset`，导致 `C5` 遗留空草稿与 `SWD1` 新建草稿的两个 Agent 均在 `reset` 前创建，`SWD2` 复用空草稿后 `afterTurn` 计数为 0 超时 | `E1` 在 `page.goto` 与 `dismissWelcome` 之后、`selectWorkspaceDraft()` 之前执行 `reset`，并在 `selectWorkspaceDraft()` 排除 `添加工作区` 菜单项，确保捕获新建工作区草稿的真实影子注册 | Implementation Gap | /speckit-converge | FR-013, T017 | Resolved | 隔离空工作区下 `C5` 会留下未发送消息的空草稿，`reset` 须放在 `selectWorkspaceDraft()` 之前；`d951a65` 已修复，全量 4 重隔离实机重测 `RDT_DONE 3/3`、`RDT_BROWSER_DONE 21/21`（含 `C4` 零报错）通过 | `.dsh/skills/real-device-test/scripts/browser-test.mjs` |
