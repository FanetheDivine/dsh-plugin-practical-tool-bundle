<!-- Maintained exclusively by speckit-intake. Other commands treat this file as read-only. -->

# Issues: change_workdir 工具

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | clarify | 规格未覆盖移除 `bash` 工具 `workdir` 参数的要求 | 在规格中补充移除 `bash` 工具 `workdir` 参数的需求与澄清项 | New Requirement | /speckit-specify | US5, FR-011, FR-012, SC-005 | Resolved | 用户要求新增移除 `bash` 的 `workdir` | [spec.md](./spec.md), [shell-workdir.ts](../../src/change-workdir/shell-workdir.ts) |
| I-002 | 2026-12-18 | clarify | 规格未覆盖移除 `official-features` 中「Worktree 配置」的要求 | 在规格中补充移除「Worktree 配置」区块、路由、默认配置及文案的需求 | New Requirement | /speckit-specify | US6, FR-013, FR-014, SC-006 | Resolved | 用户要求移除「Worktree 配置」 | [spec.md](./spec.md), [index.ts](../../src/official-features/index.ts) |
