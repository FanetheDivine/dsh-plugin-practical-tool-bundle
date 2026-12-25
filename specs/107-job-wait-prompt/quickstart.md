# Quickstart: 调整后台任务等待提示词

## 前置条件

- 位于功能 worktree（分支 `fix/107-job-wait-prompt`）。
- 已安装项目依赖（`pnpm install`）。

## 验证步骤

1. 运行后台任务等待单元测试：

   ```sh
   pnpm vitest run tests/job-background-wait.test.ts
   ```

   **预期结果**：全部用例通过，无逐字静态提示词原文断言。

2. 运行全量格式化与质量门禁：

   ```sh
   pnpm format && pnpm run full-check
   ```

   **预期结果**：类型检查、lint、源码单元测试、构建与产物打包测试全部通过，退出码为 0。

3. 人工核对提示词内容：
   - 打开 `src/job-background-wait/rule.ts`，核对 `JOB_WAIT_RULE` 包含 6 条规则，覆盖慢命令后台启动、固定延迟单次全时长后台 `sleep`、shell 可查条件单个后台命令等待至终态、非 shell 检查稀疏后台 `sleep` 回合、通知驱动（`do not poll it`）与收尾清理。
   - 核对与 `JOB_OUTPUT_DESCRIPTION` 无语义重复。
