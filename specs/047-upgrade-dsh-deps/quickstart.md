# Quickstart: 升级 DSH 依赖到 `0.3.0-rc.2`

## 前置条件

- Node.js `^24.22.3 || >=26.13.1`。
- pnpm 11.7.0。
- 位于 `worktrees/047-upgrade-dsh-deps`。

## 验证命令

```bash
pnpm install
pnpm peers check
pnpm vitest run --project code tests/dependency-versions.test.ts
pnpm format && pnpm check && pnpm build
```

## 预期结果

- `pnpm install` 退出码为 0，锁文件解析到 `0.3.0-rc.2`。
- `pnpm peers check` 无未满足 peer 依赖。
- `tests/dependency-versions.test.ts` 全部通过。
- `pnpm format && pnpm check && pnpm build` 退出码均为 0。

## 实机验证

- 本地验证通过后加载并执行 `real-device-test` 技能，在安装了 `@deepseek-ai/dsh@0.3.0-rc.2` 的隔离宿主验证装载、路由、前端与宿主漂移。
- 交付实机测试报告，等待用户验收。
