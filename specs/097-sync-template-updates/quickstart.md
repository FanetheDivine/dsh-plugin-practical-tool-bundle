# Quickstart: 验证同步模板发布轮询与静默构建配置

## 1. 验证发版技能脚本位置与权限

```sh
test ! -e .specify/scripts/wait-ci-run.sh
test -x .dsh/skills/release/scripts/wait-ci-run.sh
test -x .dsh/skills/release/scripts/wait-npm-version.sh
```

预期：全部退出码为 0。

## 2. 验证 `wait-npm-version.sh` 与 `wait-ci-run.sh`（隔离模拟 CLI）

在临时目录构造模拟 `npm`（前 1 次返回旧版本，第 2 次返回 `package.json` 当前版本）与模拟 `gh`：

- 运行 `.dsh/skills/release/scripts/wait-npm-version.sh --interval 1 --timeout 10`，验证启动行、变化行、匹配行与退出码 0，同时验证默认包名自动解析为 `dsh-plugin-practical-tool-bundle`。
- 运行错误重试与超时边界，验证退出码 1 与 stderr 诊断。
- 运行 `.dsh/skills/release/scripts/wait-ci-run.sh --interval 1 12345`，验证迁移后逻辑与退出码 0。

## 3. 验证 `pnpm build` 静默 `tsdown` 输出

```sh
pnpm build
```

预期：`tsdown` 阶段不输出 info 级横幅与产物大小表，`tsc -p tsconfig.build.json` 与 `pnpm run test:dist --reporter=minimal --silent=passed-only` 正常执行，退出码为 0。

## 4. 全量交付门禁

```sh
pnpm format && pnpm run full-check
```

预期：类型检查、lint、源码测试、构建与产物测试全部通过，退出码为 0。
