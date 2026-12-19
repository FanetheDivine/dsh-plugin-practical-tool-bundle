# Specification Quality Checklist: 简洁模式补充 subagent 与 send_message 系统提示词

**Purpose**: 验证 `spec.md` 已完整覆盖澄清与批准后的范围、场景、需求、可测标准与公开引用要求。
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] CHK001 聚焦用户需求与业务原因，保留仓库既有段名与工具标识
- [x] CHK002 关键术语沿用仓库既有命名（`lite`、`codex-behavior`、`codex:execution-decisions`、`subagent`、`send_message`）
- [x] CHK003 文档符合仓库写作规范与公开引用原则（无本机路径）

## Requirement Completeness

- [x] CHK004 覆盖两句新增系统提示词规则及 D-001（英文并入 `## Execution and decisions`）、D-002（通用表述覆盖 `idle` 与 `failed` subagent 且不写 429）澄清结果
- [x] CHK005 边界条件涵盖词数预算（550–700 词）、静态文本约束、预设隔离与 `lite-send-message` 工具兼容性
- [x] CHK006 全部未决决策已澄清并记录于 `Clarifications`，`Open Decisions` 为空，`Review Record` 已记录 `Approved`

## Testability & Measurability

- [x] CHK007 每项功能需求（`FR-001`–`FR-005`）均可独立验证
- [x] CHK008 成功标准（`SC-001`–`SC-003`）具备明确的客观判定口径

## Notes

- 本清单已完成最终重验，规格状态为 `Approved`，可进入 `/speckit-plan`。
