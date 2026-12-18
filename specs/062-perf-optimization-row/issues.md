<!-- Maintained exclusively by speckit-intake; read-only for all other commands. -->
# Issues: 062-perf-optimization-row

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | Phase 4 | `hidden-files.ts` 保留了绑定至 `[data-rightbar-col]` 的 `MutationObserver`（用于隐藏文件夹半透明样式）以及桥接失败时自动点击可见眼睛按钮的兜底同步。 | 删除 `hidden-files.ts` 的全部 `MutationObserver`、隐藏文件夹半透明样式与降级兜底点击同步，仅保留默认开启显示隐藏项（直接调用宿主 `setSearchPreferences` + 订阅工作区/会话变动 + 用户手动关闭记忆）。 | Spec Mismatch | speckit-specify -> plan -> tasks -> implement | FR-005, FR-006, US2, T007 | Resolved | 用户直接明确调整规格并延续自行实现与实机复验，豁免停顿审阅；历史已提交 Phase 1~4 保持不变，新增 Phase 5（T015~T017）前向精简并完成单元测试与端口 3262 实机复验。 | `specs/062-perf-optimization-row/spec.md`, `specs/062-perf-optimization-row/plan.md`, `specs/062-perf-optimization-row/tasks.md`, `src/client/sidebar-file-tools/hidden-files.ts` |
