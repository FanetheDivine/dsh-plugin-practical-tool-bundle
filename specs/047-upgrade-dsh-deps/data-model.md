# Data Model: 升级 DSH 依赖到 `0.3.0-rc.2`

本变更不涉及运行时数据结构调整，仅维护依赖声明与安装元数据。

## 宿主依赖清单（`package.json`）

- `peerDependencies` 与 `devDependencies` 中的 `@deepseek-ai/dsh-*` 条目统一为 `0.3.0-rc.2`。
- 非 `dsh-*` 的 `@deepseek-ai/*` 依赖与目标版 `@deepseek-ai/dsh` 声明范围一致。
- 包自身 `version` 保持不变。

## 版本豁免列表（`pnpm-workspace.yaml`）

- `minimumReleaseAgeExclude` 包含全部直接与锁文件中解析的 `@deepseek-ai/*` 条目。
- `@deepseek-ai/dsh-*` 条目版本全部为 `0.3.0-rc.2`，无 `0.3.0-rc.1` 残留。

## 锁文件（`pnpm-lock.yaml`）

- `packages` 中 `@deepseek-ai/dsh-*` 仅保留 `0.3.0-rc.2`。
- 传递 peer 依赖解析结果与 `pnpm-workspace.yaml` 豁免列表对应。

## 校验规则

- 全部 `dsh-*` 版本唯一且为确切版本号。
- `tests/dependency-versions.test.ts` 全部通过。
- `pnpm peers check` 无未满足 peer 依赖。
