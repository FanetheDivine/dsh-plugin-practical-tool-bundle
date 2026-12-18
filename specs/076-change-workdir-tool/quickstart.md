# Quickstart & Verification Guide: change_workdir 工具与配置调整

**Feature**: `feat/076-change-workdir-tool` | **Date**: 2026-12-18

## 前置准备（Worktree 环境）

在 `worktrees/076-change-workdir-tool` 中安装依赖（若尚无 `node_modules`）：

```sh
pnpm install --frozen-lockfile
```

## 自动化验证

```sh
# 1. 源码质量与全部单元测试
pnpm format && pnpm check

# 2. 完整构建与产物测试（dist/ 与 npm pack 验证）
pnpm run full-check
```

### 重点测试覆盖

1. **`tests/change-workdir.test.ts`**：
   - `path` 为 `undefined`、省略、`""`、空白串、`"/"`、`"///"`、`"."`、`"./"` 均回到会话初始工作区根目录。
   - 相对子路径（`"packages/app"`）、带前导斜杠子路径（`"/packages/app"`）、工作区内绝对路径正常切换，且第二次切换仍基于工作区根而非当前子目录。
   - 会话位于 `enter_worktree` 目录时，仍以 `session.header.cwd` 为工作区根基准。
   - 逃逸路径（`"../outside"`、`"a/../../outside"`、工作区外绝对路径、指向工作区外的符号链接）、不存在目录、普通文件路径、含 NUL 字节及无 Agent 上下文均被拒绝且保持当前目录不变。
   - 重复切换到当前所在目录不产生冗余通知/变更，返回 `{ cwd, workspace }`。
   - 原生与 PTC 会话下 `bash` 与 `pwsh` 移除 `workdir` 参数、清理描述引导、剥离运行时传入 `workdir`，以及与 `slimToolSchema`、`bashInsteadOfPwsh` 组合共存与热启停恢复。
2. **`tests/agent-tools.test.ts` 与 `tests/client-agent-tools.test.ts`**：
   - `changeWorkdir` 默认值、volatile 更新热切换、探针计数与 Plugins 页 4 个开关渲染及差异写入。
3. **`tests/official-features-route.test.ts` 与 `tests/client-official-features.test.ts`**：
   - `official-features` 仅注册 2 条路由（不再注册 `/worktree-config`），配置面板仅按顺序展示「上下文压缩配置」与「关闭的插件配置」。
4. **`tests/metadata.test.ts` 与 `tests/package-pack.test.ts`**：
   - 元数据、中英文字典键集一致与打包清单回归。

## 实机端到端验证（推荐）

按 `.dsh/skills/real-device-test/SKILL.md` 流程在真实 DSH 宿主中验证：
1. 在 `standard`、`lite`、`ptc` 预设新建会话，确认 `change_workdir` 存在于可用工具目录，且 `bash` / `pwsh` 不含 `workdir` 参数与 `workdir` 引导语。
2. 调用 `change_workdir` 切入仓库子目录后，执行相对路径文件读取与 shell 命令，确认 `Current working directory` 与返回 `{ cwd, workspace }` 正确；再以 `path: "/"` 切回根目录。
3. 打开 Plugins 页「优化Agent工具」确认 `changeWorkdir` 开关可保存并热生效；打开「官方插件配置」确认不再展示「Worktree 配置」区块。
