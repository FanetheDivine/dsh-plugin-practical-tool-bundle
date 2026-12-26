# Feature Specification: 升级至 DSH 0.4.0-alpha.2 与直接删除会话

**Feature Branch**: `feat/114-upgrade-dsh-alpha2`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "升级本插件到最新 DSH（0.4.0-alpha.2），自行推进：修复兼容问题、做实机测试保证功能正常，合并 PR，然后 release。额外要求：删除会话功能改为使用官方接口直接删除，不先归档。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 对齐 DSH 0.4.0-alpha.2 依赖并完成全量兼容性修复 (Priority: P1)

插件开发依赖、peer 依赖范围与 pnpm 放行配置升级至 DSH `0.4.0-alpha.2` 及配套 `cordis`/`schemastery` 版本，插件可在 `0.4.0-alpha.2` 宿主中正常装载、构建、通过校验并运行全部功能行。

**Why this priority**: 依赖与构建对齐是所有运行时验证与发布的前提。

**Independent Test**: `[Unit: Function I/O]` 更新依赖后 `pnpm run full-check`、`pnpm peers check` 与 `tests/dependency-versions.test.ts` 全部通过；`[Real-Device: DSH]` 隔离安装 `@deepseek-ai/dsh@0.4.0-alpha.2` 后插件 6 个行均处于 `ACTIVE` 状态且无控制台错误。

**Acceptance Scenarios**:

1. **Given** 插件已安装 `0.4.0-alpha.2` 系列依赖，**When** 运行 `pnpm peers check` 与 `pnpm run full-check`，**Then** 全部检查退出码为 `0` 且无未满足的 peer 依赖。
2. **Given** 隔离实机启动 `@deepseek-ai/dsh@0.4.0-alpha.2` 并启用本插件，**When** 查询 `/api/dsh-practical-tools/status` 与打开各配置面板，**Then** 所有功能行与前端交互正常可用。

---

### User Story 2 - 修复侧栏文件增强在 DSH 0.4.0-alpha.2 下的工作区作用域解析 (Priority: P1)

在 DSH `0.4.0-alpha.2` 移除 `WorkspaceFileScope.workspaceRoot` 并改为 `roots` 后，侧栏文件读写与文件树操作路由依然能够正确识别会话的本地工作区根目录，保持相对路径解析、工作区归属判定及根目录防删/防重命名保护生效。

**Why this priority**: 不修复该兼容问题会导致文件树重命名/删除根目录保护失效，以及相对路径读写与 `/ops/resolve` 行为异常。

**Independent Test**: `[Unit: Function I/O]` 使用 `{ sessionId, roots: [{ host: { kind: 'local' }, rootDir }] }` 形态的 `scopeOf` 返回值测试 `createSidebarFileIoService` 与 `createSidebarFileOpsService`，验证相对路径读写、`resolve`、`rename`/`delete` 根目录保护；`[Real-Device: DSH]` 在实机侧栏完成文件读取、保存、新建、重命名、删除及根目录右键保护验证。

**Acceptance Scenarios**:

1. **Given** 宿主 `workspaceFiles.scopeOf(sessionId)` 返回 `0.4.0-alpha.2` 结构的 `{ sessionId, roots }`，**When** 通过 `/sidebar-file-tools/file` 读取或保存工作区内相对路径文件，**Then** 正确解析至会话工作区根目录并完成读写。
2. **Given** 宿主 `workspaceFiles.scopeOf(sessionId)` 返回 `{ sessionId, roots }`，**When** 对工作区根目录发起重命名或删除请求，**Then** 拒绝操作并返回 `workspace-root-protected`。
3. **Given** 宿主 `workspaceFiles.scopeOf(sessionId)` 返回 `{ sessionId, roots }`，**When** 调用 `/sidebar-file-tools/ops/resolve` 解析路径，**Then** 正确返回 `insideWorkspace` 与 `workspaceRoot`。

---

### User Story 3 - 使用官方接口直接删除会话，不先归档 (Priority: P1)

用户点击侧栏底部「清理会话」并确认后，插件直接调用宿主 `WorkspaceRegistry.deleteSession` 删除未置顶、非保护与已归档会话，跳过运行中会话与前端打开中会话及其祖先，不再先调用 `archiveSession` 归档，也不再手工扫描并删除会话目录。

**Why this priority**: 替代原本两阶段手删方案，直接复用 DSH `0.4.0-alpha.2` 官方删除能力，覆盖 JSONL/SQLite 持久化、子代理与侧栏分支后代以及注册表索引清理。

