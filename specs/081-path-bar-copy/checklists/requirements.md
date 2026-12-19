# Requirements Checklist: 顶部路径栏常驻输入与选区复制

**Purpose**: 检查规格是否完整、可验证、内部一致，能否直接支撑计划与任务生成
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)

**Note**: 本清单由 `/speckit-specify` 初评，`/speckit-clarify` 与复审后更新。
**Review Ownership**: 本清单属于复审方。只有复审方判定条目满足时才标记 `[x]`。
**Marker Semantics**: `[x]` 表示需求质量条目已审查通过，表示可以进入计划阶段。

## 覆盖完整

- [x] CHK001 选区保留与复制能力覆盖文件浏览页与文档预览页（US1、FR-001、FR-002）
- [x] CHK002 视觉两态样式对齐与尺寸一致性已明确约定（US2、FR-003）
- [x] CHK003 输入框值重置时机覆盖 Enter、Escape、blur、focus 与路径更新（US2、FR-004）
- [x] CHK004 原路径标签 DOM 兼容、观察器范围约束与清理机制已明确（FR-005、FR-006）

## 可验证

- [x] CHK005 每条功能需求均可通过 DOM/React 单元与集成测试及样式断言验证
- [x] CHK006 每条成功标准均包含明确的检查命令或可测量结果

## 决策闭合

- [x] CHK007 视觉样式、重置时机与 DOM 兼容方案已结合代码库确认，无未决问题
- [x] CHK008 完整规格已获得 `Approved`

## Notes

- 需求来源于用户报告：顶部 path 输入框选中文本后释放鼠标切换为 input 导致无法复制。
