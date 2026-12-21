# Feature Specification: 简洁模式系统提示词文件引用格式

**Feature Branch**: `feat/089-concise-file-ref-prompt`

**Created**: 2026-12-22

**Status**: Approved

**Input**: User description: "修改简洁模式系统提示词 要求以 使用以 (xx)[xx]的形式引用文件 以GitHubmarkdown的形式引用到行 文件路径是绝对路径"

## Clarifications

### Session 2026-12-22

- Q: 简洁模式提示词中的文件引用链接语法应采用标准 Markdown `[label](destination)` 还是字面 `(label)[destination]`？ → A: 采用标准 Markdown 链接 `[label](destination)`，与 GitHub Markdown 行号片段及 DSH 宿主文件链接解析器保持一致。
- Q: 链接目标中的绝对路径与显示标签（`label`）应采用哪种写法约束？ → A: 链接目标直接使用文件系统绝对路径并省略 `file://` 协议前缀；显示标签保持简短可读（如文件名、相对路径或符号名），不强制固定模板。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式模型按统一格式引用文件与代码行 (Priority: P1)

用户使用简洁模式（`lite`）进行代码阅读、排查或修改对话时，系统提示词明确要求模型在回复中引用文件与具体代码行时，采用标准 Markdown 链接 `[label](destination)`、文件系统绝对路径（无 `file://` 前缀）与 GitHub Markdown 行号片段（`#L<行号>` 或 `#L<起始行>-L<结束行>`），便于用户在 DSH 界面直接识别并点击跳转到对应代码行。

**Why this priority**: 这是本次需求的唯一核心目标，直接影响简洁模式回复中文件引用的可读性与宿主内点击跳转体验。

**Independent Test**: 装配简洁模式 `codex-behavior` 子行并检查 `codex:communication`（order `140`）段与五段注册结果，确认文件引用格式规则已纳入且仅作用于简洁模式。

**Acceptance Scenarios**:

1. **Given** 用户启用简洁模式预设（`preset-lite`），**When** `codex-behavior` 子行注册五段系统提示词，**Then** 五段仍按 `100`–`140` 升序注册，`codex:communication` 段包含标准 Markdown 链接、文件系统绝对路径（无 `file://` 前缀）与 GitHub Markdown 行号片段（`#L<n>` / `#L<n>-L<m>`）规则，全部段落不含模板插值或禁用品牌名，卸载时完整释放 5 段。 `[Unit: Function I/O]`
2. **Given** 简洁模式系统提示词在真实 DSH 宿主中生效，**When** 模型按系统提示词在回复中输出文件与行号引用，**Then** 回复中的引用呈现为 `[label](/abs/path#L<n>)` 或 `[label](/abs/path#L<n>-L<m>)` 形式，DSH 宿主将其渲染为可点击打开并在侧栏定位到目标行的文件链接。 `[Real-Device: DSH]`
3. **Given** 用户使用标准模式或其他非简洁模式预设，**When** 宿主装配系统提示词，**Then** `codex-behavior` 规则仅在简洁模式生效，其他预设的系统提示词保持原样。 `[Unit: Function I/O]`

---

### Edge Cases

- 仅引用整个文件而未定位到具体行时，目标仍使用文件系统绝对路径并省略 `#L...` 片段。
- 引用连续多行时，行号片段使用 GitHub Markdown 范围格式 `#L<start>-L<end>`，单行使用 `#L<line>`。
- 提示词新增规则后，五段静态英文提示词维持无 `{{...}}` 插值、无模型名或外部品牌名，总词数保持在 `(500, 700]` 预算区间内。
- 简洁模式的 15 个工具清单、`readLimit: 300` 及卸载释放行为保持不变。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `codex-behavior` 的 `## Communication`（`codex:communication`，order `140`）MUST 新增静态英文规则，要求模型引用文件与代码位置时使用标准 Markdown 链接 `[label](destination)`，显示标签保持简短可读。
- **FR-002**: 该规则 MUST 要求链接目标使用文件系统绝对路径并省略 `file://` 协议前缀。
- **FR-003**: 该规则 MUST 要求引用到具体代码行时，在绝对路径末尾追加 GitHub Markdown 行号片段：单行使用 `#L<n>`，行范围使用 `#L<n>-L<m>`。
- **FR-004**: `codex-behavior` 五段静态英文提示词 MUST 维持固定段名与段序（`100`–`140`），不含模板插值占位符、模型名或外部品牌名，且总词数维持在 `(500, 700]` 词预算内。
- **FR-005**: 简洁模式其余四段行为约束、15 个工具声明与 `readLimit: 300` 配置 MUST 保持不变；其他预设的系统提示词保持原样。
- **FR-006**: 相关技术文档（`docs/how-it-works.md`、`docs/development.md`）与 `CHANGELOG.md` MUST 同步更新；单元测试遵守宪章原则 II，只校验插件注册行为、静态约束、词数预算与卸载释放。

### Key Entities

- **`codex:communication`（order `140`）**: 简洁模式 `codex-behavior` 五段通用行为约束中的第五段，承载过程更新、回复格式、文件引用格式与纠错规范。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 简洁模式 `codex:communication`（order `140`）段包含一条清晰的英文文件引用规则，完整覆盖 `[label](destination)`、文件系统绝对路径（无 `file://`）与 GitHub Markdown `#L<n>` / `#L<n>-L<m>` 行号片段。
- **SC-002**: `codex-behavior` 五段注册名称、段序（`100`–`140`）、无插值与禁用品牌名校验、总词数预算（`501`–`700` 词）与卸载释放 5 段在单元测试中 100% 通过。
- **SC-003**: `pnpm format && pnpm run full-check` 全部通过且退出码为 `0`。

## Assumptions

- 规则并入现有的 `## Communication`（`codex:communication`，order `140`）段，沿用其余五段简洁的英文祈使句风格。
- 本次改动仅涉及静态提示词文本与技术文档，维持现有前端 UI、DOM、宿主装载流程与 HTTP 路由不变。
