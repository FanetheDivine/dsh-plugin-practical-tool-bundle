# Data Model: 放宽宿主 peerDependencies 范围并记录版本漂移风险

本次变更不引入运行时数据实体，只定义 `package.json` 依赖声明与测试校验的不变量。

## 宿主依赖声明

| 实体 | 字段 | 约束 |
| --- | --- | --- |
| 构建对齐版本 | `devDependencies["@deepseek-ai/dsh-*"]` | 全部 `@deepseek-ai/dsh-*` 等于同一个确切版本 `0.3.0-rc.2` |
| 宿主兼容范围 | `peerDependencies["@deepseek-ai/dsh-*"]` | 全部 `@deepseek-ai/dsh-*` 等于 `>=0.3.0-rc.2`，下界等于构建对齐版本，每个包名都存在于构建对齐依赖 |
| Cordis 范围 | `peerDependencies["@deepseek-ai/cordis"]` | 保持 `~4.2.0` |
| 宿主引擎 | `engines.dsh` | 不声明；仅保留 `engines.node` |
| 最低发布年龄排除 | `minimumReleaseAgeExclude` | 每条 `@deepseek-ai/dsh-*` 为 `<包名>@<构建对齐版本>`，不含范围写法 |

## 校验规则

1. `devDependencies` 中 `@deepseek-ai/dsh-*` 非空且版本集合只有一个确切版本。
2. `peerDependencies` 中每个 `@deepseek-ai/dsh-*` 包都存在于 `devDependencies` 且版本等于构建对齐版本，范围为 `>=[构建对齐版本]`。
3. `minimumReleaseAgeExclude` 包含所有 `devDependencies` 中 `@deepseek-ai/dsh-*` 的 `<包名>@<构建对齐版本>`。
4. `minimumReleaseAgeExclude` 中 `@deepseek-ai/*` 条目必须存在于依赖或锁文件，`@deepseek-ai/dsh-*` 条目版本等于构建对齐版本。

## 状态

本次不涉及持久化状态或状态转换。
