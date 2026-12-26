# Data Model: 升级至 DSH 0.4.0-alpha.2 与直接删除会话

## 1. WorkspaceFileScope（宿主只读输入契约）

| 字段 | 类型 | 约束 | 用途 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 非空 | 关联会话标识 |
| `roots` | `readonly WorkspaceRootBinding[]` | 可选数组 | 会话挂载的工作区根目录列表 |
| `roots[].host.kind` | `'local' \| 'exec-host'` | 必填 | 区分本机与远程执行宿主 |
| `roots[].rootDir` | `string` | 非空路径 | 对应宿主上的根目录 |

解析规则：从 `roots` 查找首个 `host.kind === 'local'` 且 `rootDir` 非空的绑定；未命中时返回 `undefined`。

## 2. SweepResponse（`POST /api/dsh-practical-tools/sweep` 响应模型）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | `boolean` | 请求是否成功受理 |
| `deleted` | `number` | 成功调用 `deleteSession` 删除的候选会话数 |
| `skipped` | `number` | 被 `keepIds`、运行中状态或父会话保留的子代理约束跳过的会话数 |
| `deferred` | `number` | 因 `SessionAlreadyOwnedError` 暂时无法删除的会话数 |
| `failed` | `number` | 非法 id 或 `deleteSession` 失败的会话数 |
| `reasons` | `Record<string, string>` | 跳过、延后与失败的原因摘要 |
| `deletedIds` | `string[]` | 已删除的候选会话 id 列表 |
| `skippedIds` | `string[]` | 已跳过的会话 id 列表 |
| `deferredIds` | `string[]` | 延后删除的会话 id 列表 |
| `failedIds` | `string[]` | 失败的会话 id 列表 |

状态迁移：候选会话 id ∈ `body.ids ∪ registry.archivedSessionIds` → 校验 id 合法性 → 命中 `keepIds` 归入 `skipped` → 命中批内已删除后代跳过 → 检查 `workspace/session-activity` 非空归入 `skipped` → 调用 `registry.deleteSession(id)` 并按结果归入 `deleted` / `skipped` / `deferred` / `failed`。
