<!-- Maintained exclusively by speckit-intake. Other commands treat this file as read-only. -->

# Issues: change_workdir 工具

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | clarify | 规格未覆盖移除 `bash` 工具 `workdir` 参数的要求 | 在规格中补充移除 `bash` 工具 `workdir` 参数的需求与澄清项 | New Requirement | /speckit-specify | US5, FR-011, FR-012, SC-005 | Resolved | 用户要求新增移除 `bash` 的 `workdir` | [spec.md](./spec.md), [shell-workdir.ts](../../src/change-workdir/shell-workdir.ts) |
| I-002 | 2026-12-18 | clarify | 规格未覆盖移除 `official-features` 中「Worktree 配置」的要求 | 在规格中补充移除「Worktree 配置」区块、路由、默认配置及文案的需求 | New Requirement | /speckit-specify | US6, FR-013, FR-014, SC-006 | Resolved | 用户要求移除「Worktree 配置」 | [spec.md](./spec.md), [index.ts](../../src/official-features/index.ts) |
| I-003 | 2026-12-19 | real-device-test | 真实 Cordis 宿主上 `isCustomExecutorAgent` 直接读取未声明 `inject` 的 `host.agentPresets` 导致进程抛出 `Error: cannot get property "agentPresets" without inject` 崩溃 | 仅经 `host.get('agentPresets')` 安全读取可选 `agentPresets` 服务并加异常兜底，不在未注入属性上直接取值 | Implementation Gap | /speckit-converge | US3, US5, FR-011 | Resolved | 实机测试 `gui-run.log` 捕获未捕获异常 | [shell-workdir.ts](../../src/change-workdir/shell-workdir.ts), [change-workdir.test.ts](../../tests/change-workdir.test.ts) |
