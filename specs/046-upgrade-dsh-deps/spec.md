# Feature Specification: 升级 DSH 依赖到最新版本

**Feature Branch**: `chore/046-upgrade-dsh-deps`

**Created**: 2026-12-12

**Status**: Waived

**Input**: User description: "要求将 dsh 依赖升级到最新版本。"

## Open Decisions

*(全部决策已由用户指令澄清或授权)*

## Clarifications

### Session 2026-12-12

- [D-001] Q: 目标 `@deepseek-ai/dsh` 版本选择：`0.3.0-rc.1`（npm `next` 标签）还是保留 `0.2.2-rc.5`（npm `latest` 标签）？ -> A: 升级至 `0.3.0-rc.1`（按用户“升级到最新版本”及“自行推进”授权采用推荐版本）。
- [D-002] Q: 当新版本存在接口、预设或前端模块变更时，是否同步修改插件源码、`cordis.patch.yml`、测试与文档以保证构建和检查通过？ -> A: 是，同步适配源码、配置、测试与文档，确保 `pnpm format && pnpm check && pnpm build` 全部通过（按用户“先把升级与本地验证做完”及“自行推进”授权）。
- [D-003] Q: 实机测试与后续合并如何安排？ -> A: 要求执行实机测试且须串行等待用户通知；本阶段先完成依赖升级与本地验证（`pnpm format && pnpm check && pnpm build`），待用户通知后再执行实机测试并自行合并 PR 收尾。

## Review Record

- 2026-12-12 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户授权自主推进规格、计划与升级实现；0.3.0-rc.1 处于 rc 阶段且含 React 19 / Cordis 4.2 / Session 包拆分等跨版本变更，本地验证通过后仍需按用户通知串行完成实机测试

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 对齐最新 DSH 依赖版本与安装配置 (Priority: P1)

作为插件维护者，我希望将本仓库全部 `@deepseek-ai/*` 依赖及 pnpm 安装白名单同步升级到目标 `@deepseek-ai/dsh` 版本，以保持插件与新版宿主共享一致的依赖版本。

**Why this priority**: 依赖版本对齐是升级的核心目标，直接决定 `pnpm install` 能否成功及运行时是否出现双实例或版本错位。

**Independent Test**: 运行 `pnpm install` 与 `pnpm test:code`，确认依赖安装无报错且 `tests/dependency-versions.test.ts` 全部通过。

**Acceptance Scenarios**:

1. **Given** 仓库当前依赖锁定在 `0.2.2-rc.5`，**When** 升级 `package.json`、`pnpm-workspace.yaml` 与 `pnpm-lock.yaml` 至目标 `@deepseek-ai/dsh` 对应版本，**Then** 全部 `@deepseek-ai/dsh-*` 依赖锁定为同一确切版本，其他 `@deepseek-ai/*` 依赖与目标版 `@deepseek-ai/dsh` 声明一致，且 `minimumReleaseAgeExclude` 与依赖列表一一对应。
2. **Given** 依赖版本已更新，**When** 执行 `pnpm install`（或在工作区安装依赖），**Then** 依赖解析与安装成功完成，不触发 pnpm minimum release age 拦截或 peer dependency 冲突。

---

### User Story 2 - 保障代码、预设与构建产物兼容目标版本 (Priority: P2)

作为插件维护者，我希望插件源码、构建配置、测试和预设配置在目标 DSH 依赖下能够通过类型检查、代码规范检查、单元测试与产物打包验证。

**Why this priority**: 目标版本若包含 Cordis 或 DSH API 变更，仅修改版本号会导致类型检查、运行测试或宿主装载失败。

**Independent Test**: 运行 `pnpm format && pnpm check && pnpm build`，全部检查与测试退出码为 0。

**Acceptance Scenarios**:

1. **Given** 已安装目标版本的 `@deepseek-ai/*` 依赖，**When** 运行 `pnpm typecheck` 与 `pnpm lint`，**Then** 无类型错误与 lint 错误。
2. **Given** 已安装目标版本的 `@deepseek-ai/*` 依赖，**When** 运行 `pnpm test:code` 与 `pnpm build`（含 `test:dist`），**Then** 全部代码测试与产物测试通过。

---

### User Story 3 - 升级后的文档与实机验证提醒 (Priority: P3)

作为插件用户与维护者，我希望获得清晰的版本变更说明和实机测试提醒，以便在真实 DSH 宿主上验证插件行为。

**Why this priority**: 单元测试基于模拟 `ctx`，遵循宪章原则 II 在 `dsh` 版本变更后必须提醒用户执行实机测试并说明变更的版本号。

