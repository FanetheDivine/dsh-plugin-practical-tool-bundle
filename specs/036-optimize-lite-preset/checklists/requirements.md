# Specification Quality Checklist: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

**Purpose**: 验证全部调研、实测与澄清完成后的完整规格在内容质量、需求完整性与可测性方面达到可审查标准。
**Created**: 2026-12-01
**Feature**: [spec.md](../spec.md)

**Review Ownership**: This checklist is maintained by `/speckit-specify` and `/speckit-clarify`.
**Marker Semantics**: `[x]` means the requirements-quality criterion is satisfied in the current spec.

## Content Quality

- [x] CHK001 规格聚焦于用户需要什么（WHAT）和为什么（WHY），并完整记录实机调研测试事实与插件行分类表
- [x] CHK002 术语沿用代码库与 DSH 宿主现有名称，遵循项目写作规范
- [x] CHK003 全部必填章节（调研与实机测试结论、Open Decisions、Clarifications、Review Record、User Scenarios & Testing、Requirements、Success Criteria、Assumptions）均已完整填写
- [x] CHK004 遵循项目宪章原则 V，未包含本机绝对路径或仓库外相对路径

## Requirement Completeness

- [x] CHK005 全部 `Open Decisions`（含 `D-001` 至 `D-005`）均已完成澄清并归档至 `Clarifications`，当前无未决项
- [x] CHK006 三个用户故事均具备独立可测路径与清晰验收场景（涵盖简洁模式精简、独立 Schema 精简行启停与 PTC 兼容、profile 持久化官方功能开关及变更说明与禁用行展示）
- [x] CHK007 已明确排除项与边界（`goal` 服务行因会导致预设 `broken` 而移除、预设子行不改写、Web 默认停用行不纳入、`bash` 引擎与 `create_worktree` 外部处理、去除 `bash` 的 `description` 入参字段列为预期功能）
- [x] CHK008 边界条件涵盖实机测出的全部约束（`workspace-dependencies` `!!js` 条件行保护、无 profile/无 HMR/更高层覆写、PTC 跳过、行停用保留 profile 配置与卸载安全）
- [x] CHK009 所有功能需求（FR-001 至 FR-014）与成功标准（SC-001 至 SC-005）可验证且无矛盾，包含面板每项变更内容/局限说明与两条 README 要求

## Feature Readiness

- [x] CHK010 规格范围清晰收敛，满足进入 `/speckit-plan` 的内容质量门槛
- [x] CHK011 完整规格已由用户审查并记录 `Approved` 或 `Waived`（2026-12-01 Approved）

## Notes

- CHK001–CHK011 全部通过，用户已批准完整规格并授权自主推进规划、实现与真机验证。
