# Requirements Quality Checklist: 简洁模式系统提示词缺少后台任务等待段

**Purpose**: 验证规格草稿的完整性、可测性与边界清晰度
**Created**: 2026-12-16
**Feature**: [spec.md](../spec.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.

## 内容质量

- [x] CHK001 规格聚焦用户可见的系统提示词结果，未混入代码结构或实现方案
- [x] CHK002 覆盖用户报告的两处缺陷现象：简洁模式系统提示词缺少 `## Background jobs` 段，以及 Windows 会话重复出现退出码说明
- [x] CHK003 沿用宿主与插件既有名称：简洁模式、`job-background-wait`、`bash-instead-of-pwsh`、`tool:bash`、`tool:pwsh`、`## Background jobs`、`job_output`、`job_list`、`job_kill`
- [x] CHK004 所有必填章节完整填充
- [x] CHK005 写作遵循项目规范：结论先行、单句单义、无堆叠否定与新旧对比

## 需求完整性与待决项

- [x] CHK006 每项功能需求可测，每项成功标准可量化
- [x] CHK007 主要用户旅程均配有独立测试说明与验收场景
- [x] CHK008 边界情况覆盖宿主段缺失、段名漂移、重复说法、不可见 job 工具、停用回退、完整提示词预设、旁路装配与退出码文案漂移
- [x] CHK009 待确认决策均以稳定编号记录在 Open Decisions 并标明依赖
- [x] CHK010 规则内容、唯一说法与停用回退等既有约束已保留
- [x] CHK011 Windows 退出码说明保留哪一段、被杀进程标记一致性与去重生效范围均已列为决策并附探索依据

## 计划前置门禁

- [x] CHK012 全部待确认决策已在 `speckit-clarify` 中确认并写回规格
- [x] CHK013 完整规格已经用户审查并更新状态为 `Approved` 或 `Waived`

## Notes

- 规格状态为 Approved，D-001 至 D-006 已由代码与文档探索确认，用户已同意当前完整规格。
