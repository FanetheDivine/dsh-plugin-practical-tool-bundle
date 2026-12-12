# Quickstart: 验证 DSH 依赖升级

## 前置条件

- 工作目录位于独立 worktree：`worktrees/046-upgrade-dsh-deps`（分支 `chore/046-upgrade-dsh-deps`）。
- 本地已安装 Node.js 24+ 与 pnpm 11。

## 阶段一：依赖安装与代码检查（本阶段执行）

1. 更新 `package.json` 与 `pnpm-workspace.yaml` 后安装依赖：

```sh
pnpm install
```

- 预期：退出码 0，无 `minimumReleaseAge` 拒绝，无 `peerDependencies` 冲突。

2. 运行格式、静态检查与全量验证：

```sh
pnpm format && pnpm check && pnpm build
```

- 预期：
  - `pnpm typecheck` 无类型错误；
  - `pnpm lint --diagnostic-level=error` 无报错；
  - `pnpm test:code` 全部通过（含 `tests/dependency-versions.test.ts`）；
  - `pnpm build` 生成 `dist/` 并通过 `pnpm test:dist`（`client-bundle` 与 `package-pack`）。

## 阶段二：实机测试与收尾（等待用户通知后串行执行）

1. 等待用户通知可执行实机测试。
2. 参照 `.dsh/skills/real-device-test/SKILL.md`，在隔离 profile 中使用 `RDT_DSH_VERSION=0.3.0-rc.1` 启动宿主并运行端到端验证。
3. 实机验证通过后，按分支规则更新 `CHANGELOG.md` 并执行 `speckit-worktree-finish` 完成 PR 推送与合并。
