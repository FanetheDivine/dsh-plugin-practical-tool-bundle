# Requirements Checklist: GUI 端口占用时的系统分配回退

**Purpose**: 检查规格是否完整、可验证、内部一致，能否直接支撑计划与任务生成
**Created**: 2026-12-18
**Feature**: [spec.md](../spec.md)

**Note**: 本清单由 `/speckit-specify` 初评，`/speckit-clarify` 与复审后更新。
**Review Ownership**: 本清单属于复审方。只有复审方判定条目满足时才标记 `[x]`。
**Marker Semantics**: `[x]` 表示需求质量条目已审查通过，表示可以进入计划阶段。

## 覆盖完整

- [x] CHK001 端口确定顺序、占用回退与实际端口导出在用户故事与需求中完整覆盖（US1、FR-001 至 FR-004）
- [x] CHK002 失败路径与文档同步有对应要求（FR-005、FR-006）

## 可验证

- [x] CHK003 每条功能需求表述为可核验的脚本行为或文档要求
- [x] CHK004 每条成功标准可通过桩命令测试与实机运行验证

## 决策闭合

- [x] CHK005 指定端口与系统分配的优先级（D-001）已确认并写入 FR-001 至 FR-003
- [x] CHK006 占用进程的处置（D-002）已确认并写入 FR-003
- [x] CHK007 实际端口的传递方式（D-003）已确认并写入 FR-004
- [x] CHK008 完整规格已获得 `Approved`

## Notes

- 需求来源于同步模板 `dsh-plugin-template` 提交 `f7572fb` 及用户要求。
