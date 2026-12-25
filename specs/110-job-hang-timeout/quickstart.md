# Quickstart: 规避后台任务卡住导致会话无限等待

## 前置条件

- 位于功能 worktree（分支 `fix/110-job-hang-timeout`）。
- 已安装项目依赖（`pnpm install`）。

## 验证步骤

1. 运行后台任务等待单元测试：

   ```sh
   pnpm vitest run tests/job-background-wait.test.ts
   ```

   **预期结果**：全部用例通过，包含提示词替换、可见性判定、`job_output` 影子裁剪与停用回退，且无提示词原文静态断言。

2. 运行全量格式化与质量门禁：

   ```sh
   pnpm format && pnpm run full-check
   ```

   **预期结果**：类型检查、lint、源码单元测试、构建与产物打包测试全部通过，退出码为 0。

3. 人工核对提示词内容：
   - 打开 `src/job-background-wait/rule.ts`，核对 `JOB_WAIT_RULE` 包含 6 条规则：`For a fixed delay` 位于第一条，第二条合并慢命令与 shell 可查条件等待，第三条说明后台命令可能一直不结束并引导设置停止条件或运行后台 `sleep` 唤起检查，后三条保持通知等待、并行独立步骤与收尾清理规范。
   - 核对与 `JOB_OUTPUT_DESCRIPTION` 无语义重复。
