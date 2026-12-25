# Quickstart: 同步模板 v0.0.5 工作流与实机脚本更新

## 前置条件

- 位于特征 worktree 根目录（`chore/106-sync-template-005`）。
- 已安装项目依赖（`pnpm install`）。

## 验证步骤

1. 校验 Git 可执行位：

   ```sh
   git ls-files -s -- '*.sh'
   ```

   预期全部条目均为 `100755`。

2. 在仓库根目录直接执行实机测试脚本 `--help`（无 `bash` 前缀）：

   ```sh
   .dsh/skills/real-device-test/scripts/setup-env.sh --help
   .dsh/skills/real-device-test/scripts/gui-up.sh --help
   .dsh/skills/real-device-test/scripts/gui-down.sh --help
   ```

   预期三条命令均输出中文用法说明并退出 `0`。

3. 验证 `gui-down.sh --clean` 安全校验与隔离清理：
   - 在临时目录构造模拟 `RDT_RUN_ROOT` 与 `DSH_HOME`，不创建 `gui.pid`，运行 `.dsh/skills/real-device-test/scripts/gui-down.sh --clean test-profile`，预期安全删除 `RDT_RUN_ROOT` 并退出 `0`。
   - 将 `RDT_RUN_ROOT` 设为仓库目录、`$HOME/.dsh` 或不包含 `DSH_HOME` 的路径，运行 `gui-down.sh --clean test-profile`，预期拒绝删除并退出 `1`。

4. 在临时目录使用模拟 `WORKTREE_GH` 与临时 Git 仓库验证工作流与轮询脚本：
   - `create-worktree.sh`：目标 `worktrees/<NNN>-<slug>` 已存在时提前失败，不在远端留下占号分支。
   - `finish-worktree.sh`：拒绝未注册或主工作区路径；`--merged` 先删除本地 worktree 与分支再删远端分支。
   - `wait-pr-merge.sh`：忽略初始 `CHANGES_REQUESTED` 与 `[bot]` 评论，人工新评论触发 `FEEDBACK` 并退出 `0`。
   - `wait-pr-checks.sh` 与 `wait-ci-run.sh`：状态变化输出单行摘要并按终态正确退出。

5. 核对本插件定制完整保留：
   - `setup-env.sh` 含 `src/sample.ts`、`export RDT_PRIMARY_REPO="$PRIMARY_REPO"` 且无根行 `config` 补丁。
   - `gui-up.sh` 注入 `DSH_PRACTICAL_TOOLS_PROBE`。
   - `browser-test.mjs` 保留全量用例且第 19 行不含 `bash gui-up.sh`。
   - `CHANGELOG.md` 的 `## Unreleased` 包含本次同步说明。

6. 运行全量质量门禁：

   ```sh
   pnpm format && pnpm run full-check
   ```

   预期全部检查通过，退出码为 `0`。
