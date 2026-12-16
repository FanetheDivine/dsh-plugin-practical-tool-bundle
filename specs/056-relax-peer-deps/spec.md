# Feature Specification: 放宽宿主 peerDependencies 范围并记录版本漂移风险

**Feature Branch**: `fix/056-relax-peer-deps`

**Created**: 2026-12-16

**Status**: Approved

**Input**: User description: "调整文档和测试 让其放宽对于peerdeps的要求 确保对于更新的dsh之前的插件不报错 对于更新后api的不匹配 写入已知风险"

## Open Decisions

全部需求已确认，无未决项。

## Clarifications

### Session 2026-12-16

- [D-001] Q: 放宽后的 `peerDependencies` 采用什么范围？ -> A: `>=0.3.0-rc.2` 无上限范围。
- [D-002] Q: `devDependencies` 是否继续锁定 `0.3.0-rc.2` 精确版本？ -> A: 保持 `0.3.0-rc.2` 精确锁定。
- [D-003] Q: 宪章原则 I 要求 `@deepseek-ai/dsh-*` 依赖 MUST 锁定确切版本，如何处理本次放宽 `peerDependencies` 造成的冲突？ -> A: 本次同步修订宪章原则 I，区分开发依赖精确锁定与宿主兼容范围。
- [D-004] Q: 依赖版本测试如何校验 `peerDependencies` 范围？ -> A: 每个 `@deepseek-ai/dsh-*` 必须使用 `>=` 下界，下界等于 `devDependencies` 锁定版本，同时保留开发依赖精确版本校验与 `minimumReleaseAgeExclude` 校验。

## Review Record

- 2026-12-16 | Decision: Approved | Scope: current full document | Open items: none | Risks: 无上限 `>=` 范围会放行后续 DSH 版本，API 不兼容仍需实机验证；宪章原则 I 将同步修订。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 升级 DSH 后插件仍可被宿主接受 (Priority: P1)

用户把 DSH 从 `0.3.0-rc.2` 升级到 `0.3.0-rc.3` 等更新的 `0.3.0` 系列版本后，已发布的插件不再因为 `peerDependencies` 精确锁定旧版而被插件管理器判定不兼容，可以直接加载并报告运行状态。

**Why this priority**: 插件管理器拒绝加载会让插件完全不可用，这是本次修复要解决的核心问题。

**Independent Test**: 在宿主 `0.3.0-rc.3` 上用真实 profile 安装构建后的插件，确认插件管理器接受并加载插件，而不是给出卸载重装的兼容性错误。

**Acceptance Scenarios**:

1. **Given** 宿主版本为 `0.3.0-rc.3`，**When** 安装声明了放宽后 peerDependencies 的插件并启动宿主，**Then** 插件通过兼容性检查并完成装载。
2. **Given** 宿主版本低于 `0.3.0-rc.2`，**When** 安装插件，**Then** 宿主仍能识别插件声明的最低兼容版本并给出不兼容提示。

---

### User Story 2 - 依赖版本测试区分构建锁定与宿主兼容范围 (Priority: P1)

维护者运行依赖版本测试时，测试继续校验开发依赖锁定为同一个确切版本，同时允许 `peerDependencies` 使用兼容范围，并继续校验 `minimumReleaseAgeExclude` 与锁文件的一致性。

**Why this priority**: 现有测试把所有 `@deepseek-ai/dsh-*` 依赖字段统一要求为确切版本，阻止放宽 peerDependencies。

**Independent Test**: 修改依赖版本测试后运行 `pnpm check`，验证确切版本的开发依赖通过、peerDependencies 范围通过、错配版本或遗漏排除项仍失败。

**Acceptance Scenarios**:

1. **Given** `devDependencies` 中全部 `@deepseek-ai/dsh-*` 锁定同一确切版本，`peerDependencies` 中全部 `@deepseek-ai/dsh-*` 使用 `>=0.3.0-rc.2`，**When** 运行依赖版本测试，**Then** 测试通过。
2. **Given** 某个 `devDependencies` 中的 `@deepseek-ai/dsh-*` 版本与其他不同或写成范围，**When** 运行依赖版本测试，**Then** 测试失败并指出不一致。
3. **Given** 某个 `peerDependencies` 中的 `@deepseek-ai/dsh-*` 下界低于 `0.3.0-rc.2` 或写法不符合约定范围，**When** 运行依赖版本测试，**Then** 测试失败。

