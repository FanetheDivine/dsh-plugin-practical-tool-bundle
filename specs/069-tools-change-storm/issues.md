<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | clarify | 当前规格只包含消除三行工具插件的 `tools/change` 事件风暴，三个功能仍是独立行与独立开关，README 分列三段 | 将 `bash-instead-of-pwsh`、`slim-tool-schema`、`job-background-wait` 三行合并为一行「优化Agent工具」，README 同步改为无序列表，三个原行开关成为新行配置的三个选项 | New Requirement | /speckit-specify | US1~US4、FR-011~FR-018 | Resolved | 2026-12-18 用户需求变更；规格已修订并通过审阅 | specs/069-tools-change-storm/spec.md |
| I-002 | 2026-12-18 | implement | 当前规格只在单元测试中验证工具事件协调与三个能力，没有插件内性能探针，也未安排真实宿主端到端验证与现场保留 | 在插件内安插可观测探针，运行真实 DSH 宿主端到端测试，验证 `tools/change` 合批性能与既有功能无回归，并保留 profile、截图、结果文件与运行现场 | New Requirement | /speckit-specify | US5、FR-019~FR-024、SC-007~SC-010 | Routed | 2026-12-18 用户要求实机测试并保留现场 | specs/069-tools-change-storm/spec.md |
