<!-- Maintained exclusively by speckit-intake. Read-only for all other commands. -->

# Issues

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-20 | Phase 6 (T024) | 隔离实机 `browser-test.mjs` 用例 `E1` 调用 `POST /api/dsh-practical-tools/agent-optimization/probe` 返回 HTTP 403，连带触发 `C4` 控制台 403 报错 | 隔离实机启动脚本 `.dsh/skills/real-device-test/scripts/gui-up.sh` 注入 `DSH_PRACTICAL_TOOLS_PROBE=1`，`E1` 与 `C4` 均通过 | Implementation Gap | /speckit-converge | FR-013, T016 | Routed | 探针写操作受 `DSH_PRACTICAL_TOOLS_PROBE=1` 门控，`gui-up.sh` 需默认开启 | `.dsh/skills/real-device-test/scripts/gui-up.sh` |
