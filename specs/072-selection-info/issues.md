<!-- 本文件仅由 speckit-intake 维护，其他命令只读。 -->

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | 实现后验收 | 中文选区信息使用全角逗号且颜色与语言标签同为次要色，文字不够醒目 | 使用英文逗号分隔，并提高选区信息的颜色与字重使其更醒目 | Spec Mismatch | /speckit-specify | FR-004, FR-007, SC-004, T002, T004, T005, T006, T009, T011 | Resolved | 用户实机反馈：改为英文逗号并让文字更醒目；已由 Phase 6 T015-T018 完成并通过实机验证 | `specs/072-selection-info/spec.md` |
