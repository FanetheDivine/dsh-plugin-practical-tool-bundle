# Research: 按 README 调整功能行顺序

## Decision 1: 宿主功能行展示顺序来源

- **Decision**: 调整 `cordis.patch.yml` 中 `- insert:` 列表内功能行条目的声明顺序，将 `agent-tools` 移至 `official-features` 之后、`sidebar-file-tools` 之前。
- **Rationale**: Cordis 插件包补丁按 `- insert:` 数组顺序向 profile 注册子行，DSH 插件管理页据此顺序展示子行。调整条目在 `- insert:` 中的位置只改变顺序，不改变任何行的 `id`、`name` 或 `config` 配置。
- **Alternatives considered**: 通过宿主额外配置文件覆写顺序，会引入 profile 状态漂移并偏离包清单单一事实源。

## Decision 2: 受影响测试范围

- **Decision**: 仅更新 `tests/metadata.test.ts` 第 125–137 行的 `rows.map((row) => row['id'])` 期望数组；保留 `README.md` 与 `rows/*/locale/*.json` 原样不变。
- **Rationale**: 仓库仅 `tests/metadata.test.ts` 对 `cordis.patch.yml` 的功能行顺序做精确数组断言；其余测试按 `id` 或集合校验行名，不受排列顺序影响。
