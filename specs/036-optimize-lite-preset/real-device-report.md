# 真机端到端验收报告

- **日期**: 2026-12-01 / 2026-12-02
- **宿主版本**: `@deepseek-ai/dsh` `0.2.2-rc.5`（Web 面，`@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-web-app` + HMR live）
- **隔离环境**: 临时 profile `rdt-036-e2e`（链接安装当前 worktree、mock provider、测试完成后已彻底删除）
- **结果**: 9 / 9 项端到端用例全部通过（后端 E1–E5 + 浏览器/HTTP B1–B4）

## 后端实机验证（E1–E5）

| 用例 | 结果 | 实测观测数据 |
| --- | --- | --- |
| E1 装载激活 | PASS | 根行、7 个功能行（含新增 `slim-tool-schema`）与 `preset-lite` 共 9 个条目全部 `disabled: false` 且 `fiber.state === 2`（ACTIVE） |
| E2 `preset-lite` 行为提示词与 `read` 300 行上限 | PASS | `codex:concise-updates` 与 `codex:evidence-stop-loss` 两段英文共 115 词（< 120 词，较原 220 词降幅 ~48%–52%），含 `real command output and exit code` 规则、无 `{{`，多轮系统提示词逐字一致；对 350 行测试文件默认调用 `read` 准确在第 300 行截断并附 `offset=301` 续读提示 |
| E3 `slim-tool-schema` 启停、PTC 跳过与执行透传 | PASS | `lite` 与 `standard` 的 `pwsh`/`edit`/`write` 均移除 `sandbox_permissions` 与 `justification`，`pwsh` 顶层描述由 2007 字符精简至 702 字符（降幅 65%），保留 `description` 入参；`ptc` 预设正常保留 `run_code`；真实调用 `write` + `edit` 落盘正确；停用 `slim-tool-schema` 后立即恢复官方 2007 字符原始描述，重新启用再次生效 |
| E4 `official-features` 直写 profile、预设健康与停用不回滚 | PASS | 停用 5 项活跃宿主功能对应的 6 条宿主行后，`cordis.patch.yml` 持久化写入 `disabled: true`；`standard`/`lite`/`ptc`/`minimal`/`cordis` 全部健康无 `broken`；`standard` 工具数从 31 降至 27（移除 4 个 `schedule_*` 工具），`harness:source`、`app:web-surface`、`mcp-resource-servers`、`ui:deliverable-file-references`、`tool:schedule` 5 段提示词消失；停用 `official-features` 行后 `cordis.patch.yml` 保持不变 |
| E5 干净重启持久化验证 | PASS | 在 `official-features` 保持停用的情况下全新重启 DSH，上述 6 条宿主行保持 `disabled: true` 且 5 个预设全部健康；重新开启后 `cordis.patch.yml` 冗余覆写自动清理 |

## 浏览器与 HTTP 路由实机验证（B1–B4，Playwright + Chrome）

| 用例 | 结果 | 实测观测数据 |
| --- | --- | --- |
| B1 `GET /api/dsh-practical-tools/status` | PASS | 返回 HTTP 200，7 个功能行（含 `slimToolSchema`）全部为 `true` |
| B2 `GET/POST /api/dsh-practical-tools/official-features` | PASS | 返回 6 项功能顺序与 `writable: true`；`workspaceDependencies` 正确标识 `unavailable: true` / `conditional-off`，对其 POST 返回 HTTP 409 `unavailable` 且不写 `cordis.patch.yml`；POST 关闭 `harnessDevContext` 与 `plan` 后 `disabledRows` 准确返回 `["ui-plan", "harness-dev-context"]` 并落盘 |
| B3 Plugins 详情页与「官方功能开关」配置页 UI | PASS | 详情页完整显示 README 中的「已知风险」（始终清理 `sandbox_permissions`/`justification`）与「预期功能」（考虑去除 `bash` 的 `description` 入参），7 个功能行开关（含「精简工具 Schema」）全部可见；点开「配置 官方功能开关」后显示「当前已禁用的受管宿主行」汇总（含 `harness-dev-context`、`ui-plan`）、每项变更内容与范围说明（含 `plan` 注明改不了 `exit_plan_mode`、`present` 注明改不了 `present`）及 `workspace-dependencies` 的「环境未启用」标签；页面内直接点击切换「DSH 开发上下文」开关恢复为 `aria-checked="true"` 并实时同步后端状态 |
| B4 状态恢复与控制台检查 | PASS | 恢复剩余测试开关后 `disabledRows` 归空，除 B2 主动触发的 409 负例请求外零控制台报错与零未捕获异常 |
