# Research: 升级至 DSH 0.4.0-alpha.2 与直接删除会话

## External References

| Source | Public URL | Cached Path |
| --- | --- | --- |
| DSH v0.4.0-alpha.2 Release | https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-alpha.2 | — |
| DSH 升级指南：`explicit-hostid-workspace-files` | https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-alpha.2/docs/upgrade-guide/v0.4.0-alpha.2/explicit-hostid-workspace-files/guide.md | — |
| DSH 升级指南：`workspace-session-stop-session-ids` | https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-alpha.2/docs/upgrade-guide/v0.4.0-alpha.2/workspace-session-stop-session-ids/guide.md | — |

## Repository Findings

- [package.json](./package.json) 当前锁定 `@deepseek-ai/dsh-*` 为 `0.4.0-alpha.1`、`@deepseek-ai/cordis` 为 `~4.2.2-alpha.3`、`@deepseek-ai/cordis-plugin-loader` 为 `~1.2.2-alpha.3`、`@deepseek-ai/schemastery` 为 `~3.20.2-alpha.3`，`peerDependencies` 声明 `@deepseek-ai/dsh-*` 为 `>=0.4.0-alpha.1`。
- 宪章原则 I 要求 `devDependencies`/`dependencies` 中的 `@deepseek-ai/dsh-*` 锁定同一个确切版本，`peerDependencies` 使用 `>=<锁定版本>`，且全部直接与传递 `@deepseek-ai/*` 依赖写入 [pnpm-workspace.yaml](./pnpm-workspace.yaml) 的 `minimumReleaseAgeExclude` 并清理旧版本残留。
- [tests/dependency-versions.test.ts](./tests/dependency-versions.test.ts) 自动校验全部 `@deepseek-ai/dsh-*` 版本一致、`peerDependencies` 下界一致与 `minimumReleaseAgeExclude` 同步。
- DSH `0.4.0-alpha.2` 的 `WorkspaceFileScope`（`ctx.workspaceFiles.scopeOf` 返回值）移除了 `workspaceRoot: string`，改为 `roots: readonly { host: { kind: 'local' } | { kind: 'exec-host'; id: string }; rootDir: string }[]`。
  - [src/sidebar-file-tools/file-io.ts](./src/sidebar-file-tools/file-io.ts) 的 `resolveScopeRoot` 读取 `scope?.workspaceRoot`，在 `0.4.0-alpha.2` 下返回 `undefined`，导致相对路径解析脱离会话工作区根、写入策略根路径回退为文件父目录。
  - [src/sidebar-file-tools/file-ops.ts](./src/sidebar-file-tools/file-ops.ts) 的 `resolveWorkspaceRoot` 读取 `scope?.workspaceRoot`，在 `0.4.0-alpha.2` 下返回 `undefined`，导致根目录防删防重命名保护失效、`resolve` 路由丧失工作区归属判断以及相对路径解析失效。
- [src/sweeper/index.ts](./src/sweeper/index.ts) 目前采用两阶段清理：先调 `workspaceRegistry.archiveSession` 归档，再扫描 `<DSH home>/sessions/<cwd key>/<session id>` 并 `rm` 删除目录；[src/client/sweeper.tsx](./src/client/sweeper.tsx) 与 [src/client/locales.ts](./src/client/locales.ts) 展示未置顶/已归档计数与归档结果文案。
- DSH `0.4.0-alpha.2` 的 `WorkspaceRegistry` 新增官方 `deleteSession(sessionId: SessionId): Promise<readonly SessionId[]>` 接口，可一次性停止并删除会话及其子代理/侧栏对话后代、清理持久化日志与注册表归档/置顶索引；该接口不询问 `workspace/session-activity` 瀑布，因此调用前需先通过 `ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))` 跳过运行中会话。
- `@deepseek-ai/dsh-home-paths` 当前仅由 [src/sweeper/index.ts](./src/sweeper/index.ts) 使用；改用 `deleteSession` 后该包不再被源码引用。
- DSH `0.4.0-alpha.2` 中 `cordis`、`schemastery`、`cordis-plugin-loader` 升级至 `4.2.2-alpha.4`、`3.20.2-alpha.4`、`1.2.2-alpha.4`；`PLATFORM_MODULES`、`ui-sidebar-files` 偏好桥接、`ui-chat` `turn-tail`、`inputTriggers`、`shortcuts`、`agent-preset` 与 6 项受管官方宿主行均保持兼容。

