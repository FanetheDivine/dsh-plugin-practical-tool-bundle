# Research: change_workdir 工具、bash/pwsh workdir 移除与 Worktree 配置清理

**Feature**: `feat/076-change-workdir-tool` | **Date**: 2026-12-18

## 1. 宿主工作目录机制与预设可见性

- **Decision**: 通过宿主 `ctx.tools.register()` 注册 `change_workdir`，并在执行时调用宿主 `ctx.workingDirectory.set()` 提交目录变更，返回 `{ cwd, workspace }`。
- **Rationale**:
  - 宿主 `@deepseek-ai/dsh-working-directory` 的 `WorkingDirectoryService` 维护 `workingDirectory` 会话投影（折叠 `session.header.cwd` 与 `workspace-root/change` 事件），提交变更时自动写入日志并在目录实际变化时通过 `agent.inject()` 发送变更通知。
  - 宿主 `tool-fs`、`tool-fs-search`、`tool-bash`、`tool-pwsh` 与 `tool-bash-persistent` 均通过 `ctx.workingDirectory.ensure()` 读取当前目录；`dsh-working-directory-context` 每轮通过 `<system-reminder>` 注入 `Current working directory: "<cwd>".`；本包前端 `sidebar-file-tools/session-cwd.ts` 也按 `workingDirectory` 投影解析目录。
  - 在宿主 `ctx.tools` 全局作用域注册的工具会自动被 `dsh-tool-registry-native`（服务 `standard`、`cordis`、`lite`、`minimal` 与自定义预设）及 `dsh-tool-registry-ptc`（服务 `ptc` 预设的 `tools.change_workdir` SDK 绑定）继承，而 `chat` 预设的 `allow: [web_search, web_fetch]` 会天然保持隔离。
- **Alternatives Considered**:
  - 在每个预设内分别插入子行：需覆写官方预设清单并增加升级维护成本，违背“最简工具注入”决定（D-002）。

## 2. 原始 `working_directory` 工具与新契约对齐

- **Decision**: 参照 `@deepseek-ai/dsh-tool-working-directory@0.2.2-rc.3` 极简定义风格实现 `change_workdir`，参数改为 `path?: string`，返回值改为 `{ cwd, workspace }`，渲染函数返回 `JSON.stringify(value)`。
- **Rationale**:
  - 原工具的 `description` 简洁说明行为与既有进程目录保持独立，参数 `description` 直接承载用法与默认值。
  - 返回 `{ cwd, workspace }` 满足 D-005 要求：模型切换到子目录且历史被压缩后仍可通过调用返回值获知工作区根目录与当前目录，无需每轮系统提示词额外注入 `Workspace root`。
- **Alternatives Considered**:
  - 在 `systemPrompt.context` 额外注册 `Workspace root` 段：增加每轮固定上下文 token，已被 D-005 排除。

## 3. 工作区基准与宽松子路径校验

- **Decision**: 以 `agent.session.header.cwd ?? ctx.workingDirectory.defaultDirectory` 作为唯一工作区根目录；对 `undefined`、空串、空白串、`'.'`、`'./'` 及纯 `'/'` 段统一回到工作区根目录；其余输入先尝试解析（带单前导 `/` 如 `'/sub'` 在非工作区内绝对路径时去掉前导 `/` 按工作区相对子路径解析），优先使用 `ctx.fs.resolve` + `ctx.fs.contains` + `ctx.fs.stat` + `ctx.fs.processPath` 验证规范真实路径位于工作区内且为目录（测试或无 `ctx.fs` 时提供等价的 `node:fs/promises` + `node:path` 真实路径包含检查）。
- **Rationale**:
  - `WorkingDirectoryService.set()` 默认把相对路径基于 `this.get(session)`（当前工作目录）解析，因此必须由 `change_workdir` 先基于初始工作区根解析并完成边界校验，再将规范绝对路径传给 `ctx.workingDirectory.set()`。
  - `ctx.fs.resolve()` 会跟随符号链接与联接点解析真实目标，配合 `ctx.fs.contains(workspaceTarget, candidateTarget)` 可从根本上拦截外指符号链接与 `../` 越界，同时正确处理 Windows 大小写不敏感路径。
- **Alternatives Considered**:
  - 仅用纯字符串 `path.resolve` 检查：无法拦截工作区内指向外部目录的符号链接或 Windows 目录联接点。

## 4. `bash` 与 `pwsh` `workdir` 移除及多能力冲突协调

- **Decision**: 将 `changeWorkdir` 作为 `agent-tools` 的第四个配置开关与能力子插件，并与 `slimToolSchema` 及 `bashInsteadOfPwsh` 协调工作：
  1. 对预设层继承的 `bash` 与 `pwsh`，由 `slimToolSchema` 与 `changeWorkdir` 共享会话级影子合成逻辑，在 `agent.ctx.tools.register()` 中生成单一合并影子（合并参数裁剪列表与 `workdir` 清理），避免两个能力同时注册同名工具触发 `NamedEntries` 重复注册冲突；通过 `tools.registered?.() ?? tools.get()` 读取底层定义，确保同时覆盖原生预设与 PTC 预设。
  2. 对 `bashInsteadOfPwsh` 在 `agent.ctx` 自身挂载的私有 `bash` 定义（已存在于 `agent.ctx` 自有层，无法再次 `agent.ctx.tools.register` 覆盖），通过基于 `WeakMap` 的可逆原地补丁移除 `workdir` 参数、清理 `BASH_DESCRIPTION` 中的 `workdir` 引导句并剥离执行/呈现参数中的 `workdir`；当 `changeWorkdir` 关闭或 `agent-tools` 停用时精确还原原属性。
  3. 对 `execute` 与 `presentCall` 包装剥离越界传入的 `workdir` 参数（复用 `job_output` 影子的剥离模式），防止模型幻觉传入 `workdir` 绕过或污染终端卡片显示。
- **Rationale**:
  - `@deepseek-ai/dsh-tools` 的 `NamedEntries` 禁止同一 `agent.ctx` 作用域层出现两次同名 `register()`；统一合并影子与可逆补丁是保证 `slimToolSchema`、`bashInsteadOfPwsh` 与 `changeWorkdir` 任意排列组合、任意顺序热启停均无冲突的唯一无侵入方案。
- **Alternatives Considered**:
  - 两个能力各自调用 `agent.ctx.tools.register()`：后加载者会因重复注册报错被跳过，导致 `bash`/`pwsh` 缺少其中一项裁剪。

## 5. 移除 `official-features` 中的「Worktree 配置」

- **Decision**: 彻底删除 `official-features` 中与 Worktree 目录配置相关的后端模块（`src/official-features/worktree-config.ts`）、前端模块（`src/client/worktree-config.tsx`）、路由常量（`WORKTREE_CONFIG_PATH`）、默认配置（`cordis.patch.yml` 中的 `worktree`）、启动自动写入逻辑（`ensureDefaultApplied`）、字典键（`worktreeConfig.*`）以及对应测试与文档引用。
- **Rationale**:
  - 遵循项目极简原则，不保留兼容垫片或未使用的路由；已有用户 profile 若仍残留旧 `worktree` 配置字段，会被 `official-features` 自然忽略而不报错。
- **Alternatives Considered**:
  - 仅在 UI 隐藏区块而保留路由与启动自动写入：无法满足用户彻底移除「Worktree 配置」及停止改写宿主 `worktree` 行的意图。
