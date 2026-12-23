# Feature Specification: 简洁模式系统提示词 Windows 文件链接路径规范

**Feature Branch**: `fix/095-windows-link-path`

**Created**: 2026-12-23

**Status**: Approved

**Input**: User description: "在window下 /D:/xx 是错误的路径 需要在系统提示词说明"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Windows 下模型按正确盘符路径格式引用文件与代码行 (Priority: P1)

用户在 Windows 平台使用简洁模式（`lite`）进行代码阅读或排查对话时，系统提示词明确要求模型在引用本机文件时直接以盘符开头书写绝对路径，避免在盘符前添加前导 `/`（如 `/D:/...`），确保 DSH 宿主能正确打开并定位到目标文件与代码行。

**Why this priority**: 这是本次修复的全部核心目标，直接解决 Windows 下模型输出 `/D:/...` 导致文件链接无法打开的问题。

**Independent Test**: 装配简洁模式 `codex-behavior` 子行，验证 `codex:communication`（order `140`）段与五段注册契约、预算边界和卸载释放，并在 Windows 环境中确认系统提示词明确禁止 Windows 盘符前的前导 `/`。

**Acceptance Scenarios**:

1. **Given** 用户启用简洁模式预设（`preset-lite`），**When** `codex-behavior` 子行注册五段系统提示词，**Then** 五段仍按 `100`–`140` 升序注册，`codex:communication` 段同时覆盖 POSIX 与 Windows 盘符绝对路径格式并禁止 Windows 盘符前的前导 `/`，全部段落不含模板插值与禁用品牌名，总词数保持在 `(500, 700]` 区间，卸载时释放全部 5 段。 `[Unit: Function I/O]`
2. **Given** 简洁模式系统提示词在 Windows 平台的真实 DSH 宿主中生效，**When** 模型在回复中引用本机文件与代码行，**Then** 链接目标直接以盘符开头（例如 `[label](C:/path#L10)`），不含前导 `/`，DSH 宿主将其解析并打开到对应代码行。 `[Real-Device: DSH]`
3. **Given** 用户在 POSIX 平台使用简洁模式或使用非简洁模式预设，**When** 宿主装配系统提示词，**Then** POSIX 文件引用继续沿用 `/abs/path#L10` 与 `/abs/path#L10-L20` 格式，非简洁模式预设的系统提示词保持原样。 `[Unit: Function I/O]`

---

### Edge Cases

- 仅引用整个 Windows 文件而未指定行号时，链接目标仍直接以盘符开头并省略 `#L...` 片段。
- Windows 文件引用连续多行时，行号片段继续使用 GitHub Markdown 范围格式 `#L<start>-L<end>`。
- 提示词使用通用占位路径（如 `C:/path`、`/C:/path`、`/abs/path`），满足宪章原则 V，避免出现本机真实绝对路径。
- 补充 Windows 盘符路径约束后，五段静态英文提示词总词数保持在 `(500, 700]` 预算区间内。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `codex-behavior` 的 `codex:communication`（order `140`）段 MUST 在文件引用规则中明确说明：Windows 绝对路径必须直接以盘符开头（如 `C:/path#L10`），禁止在盘符前添加前导 `/`（如 `/C:/path`）。
- **FR-002**: 该文件引用规则 MUST 保持标准 Markdown 链接 `[label](destination)`、省略 `file://` 前缀、POSIX 绝对路径示例（`/abs/path#L10`）以及 GitHub 行号片段（`#L<n>` 与 `#L<n>-L<m>`）。
- **FR-003**: `codex-behavior` 五段静态英文提示词 MUST 维持固定段名与段序（`100`–`140`），不含模板插值占位符、模型名或禁用品牌名，总词数维持在 `(500, 700]` 区间内。
- **FR-004**: 简洁模式其余四段提示词、15 个工具清单与 `readLimit: 300` 配置 MUST 保持不变；非简洁模式预设的系统提示词保持原样。
- **FR-005**: 技术文档 `docs/how-it-works.md` 与 `CHANGELOG.md` MUST 同步更新；单元测试遵守宪章原则 II，仅校验插件注册契约、静态约束、词数预算与卸载释放。

### Key Entities

- **`codex:communication`（order `140`）**: 简洁模式 `codex-behavior` 五段通用行为约束中的第五段，承载回复格式与跨平台文件引用路径规则。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `codex:communication`（order `140`）段以简洁英文同时覆盖 POSIX 与 Windows 绝对路径写法，给出正确盘符路径示例并明确禁止 Windows 盘符前的前导 `/`。
- **SC-002**: `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 全部通过，五段总词数处于 `501`–`700` 词区间。
- **SC-003**: `pnpm format && pnpm run full-check` 全部通过且退出码为 `0`。

## Assumptions

- 规则并入现有的静态英文段 `codex:communication`（order `140`），保持全平台共用同一份五段静态提示词结构。
- Windows 示例采用正斜杠盘符占位路径 `C:/path#L10` 与错误示例 `/C:/path`，既符合 DSH 宿主 `parseFileLink` 解析规则，又避免 Markdown 反斜杠转义歧义且符合宪章原则 V。
- 本次变更仅涉及静态提示词文本与技术文档，维持现有前端 UI、DOM、宿主装载流程与 HTTP 路由不变。
