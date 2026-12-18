# Requirements Checklist: Markdown 渲染态跨行内代码选中文本可引用

**Purpose**: 检查规格是否完整、可验证、内部一致，能否直接支撑计划与任务生成
**Created**: 2026-12-18
**Feature**: [spec.md](../spec.md)

**Note**: 本清单由 `/speckit-specify` 初评，`/speckit-clarify` 与复审后更新。
**Review Ownership**: 本清单属于复审方。只有复审方判定条目满足时才标记 `[x]`。
**Marker Semantics**: `[x]` 表示需求质量条目已审查通过，表示可以进入计划阶段。

## 覆盖完整

- [x] CHK001 跨行内代码选区与行内代码内选区在用户故事与需求中完整覆盖（US1、FR-001 至 FR-004）
- [x] CHK002 普通正文字面符号与多候选消歧有对应要求（FR-003、FR-005）
- [x] CHK003 引用插入、跳转与既有抑制约束有对应要求（FR-006 至 FR-009）

## 可验证

- [x] CHK004 每条功能需求均可通过反查单测、浮窗单测与实机选区操作核验
- [x] CHK005 每条成功标准均给出可执行的验证方式或可测量的结果

## 决策闭合

- [x] CHK006 字面符号保留范围（D-001）已确认并写入 FR-002、FR-003
- [x] CHK007 修复范围边界已由既有规格与用户报告确定为只修正渲染文本反查，并写入 Assumptions 与 FR-006、FR-009
- [x] CHK008 完整规格已获得 `Approved`

## Notes

- 需求来源于用户报告的渲染态选区无浮窗缺陷，复现文本为 `.dsh/skills/speckit-worktree-create/SKILL.md` 中的 `y to WORKTREE_PATH if`。
