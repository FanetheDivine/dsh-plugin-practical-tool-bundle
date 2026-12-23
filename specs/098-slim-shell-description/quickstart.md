# Quickstart: 升级 DSH 至 0.3.0-rc.5 并裁剪 bash/pwsh 的 description 参数

## 前置条件

- Node.js `^24.22.3 || >=26.13.1`
- `pnpm@11.7.0`
- 本机已安装 Chrome（仅隔离实机浏览器测试需要）

## 1. 依赖安装与 Peer 校验

```sh
pnpm install
pnpm peers check
```

预期结果：退出码为 0，无未满足的 peer 依赖。

## 2. 源码检查与构建产物回归

```sh
pnpm format && pnpm run full-check
```

预期结果：

- `tsc --noEmit`、`biome check` 全通。
- `tests/dependency-versions.test.ts` 验证全部 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.5`、`peerDependencies` 为 `>=0.3.0-rc.5` 且 `minimumReleaseAgeExclude` 对齐无残留。
- `tests/slim-tool-schema.test.ts` 与 `tests/change-workdir.test.ts` 验证 `bash`/`pwsh` 的 `description` 参数、顶层引导句、无效入参剥离以及与 `changeWorkdir`/`bashInsteadOfPwsh` 任意开关组合与恢复全部通过。
- `pnpm run build` 与 `pnpm run test:dist` 全通，退出码为 0。

## 3. 隔离实机测试（`@deepseek-ai/dsh@0.3.0-rc.5`）

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-$(date +%Y%m%d-%H%M%S)")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
rm -rf "$RDT_RUN_ROOT"
```

预期结果：

- `run-test.mjs` 与 `browser-test.mjs` 退出码均为 0。
- 隔离宿主自动解析并安装 `@deepseek-ai/dsh@0.3.0-rc.5`。
- E2 验证完全权限下的 `bash` 与受限模式下的 `pwsh` 均不含 `workdir` 与 `description` 参数及其顶层引导句。
- E3 验证「精简工具 Schema」开关热切换与 profile 持久化正常，全流程控制台报错 0 条。
