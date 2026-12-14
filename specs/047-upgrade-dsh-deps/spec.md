# Feature Specification: 升级 DSH 依赖到 `0.3.0-rc.2`

**Feature Branch**: `chore/047-upgrade-dsh-deps`

**Created**: 2026-12-14

**Status**: Approved

**Input**: User description: "将dsh依赖升级到最新的0.3.0-rc2。"

## Open Decisions

*(全部决策已澄清)*

## Clarifications

### Session 2026-12-14

- [D-001] Q: 当 `0.3.0-rc.2` 存在接口、依赖范围、预设或前端模块变更时，是否同步修改插件源码、配置、测试与文档以恢复构建和检查？ -> A: 同步适配源码、配置、测试与文档，恢复构建与检查通过。
- [D-002] Q: 实机测试与后续 PR 合并如何安排？ -> A: 本地验证通过后执行实机测试并交付报告，用户验收后再合并 PR。

## Review Record

- 2026-12-14 | Decision: Approved | Scope: current full document | Open items: none | Risks: `0.3.0-rc.2` 为 RC 版本，可能含接口或依赖范围变更；合并等待用户验收

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 在 DSH `0.3.0-rc.2` 上完整使用插件 (Priority: P1)

作为 DSH 用户，我希望升级到 `0.3.0-rc.2` 后能安装本插件并完整使用全部功能，包括一键清理会话、推理报错重试、Claude 技能加载、重启按钮、手机大按钮、官方功能开关、压缩参数配置、精简工具 Schema 与简洁模式预设。

**Why this priority**: 用户升级宿主版本后继续使用插件是本次升级的核心目标。

**Independent Test**: 在安装了 `0.3.0-rc.2` 的 DSH 宿主上安装并启用插件，检查全部功能行、后端路由与前端交互正常。

**Acceptance Scenarios**:

1. **Given** DSH 宿主运行 `0.3.0-rc.2`，**When** 用户安装并启用本插件，**Then** 全部功能行加载成功，后端路由与前端侧栏控件可用，控制台无报错。
2. **Given** 插件安装在 `0.3.0-rc.2` 宿主上，**When** 查看依赖树，**Then** 插件与宿主共享同一版本的 `@deepseek-ai/*` 依赖，安装无 peer dependency 冲突。

---

### User Story 2 - 升级后的预设与既有功能保持可用 (Priority: P2)

作为 DSH 用户，我希望升级后的插件构建产物、简洁模式预设与已有功能行为保持可用，以免升级宿主影响日常使用。

**Why this priority**: 目标版本若包含接口或配置变更，预设与功能行为可能受影响。

**Independent Test**: 运行 `pnpm format && pnpm check && pnpm build`，全部退出码为 0。

**Acceptance Scenarios**:

1. **Given** 插件依赖已升级到 `0.3.0-rc.2`，**When** 运行类型检查、代码规范检查、单元测试与产物测试，**Then** 全部通过。
2. **Given** 用户在 `0.3.0-rc.2` 上使用简洁模式预设与各功能行，**When** 执行日常操作，**Then** 预设工具清单与既有功能行为正常。

---

### User Story 3 - 升级结果清晰可验证 (Priority: P3)

作为插件用户，我希望知道插件已针对 `0.3.0-rc.2` 完成实机验证并了解版本变化，以便放心升级。

**Why this priority**: 单元测试基于模拟 `ctx`，真实宿主行为需要在实机环境确认。

**Independent Test**: 本地验证通过后在真实 DSH 宿主执行 `real-device-test` 并交付验证报告。

**Acceptance Scenarios**:

1. **Given** `dsh` 依赖版本已升级，**When** 本地验证完成，**Then** 在真实 DSH 宿主执行实机测试并交付报告，覆盖装载、路由、前端与宿主漂移。
2. **Given** 实机测试完成，**When** 任务交付时，**Then** 输出中明确说明变更前后的版本号，等待用户验收后再合并 PR。

### Edge Cases

- 当 `@deepseek-ai/dsh@0.3.0-rc.2` 调整 `@deepseek-ai/cordis`、`cordis-plugin-loader` 等依赖声明时，本包的 `peerDependencies` 与 `devDependencies` 必须同步对齐。
- 当 `0.3.0-rc.2` 移除本包依赖的包导出、变更服务签名或调整预设行结构时，需要识别受影响模块并完成适配，或将无法处理的问题记录为阻塞项。
- 当 pnpm 启用 `minimumReleaseAge` 策略时，`0.3.0-rc.2` 的直接与传递 `@deepseek-ai/*` 条目必须列入 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，并清理旧版本残留条目。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 本包 `package.json` 中全部 `@deepseek-ai/dsh-*` 依赖 MUST 锁定为 `0.3.0-rc.2`。
- **FR-002**: 本包 `package.json` 中非 `dsh-*` 的 `@deepseek-ai/*` 依赖 MUST 与 `@deepseek-ai/dsh@0.3.0-rc.2` 声明的版本范围保持一致。
- **FR-003**: `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` MUST 与 `package.json` 中全部 `@deepseek-ai/dsh-*` 及受约束的传递 `@deepseek-ai/*` 依赖保持 `0.3.0-rc.2` 对应条目，且不含旧版本残留。
- **FR-004**: `pnpm-lock.yaml` MUST 同步更新以反映升级后的依赖解析结果。
- **FR-005**: 代码、类型检查、代码规范、单元测试、构建与产物测试 MUST 全部通过 `pnpm format && pnpm check && pnpm build`。
- **FR-006**: 当 `0.3.0-rc.2` 存在接口、依赖范围、运行环境或预设变更时，MUST 同步适配插件源码、`package.json`、`cordis.patch.yml`、测试与文档。
- **FR-007**: 完成升级与本地验证后，MUST 执行实机测试并交付报告，在交付说明中列出变更版本号（`0.3.0-rc.1` → `0.3.0-rc.2`），等待用户验收后再合并 PR。
- **FR-008**: 变更过程中 MUST 遵守仓库宪章，所有跟踪文件仅引用公网 URL 或仓库内路径。

### Key Entities

- **宿主依赖清单（`package.json`）**: 声明 `peerDependencies` 与 `devDependencies` 中的 `@deepseek-ai/*` 依赖及其版本约束。
- **版本豁免列表（`pnpm-workspace.yaml`）**: 在 `minimumReleaseAgeExclude` 中维护与依赖对齐的条目。
- **锁文件（`pnpm-lock.yaml`）**: 记录实际解析和安装的精确依赖树。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `tests/dependency-versions.test.ts` 全部断言通过，确认 `@deepseek-ai/dsh-*` 版本唯一且与 `minimumReleaseAgeExclude` 匹配。
- **SC-002**: `pnpm install` 顺利完成且 `pnpm-lock.yaml` 无旧版本 `@deepseek-ai/dsh-*` 依赖。
- **SC-003**: `pnpm format && pnpm check && pnpm build` 退出码均为 0。
- **SC-004**: 交付说明明确标注升级前后的 DSH 版本号并提供实机测试报告。

## Assumptions

- 全部变更在独立 worktree `chore/047-upgrade-dsh-deps` 中进行。
- 包自身版本号由后续发布流程递增，不在本次依赖升级中修改。
- 除 `@deepseek-ai/*` 之外的第三方依赖保持现有版本，除非目标版本要求同步调整。