**Independent Test**: `[Unit: Function I/O]` 测试 `createSweepHandler` 与 `createSweepApi`：验证 `deleteSession` 直接被调用且不调用 `archiveSession`、`workspace/session-activity` 运行中会话被跳过、`keepIds` 保留、各错误码（未知会话、父会话仍存在的子代理、他进程锁占用、失败）分类计数准确；`[Real-Device: DSH]` 在实机创建多个会话（普通、置顶、打开中、运行中、已归档），验证点击清理后非保护空闲会话被直接永久删除且无归档残留。

**Acceptance Scenarios**:

1. **Given** 存在未置顶且未打开的空闲会话与已归档会话，**When** 用户确认执行清理，**Then** 直接调用 `workspaceRegistry.deleteSession` 删除目标会话，且不调用 `archiveSession`。
2. **Given** 某会话正处于运行中（`workspace/session-activity` 返回活动项）或在 `keepIds` 中，**When** 执行清理，**Then** 跳过该会话且不调用 `deleteSession`。
3. **Given** `deleteSession` 因其他进程持有写锁或释放超时而拒绝，**When** 清理完成，**Then** 按延后或失败准确统计并在面板结果行展示给用户，不影响其余会话删除。

---

### Edge Cases

- `WorkspaceFileScope.roots` 为空数组或仅含非本地 `exec-host` 绑定时，本地文件操作安全回退为无本地工作区根（不崩溃、不误判工作区根）。
- `deleteSession` 同时删除主会话与子代理/侧栏后代时，同一批次中后续出现的已删后代 id 返回 `WorkspaceUnknownSessionError` 时应静默跳过，不计入 `failed`。
- 独立存在的已归档子代理会话若其父会话处于保留状态，`deleteSession` 抛出 `WorkspaceSessionDeleteOriginError` 时应计入 `skipped` 而非 `failed`。
- `deleteSession` 遇到 `SessionAlreadyOwnedError`（或 `session/already-owned`）时计入 `deferred` 并保留日志等待释放。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `package.json` 中的全部 `@deepseek-ai/dsh-*` 直接依赖 MUST 锁定为 `0.4.0-alpha.2`，`peerDependencies` 中的 `@deepseek-ai/dsh-*` MUST 声明为 `>=0.4.0-alpha.2`，`@deepseek-ai/cordis`、`@deepseek-ai/cordis-plugin-loader`、`@deepseek-ai/schemastery` MUST 对齐至 `0.4.0-alpha.2` 所声明的版本，且不再使用的 `@deepseek-ai/dsh-home-paths` MUST 从直接依赖与锁文件放行列表中清理。
- **FR-002**: `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` MUST 同步更新为 `0.4.0-alpha.2` 与配套 `cordis`/`cosmokit`/`schemastery` 版本，并移除旧版本残余条目。
- **FR-003**: `src/sidebar-file-tools/file-io.ts` 与 `src/sidebar-file-tools/file-ops.ts` MUST 从 `WorkspaceFileScope.roots` 提取本地绑定（`host.kind === 'local'`）的 `rootDir` 作为本地工作区根目录，并兼容仅有 `roots` 的 `0.4.0-alpha.2` 接口。
- **FR-004**: `src/sweeper/index.ts` MUST 直接调用 `workspaceRegistry.deleteSession(id)` 永久删除候选会话与 `registry.archivedSessionIds` 中的会话，禁止调用 `archiveSession` 或手工遍历删除 `<DSH home>/sessions` 目录。
- **FR-005**: `src/sweeper/index.ts` 在调用 `deleteSession(id)` 前 MUST 通过 `ctx.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([]))` 检测活动状态，运行中会话 MUST 跳过并记入 `skipped`（`active: ...`）。
- **FR-006**: `src/client/sweeper.tsx` 与 `src/client/locales.ts` MUST 移除先归档后删除的交互文案与 `result.archived` 分支，准确展示直接删除结果（已删除、跳过、被占用延后、失败）。
- **FR-007**: `docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `changelogs/`（在发布时）MUST 与最新实现同步。

### Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `pnpm peers check` 退出码为 `0`。
- **SC-002**: `pnpm format && pnpm run full-check`（含 `typecheck`、`lint`、`test:code`、`build`、`test:dist`）退出码为 `0`。
- **SC-003**: 四重隔离实机测试在 `@deepseek-ai/dsh@0.4.0-alpha.2` 上全部核心场景通过且浏览器控制台无异常错误。

## Assumptions

- 本插件服务端文件编辑与 `/ops/*` 仍服务于本机本地工作区；当 `WorkspaceFileScope.roots` 仅包含非本地 `exec-host` 时不把远程路径当作本机工作区根目录。
- 前端与用户均不再需要「先归档」步骤的计数反馈；面板概览仍保留「未置顶 N 个 · 已归档 M 个」以提示待清理范围。
