# Research: 升级 DSH 至 0.3.0-rc.5 并裁剪 bash/pwsh 的 description 参数

## Repository Findings

- `package.json` 当前将全部 `@deepseek-ai/dsh-*` 的 `devDependencies` 锁定在 `0.3.0-rc.2`，`peerDependencies` 为 `>=0.3.0-rc.2`，`cordis` / `cordis-plugin-loader` / `schemastery` 分别锁定 `~4.2.0` / `~1.2.0` / `~3.20.0`。
- `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 列出了 `0.3.0-rc.2` 与旧版 `cordis`/`cosmokit`/`schemastery`，受 `tests/dependency-versions.test.ts` 与宪章原则 I 强校验。
- `@deepseek-ai/dsh@0.3.0-rc.5` 的依赖对齐事实：
  - 全部 `@deepseek-ai/dsh-*` 子包版本为 `0.3.0-rc.5`，Node.js 引擎要求保持 `^24.22.3 || >=26.13.1`。
  - 传递核心包版本：`@deepseek-ai/cordis` `~4.2.1`、`@deepseek-ai/cordis-plugin-loader` `~1.2.1`、`@deepseek-ai/cordis-plugin-include` `~1.2.1`、`@deepseek-ai/schemastery` `~3.20.1`、`@deepseek-ai/cosmokit` `~1.10.1`。
- `@deepseek-ai/dsh-tool-bash@0.3.0-rc.5` 与 `@deepseek-ai/dsh-tool-pwsh@0.3.0-rc.5` 的运行时契约：
  - 两者在 `defineTool` 内部将 `description` 改为可选参数（不带 `required: true`），仅在返回对象外层为 `parameters.required` 补上 `["description", "command"]`。
  - `validateCommandArgs`（`bash`）与 `validatePwshArgs`（`pwsh`）改为 `args.description?.trim().length === 0`，当 `args.description === undefined` 时直接通过校验；仅在显式传入空串或纯空白串时抛出 `ToolArgsError`。
  - `presentCall` 对前台与后台分支均判断 `args.description !== undefined`，省略 `description` 时不再输出 `undefined` 字段。
  - 两者顶层描述仍包含引导句 `Provide \`description\` before \`command\` in the arguments.`；本仓库 `src/bash-instead-of-pwsh/description.ts` 的 `BASH_DESCRIPTION` 同样包含该句。
- `@deepseek-ai/dsh-client-ui-tool@0.3.0-rc.5` 的前端渲染契约：
  - `terminalCardModel` 中的 `shellCall` 改为通过 `'kind' in block && recordedAbsolutePath(block.meta, 'cwd') !== undefined` 识别一次性 `bash`/`pwsh` 调用。
  - 省略 `description` 时，已完成的一次性 `bash`/`pwsh` 调用原生保留 `TerminalBlock` 终端卡片、退出码徽章与后台任务标记，无需插件端额外覆盖工具视图槽位。
- 本仓库现有工具裁剪与协同结构：
  - `src/slim-tool-schema/transform.ts` 当前从 `bash`、`pwsh`、`edit`、`write` 的 `parameters` 移除 `sandbox_permissions` 与 `justification`。
  - `src/slim-tool-schema/index.ts` 通过 `agent.ctx.tools.register()` 为原生会话注册作用域影子，并利用 `usesCustomExecutor` 跳过 PTC 等自定义执行器会话。
  - 当 `changeWorkdir` 开启时，`src/slim-tool-schema/index.ts` 仅注册 `edit` 与 `write` 影子，`bash` 与 `pwsh` 交由 `src/change-workdir/shell-workdir.ts` 合并注册。
  - 当 `changeWorkdir` 关闭且 `bashInsteadOfPwsh` 开启时，Git Bash 替换出的 `bash` 注册在 `agent.ctx` 自有层；此时 `agent.ctx.tools.register()` 会因重名抛出异常，需复用可逆原地补丁机制才能覆盖。
  - `src/tool-change-coordinator.ts` 管理 `slimToolSchema` 与 `changeWorkdir` 的共享影子协调、微任务合批与自写入事件屏蔽。
- 宪章约束（`.specify/constitution.md`）：
  - 原则 I：升级 `dsh` 版本须同步对齐 `package.json`、`pnpm-workspace.yaml` 与 `pnpm-lock.yaml`，通过 `pnpm peers check` 与 `tests/dependency-versions.test.ts`。
  - 原则 II：单测仅覆盖纯函数输入输出与边界条件；`dsh` 版本变更须执行并提醒隔离实机测试（目标版本 `0.3.0-rc.5`）。
  - 原则 III：用户可见行为与宿主版本变化须同步更新 `src/client/locales.ts`、`docs/how-it-works.md` 与 `docs/known-risks.md`。
  - 原则 V：全部跟踪文件仅包含公网 URL 与仓库内相对路径。

## Technical Decisions

*(待 `/speckit-plan` Phase 0 填充)*