## Technical Decisions

### Decision 1: 宿主依赖与放行列表对齐

- **Decision**: 将 `package.json` 中全部 `@deepseek-ai/dsh-*` 的 `devDependencies` 设为 `0.4.0-alpha.2`，`peerDependencies` 设为 `>=0.4.0-alpha.2`，`@deepseek-ai/cordis` 设为 `~4.2.2-alpha.4`，`@deepseek-ai/cordis-plugin-loader` 设为 `~1.2.2-alpha.4`，`@deepseek-ai/schemastery` 设为 `~3.20.2-alpha.4`，并从 `package.json` 移除不再使用的 `@deepseek-ai/dsh-home-paths`；同步更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`。
- **Rationale**: 严格符合宪章原则 I 与 [tests/dependency-versions.test.ts](./tests/dependency-versions.test.ts) 约束，并保证 `pnpm peers check` 与隔离实机宿主版本一致。
- **Alternatives considered**: 保留 `@deepseek-ai/dsh-home-paths`；因 `sweeper` 改用官方 `deleteSession` 后全仓再无引用，保留只会增加冗余 peer 约束，故移除。

### Decision 2: `WorkspaceFileScope.roots` 工作区根提取

- **Decision**: 在 [src/sidebar-file-tools/file-io.ts](./src/sidebar-file-tools/file-io.ts) 与 [src/sidebar-file-tools/file-ops.ts](./src/sidebar-file-tools/file-ops.ts) 中抽取出同一语义的解析逻辑：遍历 `scope?.roots`，选取首个 `host?.kind === 'local'` 且 `rootDir` 非空的绑定返回其 `rootDir`。在 [src/client/sidebar-file-tools/context-menu.tsx](./src/client/sidebar-file-tools/context-menu.tsx) 对携带非空 `hostId` 的远程上下文目标直接返回空菜单。
- **Rationale**: DSH `0.4.0-alpha.2` 已完全移除 `WorkspaceFileScope.workspaceRoot`，`roots` 为官方唯一数据结构；本地文件服务只作用于本机，排除远程 `exec-host` 目标可防止误对本机路径发起 `/ops/*` 操作。
- **Alternatives considered**: 猜测第一个 `roots[0]` 而不检查 `host.kind`；遇到纯远程 `exec-host` 会话时会将远程目录当作本机路径，存在越界与误删风险，故拒绝。

### Decision 3: `session-sweeper` 改用 `WorkspaceRegistry.deleteSession` 直接删除

- **Decision**: 重写 [src/sweeper/index.ts](./src/sweeper/index.ts) 的 `createSweepHandler`，对合并去重后的 `body.ids` 与 `registry.archivedSessionIds`（排除 `keepIds`）先调用 `ctx.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([]))` 跳过运行中会话，随后直接调用 `registry.deleteSession(id)` 永久删除会话与后代；移除 `archiveSession` 调用、磁盘目录扫描、`dshHomePath` 与响应中的 `archived`/`archivedIds` 字段，并同步更新 [src/client/sweeper.tsx](./src/client/sweeper.tsx)、[src/client/locales.ts](./src/client/locales.ts) 与实机测试脚本。
- **Rationale**: `WorkspaceRegistry.deleteSession` 是 DSH `0.4.0-alpha.2` 官方删除入口，原子清理会话日志（兼容 JSONL 与 SQLite）、子代理/侧栏后代与注册表索引；`deleteSession` 本身不询问 `workspace/session-activity`，因此在路由层前置活动检查即可完整保留「跳过运行中会话」承诺。
- **Alternatives considered**: 先 `archiveSession` 再 `deleteSession`；违背用户「直接删除，不先归档」的要求。

