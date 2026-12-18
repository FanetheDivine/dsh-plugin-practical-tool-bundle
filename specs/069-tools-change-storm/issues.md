<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | clarify | 当前规格只包含消除三行工具插件的 `tools/change` 事件风暴，三个功能仍是独立行与独立开关，README 分列三段 | 将 `bash-instead-of-pwsh`、`slim-tool-schema`、`job-background-wait` 三行合并为一行「优化Agent工具」，README 同步改为无序列表，三个原行开关成为新行配置的三个选项 | New Requirement | /speckit-specify | US1~US4、FR-011~FR-018 | Resolved | 2026-12-18 用户需求变更；规格已修订并通过审阅 | specs/069-tools-change-storm/spec.md |
| I-002 | 2026-12-18 | implement | 当前规格只在单元测试中验证工具事件协调与三个能力，没有插件内性能探针，也未安排真实宿主端到端验证与现场保留 | 在插件内安插可观测探针，运行真实 DSH 宿主端到端测试，验证 `tools/change` 合批性能与既有功能无回归，并保留 profile、截图、结果文件与运行现场 | New Requirement | /speckit-specify | US5、FR-019~FR-024、SC-007~SC-010 | Routed | 2026-12-18 用户要求实机测试并保留现场 | specs/069-tools-change-storm/spec.md |
| I-003 | 2026-12-18 | implement | 真实宿主中「优化Agent工具」配置页停在配置读取态，保存后不按新配置重建能力 | 配置字段由宿主表单投影，保存后热切换三个能力并保持其他能力运行 | Implementation Gap | /speckit-converge | FR-014、FR-016、T025 | Routed | 2026-12-18 实机测试发现 | src/agent-tools/index.ts、src/client/agent-tools.tsx |
| I-004 | 2026-12-18 | implement | 探针 `stress` 动作在真实宿主返回 HTTP 500，临时工具缺少宿主输出声明 | 压力动作按宿主工具契约注册并释放临时工具，返回批次与耗时快照 | Implementation Gap | /speckit-converge | FR-021、SC-007、T025 | Routed | 2026-12-18 实机测试发现 | src/agent-tools/probe.ts、tests/agent-tools-probe.test.ts |
| I-005 | 2026-12-18 | implement | 配置热切换释放能力子插件后，根级 `tools/change` 监听丢失，后续压力动作事件计数为 0 | 宿主监听生命周期覆盖能力子插件重建，合批与探针在配置热切换后持续生效 | Implementation Gap | /speckit-converge | FR-014、FR-019、SC-007、T025 | Routed | 2026-12-18 实机回归发现 | src/tool-change-coordinator.ts、src/agent-tools/index.ts |
| I-006 | 2026-12-18 | implement | 实机驱动 C5、C6、C8 等待旧 DOM `@` 按钮，当前实现使用伪元素与热区点击，关闭能力后的用例无法执行 | 实机驱动校验 `::after` 悬停显示、热区变绿、点击插入引用与文件夹展开状态 | Implementation Gap | /speckit-converge | FR-022、T021、T025 | Routed | 2026-12-18 实机测试发现 | .dsh/skills/real-device-test/scripts/browser-test.mjs |
