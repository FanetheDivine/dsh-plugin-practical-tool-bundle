# Feature Specification: 简洁模式预设（含 Codex 行为段，撤销标准模式改写）

**Feature Branch**: `feat/035-lite-preset`

**Created**: 2026-11-29

**Status**: Approved

**Input**: 用户纠正：需要的是简洁模式（lite）预设，不是修改官方标准模式。口径：「16 工具方案不变；lite 的系统提示词采用标准模式那套提示词为底，追加 Codex 的 S3/S4/S6 三段英文，且不含 `{{model}}` 模型名句」。另要求撤销 v2.0.1 对标准模式的运行期改写。

## Open Decisions

无。

## Clarifications

### Session 2026-11-29

- [D-001] Q: 标准模式如何处理？ -> A: 撤销 v2.0.1 的 `standard-codex` 行与 `codex-behavior` 挂载，官方 `preset-standard` 恢复为文件状态，不再被本包改写。
- [D-002] Q: lite 的工具面？ -> A: 与此前确认一致：预设贡献 16 个工具名，含 `subagent` 与 `send_message`。
- [D-003] Q: lite 的提示词基础？ -> A: 使用保留模块的官方提示词段（persona、工具指引、宿主公共段），与本包此前 lite 的模块清单一致。
- [D-004] Q: 三段注入方式？ -> A: lite 预设里挂 `codex-behavior` 子行，段序 100、110、120。
- [D-005] Q: 模型名身份句？ -> A: lite 的 persona `prefix` 为空串，只保留宿主身份句；三段内不含模型名。
- [D-006] Q: `send_message` 来源？ -> A: 新增 `lite-send-message` 子行，自行注册工具与身份上下文，不加载官方 `tool-subagent-control`。
- [D-007] Q: 预设标识？ -> A: `id` 为 `lite`，名称「简洁模式」，`order` 为 2。
- [D-008] Q: 验证口径？ -> A: lite 新会话 16 个预设工具、三段各一次、无模型名；standard 新会话系统提示词与无本包时的官方基线逐字一致。
- [D-009] Q: 版本？ -> A: 发布 patch 版本，说明 2.0.1 的标准模式改写已撤销。

## Review Record

- 2026-11-29 | Decision: Approved | Scope: current full document | Open items: none | Risks: lite 预设依赖 `codex-behavior` 与 `lite-send-message` 两个子行；standard 基线需要独立 profile 对照
- 2026-11-29 | 依据: 用户本轮纠正与返工要求

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 选择简洁模式 (Priority: P1)

用户新建会话选择「简洁模式」，得到 16 个工具与三段 Codex 行为提示词。

**Independent Test**: 新建 lite 会话发送一条消息，读取请求的工具名与系统提示词。

**Acceptance Scenarios**:

1. **Given** 已安装本包，**When** 新建 lite 会话，**Then** 预设贡献 `ask_user_question`、`edit`、`glob`、`grep`、`job_kill`、`job_list`、`job_output`、`pwsh`、`read`、`read_image`、`send_message`、`skill`、`subagent`、`web_fetch`、`web_search`、`write`。
2. **Given** 同上，**When** 读系统提示词，**Then** 含 S3、S4、S6，各一次，顺序正确，位于 persona 之后、工具规则之前。
3. **Given** 同上，**When** 读 persona，**Then** 无 `You are a coding agent powered by` 与 `{{model}}` 插值。

---

### User Story 2 - 标准模式回到官方 (Priority: P1)

标准模式不再被本包改写。

**Independent Test**: 在只装官方 bundle 的对照 profile 与装本包的 profile 各建一个 standard 会话，对比系统提示词。

**Acceptance Scenarios**:

1. **Given** 两个 profile，**When** 各建 standard 会话，**Then** 两边的系统提示词逐字一致。
2. **Given** 本包 profile，**When** 检查 standard 预设配置，**Then** persona 前缀保留 `{{model}}` 句，无 `codex-behavior` 子行。

---

### User Story 3 - 子代理互通 (Priority: P2)

lite 会话里的子代理可以用 `send_message` 与父代理互通。

**Independent Test**: 用脚本化 mock 触发父委派与子代理回话，读取请求序列。

**Acceptance Scenarios**:

1. **Given** lite 会话，**When** 父代理调用 `subagent`，**Then** 子代理可以调用 `send_message({agent:"<父名称>"})` 并送达。
2. **Given** 子代理收到父消息，**When** 检索身份上下文，**Then** 其父名称与实际一致。

### Edge Cases

- 组合里没有安装本包或没有 lite 预设时，standard 不受影响。
- lite 的 `web_search` 在没有检索提供方时不进入会话工具目录。
- 子代理在深度上限处不可再委派，由 `tool-subagent` 的深度上下文提示。
- 停用 `preset-lite` 行后，简洁模式从预设列表消失。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 本包 MUST 删除 `standard-codex` 行、模块、构建入口、导出、测试与文档引用，官方 standard 不被改写。
- **FR-002**: 本包 MUST 新增 `preset-lite` 声明行，`config.id` 为 `lite`，名称为「简洁模式」，`order` 为 2。
- **FR-003**: lite 的 `plugins` MUST 与保留模块清单一致，并追加 `codex-behavior` 子行；persona `prefix` MUST 为空串。
- **FR-004**: lite 预设贡献的工具名 MUST 恰为 16 个（FR-101 列表）。
- **FR-005**: 本包 MUST 新增 `lite-send-message` 子行，注册 `send_message` 工具与身份上下文；工具的参数、输出与执行语义 MUST 与官方 `send_message` 一致。
- **FR-006**: 三段提示词 MUST 与确认的英文原文逐字一致，段序 100、110、120，且不含模型名与 `{{...}}`。
- **FR-007**: 构建入口、包导出、产物清单、打包清单与声明测试 MUST 同步。
- **FR-008**: README MUST 说明简洁模式；how-it-works MUST 说明 lite 预设与两个子行；development、known-risks、locale、CHANGELOG MUST 同步。
- **FR-009**: 单元测试 MUST 覆盖 lite 声明、三段注册、send_message 映射、身份文本与 standard 声明不被改写。
- **FR-010**: 真机验证 MUST 覆盖 lite 工具 16、三段在位、无模型名，以及 standard 系统提示词与官方基线逐字一致。

### Key Entities

- **`preset-lite`**：简洁模式预设声明。
- **`codex-behavior`**：注册三段的预设子行。
- **`lite-send-message`**：注册 `send_message` 与身份上下文的预设子行。
- **官方 `preset-standard`**：保持文件状态，不再被本包改写。

## Success Criteria *(mandatory)*

- **SC-001**: lite 预设贡献工具名恰为 16 个。
- **SC-002**: lite 系统提示词含 S3、S4、S6 各一次，顺序正确，且无模型名身份句。
- **SC-003**: standard 系统提示词与无本包 profile 的官方基线逐字一致。
- **SC-004**: `pnpm check`、`pnpm build` 通过，新产物进包。

## Assumptions

- 宿主 0.2.2-rc.5。
- lite 保留模块清单沿用此前确认方案；标准模式不再有本包贡献。
- 预设改动只影响新建会话。