---

### User Story 3 - 已知风险文档说明新版 DSH 的 API 不匹配风险 (Priority: P2)

维护者或用户在升级 DSH 后查阅 `docs/known-risks.md`，能看到放宽 peerDependencies 只解决版本声明检查，宿主 API 变化仍可能导致插件运行时失败，并知道升级后应执行实机验证。

**Why this priority**: 放宽版本声明会让更多宿主版本接受插件，需要明确残余风险与验证方式。

**Independent Test**: 审阅 `docs/known-risks.md`，确认包含放宽范围后的兼容边界、可能出现的 API 不匹配表现和升级后的验证建议。

**Acceptance Scenarios**:

1. **Given** 用户把 DSH 升级到 `0.3.0-rc.3` 或更高版本，**When** 阅读已知风险文档，**Then** 文档说明 peerDependencies 范围通过不代表所有宿主接口兼容，升级后需要实机验证。
2. **Given** 宿主接口行为发生变化，**When** 插件运行受影响功能，**Then** 文档列出可能的失败表现与排查方向，例如插件装载失败、路由报错或功能行为异常。

---

### Edge Cases

- 宿主版本高于声明的下界但主版本发生不兼容变更时，`>=` 范围仍会放行，风险由已知风险文档说明。
- 未来升级 `devDependencies` 到新宿主版本时，需要同步调整 `peerDependencies` 下界与 `minimumReleaseAgeExclude`。
- 某个 `@deepseek-ai/dsh-*` 包只在 `peerDependencies` 出现而缺少对应锁定开发依赖时，测试应能指出不一致。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `package.json` 的 `peerDependencies` 中全部 `@deepseek-ai/dsh-*` MUST 从精确锁定 `0.3.0-rc.2` 改为以 `0.3.0-rc.2` 为下界的兼容范围。
- **FR-002**: 插件 MUST 在宿主 `0.3.0-rc.3` 上通过插件兼容性检查并完成装载。
- **FR-003**: 依赖版本测试 MUST 分别校验 `devDependencies` 的确切版本一致性和 `peerDependencies` 的兼容范围一致性。
- **FR-004**: 依赖版本测试 MUST 保留对 `minimumReleaseAgeExclude` 与锁文件中 `@deepseek-ai/*` 条目一致性的校验。
- **FR-005**: `docs/known-risks.md` MUST 记录放宽 peerDependencies 后，新版 DSH API 不匹配导致插件装载或功能异常的风险、可能表现与实机验证要求。
- **FR-006**: 文档 MUST 写明当前构建验证所对齐的宿主版本。
- **FR-007**: `.specify/memory/constitution.md` 原则 I MUST 同步修订，区分 `devDependencies` 的精确锁定要求与 `peerDependencies` 的下界兼容范围要求。

### Key Entities

- **宿主兼容范围**: `peerDependencies` 中 `@deepseek-ai/dsh-*` 声明的版本范围，决定宿主插件管理器是否接受插件。
- **构建对齐版本**: `devDependencies` 中锁定的 `@deepseek-ai/dsh-*` 确切版本，用于本地开发与测试。
- **已知风险条目**: `docs/known-risks.md` 中描述宿主版本漂移与 API 不匹配风险的内容。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在 `0.3.0-rc.3` 宿主上安装插件时兼容性错误为零，插件根行与功能行全部装载。
- **SC-002**: 依赖版本测试覆盖开发依赖精确锁定、peerDependencies 范围校验与 `minimumReleaseAgeExclude` 校验，`pnpm check` 退出码为 0。
- **SC-003**: `docs/known-risks.md` 包含 peerDependencies 放宽范围、API 不匹配风险与升级后实机验证说明。
- **SC-004**: `pnpm format && pnpm check && pnpm build` 全部通过。
- **SC-005**: 宪章原则 I 表述与 `package.json` 实际版本约束一致，宪章版本号按修订规则递增。

## Assumptions

- 放宽 peerDependencies 不改变插件实际使用的宿主接口，运行时兼容性仍以实机测试结果为准。
- 当前开发与构建继续对齐 `0.3.0-rc.2`，本次不升级 `devDependencies` 和锁文件中的宿主依赖。
- 兼容性检查使用标准的语义化版本范围判断。
