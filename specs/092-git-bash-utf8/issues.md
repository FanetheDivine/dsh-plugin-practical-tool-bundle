# Issues: Windows Git Bash UTF-8 环境变量注入

| ID | Date | Summary | Classification | Route | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-22 | `mountSidebarTerminalUtf8` 将 `subCtx.subprocess`（Cordis `Service` Proxy）传给 `installTerminalUtf8Bridge`，Proxy 每次读取方法返回新包装函数导致 `target.spawnTerminal === patched` 为 `false` 并返回空清理函数，停用 `sidebar-file-tools` 后未能还原 `spawnTerminal` | Implementation Gap | `/speckit-converge` | Resolved | 实机验证 `PASS_2_ROW_DISABLED` 后新建终端仍输出 `DISABLED_LANG=[C.UTF-8]`；已改用 `Object.getOwnPropertyDescriptor` 校验写入身份与 `Reflect.deleteProperty` 还原，补充真实 Cordis `Service` 单元测试并通过隔离实机 `DISABLED_LANG=[]` 复测 |
