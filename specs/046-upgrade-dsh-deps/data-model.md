# Data Model: 升级 DSH 依赖

## 1. 宿主依赖版本清单（`package.json`）

| 字段 | 包名 | 升级前版本 | 升级后版本 | 说明 |
| --- | --- | --- | --- | --- |
| `peerDependencies` | `@deepseek-ai/cordis` | `~4.1.0` | `~4.2.0` | 对齐 `dsh@0.3.0-rc.1` |
| `peerDependencies` | `@deepseek-ai/dsh-home-paths` | `0.2.2-rc.5` | `0.3.0-rc.1` | 宿主同实例共享 |
| `peerDependencies` | `@deepseek-ai/dsh-llm` | `0.2.2-rc.5` | `0.3.0-rc.1` | 宿主同实例共享 |
| `peerDependencies` | `@deepseek-ai/dsh-session` | `0.2.2-rc.5` | `0.3.0-rc.1` | 会话类型与接口 |
| `peerDependencies` | `@deepseek-ai/dsh-session-store` | *(新增)* | `0.3.0-rc.1` | 承载 `appendPluginRecord` |
| `peerDependencies` | `@deepseek-ai/dsh-skill` | `0.2.2-rc.5` | `0.3.0-rc.1` | 技能服务类型与实例 |
| `devDependencies` | `@deepseek-ai/cordis` | `~4.1.0` | `~4.2.0` | 对齐 `dsh@0.3.0-rc.1` |
| `devDependencies` | `@deepseek-ai/cordis-plugin-loader` | `~1.1.0` | `~1.2.0` | 对齐 `dsh@0.3.0-rc.1` |
| `devDependencies` | 全部 `@deepseek-ai/dsh-*` | `0.2.2-rc.5` | `0.3.0-rc.1` | 含新增 `@deepseek-ai/dsh-session-store` |
| `devDependencies` | `react` / `react-dom` | `^18.3.1` | `^19.3.1` | 对齐 `dsh-client-ui-react` |
| `devDependencies` | `@types/react` / `@types/react-dom` | `~18.3.x` | `~19.3.0` | React 19 类型检查 |

## 2. 安装白名单（`pnpm-workspace.yaml`）

- `minimumReleaseAgeExclude` 列表：包含 `package.json` 中全部 `@deepseek-ai/dsh-*` 包的 `<包名>@0.3.0-rc.1` 精确条目，不含任何 `0.2.2-rc.5` 旧条目。
- 校验约束：由 `tests/dependency-versions.test.ts` 自动断言唯一确切版本号与双向一一对应。

## 3. 兼容适配边界

| 模块 | 变更点 | 目标状态 |
| --- | --- | --- |
| `src/reasoning-reset/host.ts` | `appendPluginRecord` 导入源 | 从 `@deepseek-ai/dsh-session-store` 导出 |
| `src/slim-tool-schema/index.ts` | `CUSTOM_EXECUTOR_PATTERN` | 匹配 `tool-executor-*` 与 `tool-registry-*`（排除 `native`） |
| `tests/support/primitives.ts` | 源码路径映射 | 指向 `@deepseek-ai/dsh-client-ui-primitives/src/client/...` |
| `vitest.config.ts` | 测试别名正则 | 覆盖 `@deepseek-ai/dsh-client-ui-primitives` 与 `/client` |
| `src/client/*.ts(x)` / `tests/` | React 19 & DSH 0.3 类型检查 | 以 `pnpm typecheck` 实测为准按需适配 |
