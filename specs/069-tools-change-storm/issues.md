<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | clarify | 当前规格只包含消除三行工具插件的 `tools/change` 事件风暴，三个功能仍是独立行与独立开关，README 分列三段 | 将 `bash-instead-of-pwsh`、`slim-tool-schema`、`job-background-wait` 三行合并为一行「优化Agent工具」，README 同步改为无序列表，三个原行开关成为新行配置的三个选项 | New Requirement | /speckit-specify | US1~US4、FR-011~FR-018 | Resolved | 2026-12-18 用户需求变更；规格已修订并通过审阅 | specs/069-tools-change-storm/spec.md |