**Independent Test**: 检查交付结果及文档，确认包含变更前后的版本号及实机测试提醒；若执行了隔离实机测试，提供对应验证报告。

**Acceptance Scenarios**:

1. **Given** `dsh` 依赖版本发生变更，**When** 任务完成交付时，**Then** 输出中明确说明变更前后的版本号并提醒用户执行实机测试。

### Edge Cases

- 当目标 `@deepseek-ai/dsh` 版本的 `dependencies` 升级了 `@deepseek-ai/cordis` 或 `@deepseek-ai/cordis-plugin-loader` 主次版本时，本包的 `peerDependencies` 与 `devDependencies` 必须同步对齐。
- 当目标 `@deepseek-ai/dsh` 移除了本包依赖的包导出、变更了服务签名或调整了 `standard` 预设行结构时，需要识别受影响模块并在兼容范围内完成适配，或将无法在当前任务内处理的问题记录为阻塞项。
- 当 pnpm 启用 `minimumReleaseAge` 策略且新版本发布时间较短时，新增或变更版本的 `@deepseek-ai/dsh-*` 条目必须在 `pnpm-workspace.yaml` 中及时更新，并清理旧版本残留条目。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 本包 `package.json` 中全部 `@deepseek-ai/dsh-*` 依赖（含 `dependencies`、`peerDependencies`、`devDependencies`）MUST 锁定为 `0.3.0-rc.1`。
- **FR-002**: 本包 `package.json` 中非 `dsh-*` 的 `@deepseek-ai/*` 依赖（如 `@deepseek-ai/cordis`、`@deepseek-ai/cordis-plugin-loader`）MUST 与 `@deepseek-ai/dsh@0.3.0-rc.1` 在 `dependencies` 中声明的版本范围保持一致。
- **FR-003**: `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 列表 MUST 与 `package.json` 中全部 `@deepseek-ai/dsh-*` 依赖保持 `<包名>@0.3.0-rc.1` 一一对应，且不含旧版本残留条目。
- **FR-004**: `pnpm-lock.yaml` MUST 同步更新以反映升级后的依赖解析结果。
- **FR-005**: 代码、构建产物、类型检查、代码规范、单元测试与产物测试 MUST 全部通过 `pnpm format && pnpm check && pnpm build`。
- **FR-006**: 当 `@deepseek-ai/dsh@0.3.0-rc.1` 存在接口、依赖范围、运行环境或预设变更时，MUST 同步适配插件源码、`package.json`、`cordis.patch.yml`、测试与文档。
- **FR-007**: 完成升级与本地验证后，MUST 暂停在实机测试前并通知用户等待实机测试指令，明确列出变更版本号（`0.2.2-rc.5` → `0.3.0-rc.1`）。
- **FR-008**: 变更过程中 MUST 遵守仓库宪章，所有跟踪文件仅引用公网 URL 或仓库内路径。

### Key Entities

- **宿主依赖清单（`package.json`）**: 声明 `peerDependencies` 与 `devDependencies` 中的 `@deepseek-ai/*` 依赖及其版本约束。
- **版本豁免列表（`pnpm-workspace.yaml`）**: 在 `minimumReleaseAgeExclude` 中维护与 `package.json` 对齐的 `@deepseek-ai/dsh-*@<version>` 列表。
- **锁文件（`pnpm-lock.yaml`）**: 记录实际解析和安装的精确依赖树。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `tests/dependency-versions.test.ts` 全部断言通过，确认 `@deepseek-ai/dsh-*` 版本唯一且与 `minimumReleaseAgeExclude` 完全匹配。
- **SC-002**: `pnpm install` 顺利完成且 `pnpm-lock.yaml` 无未对齐的旧版本 `@deepseek-ai/dsh-*` 依赖。
- **SC-003**: `pnpm format && pnpm check && pnpm build` 退出码均为 0。
- **SC-004**: 交付说明明确标注升级前后的 DSH 版本号并包含实机测试提醒。

## Assumptions

- 本仓库维护分支需通过工作区脚本在独立 worktree（`chore/046-upgrade-dsh-deps`）中进行全部变更。
- `package.json` 的包自身版本号（`version`）由后续发布流程统一递增，不在本次依赖升级中提前修改；`CHANGELOG.md` 按宪章在非 `main` 分支的 push 或 merge 时按需维护。
- 除 `@deepseek-ai/*` 之外的第三方依赖保持现有版本，不作无关升级。
