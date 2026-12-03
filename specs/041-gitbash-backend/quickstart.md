# Quickstart & Verification Guide: Git Bash Backend

**Branch**: `feat/041-gitbash-backend` | **Date**: 2026-12-03

## Prerequisites

- Windows 10/11，已安装 Git for Windows（`git --version` 可用，且存在 `Git\bin\bash.exe`）。
- Node.js >= 24.9.0，pnpm 11。
- 在当前 worktree 中安装依赖（若尚未安装）：`pnpm install`。

## Automated Checks

在 worktree 根目录执行：

```bash
pnpm format
pnpm check
pnpm build
```

全部命令需以 exit code 0 通过，包含：
- `tsc --noEmit` 类型检查
- `biome check .` 代码规范检查
- `vitest run --project code`（覆盖 Git Bash 探测、执行器、沙箱模式分流与动态切换、报错提示与 `parseExitStatus` 兼容、`slim-tool-schema` 仅裁参数、元数据与依赖校验）
- `tsdown` + `tsc -p tsconfig.build.json` + `vitest run --project dist`（覆盖产物新鲜度、包内容与前端产物）

## Verification Scenarios

### 1. 本机 Git Bash 探测与执行（`danger-full-access`）

1. 在 Windows 上以 `danger-full-access` 模式启动启用本插件的 DSH 会话。
2. 检查模型工具列表：仅见 `bash`，不见 `pwsh`。
3. 检查 `bash` 工具 `description`：包含 Windows Git Bash（MSYS2）、不能通过独立 argv 传参、MSYS 路径自动转换与 Windows/POSIX 路径说明。
4. 执行标准 GNU bash 语法命令（如 `uname -a && bash --version`）：输出显示本机 Git for Windows 的 `GNU bash` 与 `MINGW`/`Msys`，而非 `rubash`。

### 2. 受限模式保留 `pwsh` 与动态切换

1. 新建或切换会话至 `workspace-write` 或 `read-only` 模式。
2. 验证会话暴露 `pwsh` 而非 Git Bash `bash`。
3. 在同一会话中切换到 `danger-full-access` 模式，验证工具立即切换为 Git Bash `bash`；再切回 `workspace-write`，验证 `pwsh` 立即恢复。

### 3. 报错提示与终端卡片兼容

1. 在 `danger-full-access` 会话中执行返回非零退出码的命令（如 `exit 2` 或 `ls /nonexistent-path`）。
2. 验证模型可见结果包含原有 stderr 与 `[exit code: N]`，且在 `[exit code: N]` 之前包含英文 Git Bash 排查提示句。
3. 执行成功命令（如 `echo ok`），验证输出不包含 Git Bash 排查提示句。

### 4. `slim-tool-schema` 协同

1. 同时启用 `bash-instead-of-pwsh` 与 `slim-tool-schema`。
2. 验证 `bash` 顶层描述仍完整保留 Git Bash 说明；`pwsh`、`edit`、`write` 仅移除 `sandbox_permissions` 与 `justification`，顶层描述保持原样。

### 5. 依赖与包体积

1. 检查 `package.json` 与 `pnpm-workspace.yaml`：均不再包含 `dsh-bash-native`。
2. 运行 `npm pack --dry-run`：产物清单仅含发布所需文件。
