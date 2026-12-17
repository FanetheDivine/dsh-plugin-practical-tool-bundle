<!-- Maintained exclusively by speckit-intake; read-only for all other commands. -->

# Issues: 058-quote-file-text

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-17 | Acceptance | 文本引用序列化与芯片标签中的 `<路径>` 使用工作区相对路径 | 序列化文本 `[<路径> <行:列-行:列>](<选中文本>)` 中的 `<路径>` 改为绝对路径（与 DSH 原生 `@` 引用一致），芯片标签显示 `<文件名> <行:列-行:列>`（与 DSH `@` 芯片仅展示文件名一致，避免 240px 芯片截断文件名与行列，悬停提示保留完整绝对路径） | Spec Mismatch | `/speckit-specify` | FR-006, FR-007, SC-002, D-003 | Resolved | 用户在人工验收时提出调整为绝对路径并与 DSH `@` 保持一致；已完成 Phase 6 实现、单测与实机 HMR 验证 | `specs/058-quote-file-text/spec.md`, `specs/058-quote-file-text/plan.md`, `specs/058-quote-file-text/data-model.md`, `specs/058-quote-file-text/tasks.md` |
