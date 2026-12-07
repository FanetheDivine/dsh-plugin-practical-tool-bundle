# Feature Specification: 优化插件图标与用户可见文本

**Feature Branch**: `refactor/043-polish-icons-copy`

**Created**: 2026-12-07

**Status**: Waived

**Input**: User description: "在实用工具组合包插件（dsh-plugin-practical-tool-bundle）里优化各行的 icon 与用户可见文本。1. icon：各功能行的 icon，其中有些是模型绘制出来的，比较粗糙，需要优化。2. 文本：各行 title 描述、README 等文本一起优化。文本要求：用户可见的文本拒绝一切破折号、括号式的解释；凡是用户可见的文本都要足够简洁；不要向用户解释太多功能，一句话简单说明就可以了。自行完成实现，改完在浏览器上实测，并自行提交 PR。"

## Open Decisions

（用户已授权自主完成实现、浏览器实测与提交 PR，需求决策无阻塞项。）

## Clarifications

### Session 2026-12-07

- [D-001] Q: 图标的视觉风格如何统一并与宿主 Plugins 页协调？ -> A: 对齐 DSH 官方插件图标语言，统一使用 `36×36` viewBox、品牌蓝与青绿渐变配色及清晰几何图形，保留 `role="img"` 与英文 `<title>`；覆盖根包 `icon.svg`、9 个已有功能行图标，并为 `lite-preset` 补齐图标与元数据，避免在 Plugins 页出现默认占位图标。
- [D-002] Q: 侧栏按钮图标是否同步优化？ -> A: `SweepButton` 的 `BroomIcon` 替换为清晰易识别的扫帚轮廓，保持 `currentColor` 描边与 `16×16` 尺寸。
- [D-003] Q: 用户可见文本的覆盖范围与精简规则？ -> A: 覆盖 `README.md`、`package.json` 的 `description`、`cordis.patch.yml` 的 `preset-lite.config.description`、`locale/{zh,en}.json`、`rows/*/locale/{zh,en}.json` 与 `src/client/locales.ts`。全部用户可见文本禁用一切破折号与括号式解释，每条说明保持一句话且简洁直接。
- [D-004] Q: Spec Kit 审查与 PR 提交如何处理？ -> A: 用户明确要求自行完成实现、在浏览器上实测并自行提交 PR；按宪章 Governance 优先级以用户明确要求为准，规格与计划均标注 `Waived` 并记录于 Review Record。

## Review Record

- 2026-12-07 | Decision: Waived | Scope: current full document | Open items: none | Risks: 图标审美与极简文案风格由代理自主定稿，可在 PR 审查中微调

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 统一且精致的插件与功能行图标 (Priority: P1)

用户在 DSH 的 Plugins 页浏览本插件卡片及其展开的全部功能行时，能看到风格统一、造型清晰、浅色与深色主题下都具辨识度的 SVG 图标，不再出现粗糙或难以辨认的图形。

**Why this priority**: 粗糙的手绘 SVG 直接影响插件列表的第一印象与可辨识度。

**Independent Test**: 在真实 DSH 浏览器界面的 Plugins 页（含浅色和深色主题）查看插件卡片与所有功能行，同时在单元测试中校验全部 SVG 合法性、尺寸上限与 `exports` 声明。

**Acceptance Scenarios**:

1. **Given** 插件已安装到 DSH，**When** 用户在 Plugins 页打开本插件详情，**Then** 根包与全部 10 个功能行（含 `lite-preset`）均显示自定义 SVG 图标，无破损图或默认占位图。
2. **Given** 浏览器切换浅色与深色主题，**When** 查看插件图标与侧栏按钮图标，**Then** 所有图标轮廓清晰、对比度良好、视觉风格一致。

---

### User Story 2 - 简洁克制的用户可见文本 (Priority: P1)

用户在 Plugins 页、插件详情页（`README.md`）、新会话预设选择器以及清理会话、重启、官方功能开关界面中阅读文案时，每项仅用一句话直接说明核心作用，不含任何破折号、括号补充或冗余机制解释。

**Why this priority**: 过长或充满括号与技术细节的文案会增加阅读负担，不符合用户明确要求。

**Independent Test**: 检查 `README.md`、`package.json`、`cordis.patch.yml`、`locale/*.json`、`rows/*/locale/*.json` 与 `src/client/locales.ts`，并通过自动化测试断言全部用户可见文本不含破折号与中英文括号。

**Acceptance Scenarios**:

1. **Given** 用户在中文或英文界面浏览 Plugins 页与详情页，**When** 阅读包与每行的标题与描述，**Then** 每条描述只有简短一句话，不包含 `—`、`–`、`--`、`(`、`)`、`（`、`）`。
2. **Given** 用户打开清理会话面板、重启确认弹窗或官方功能开关配置页，**When** 阅读界面文案，**Then** 所有提示精炼直白，无破折号或括号解释。

---

### Edge Cases

- `lite-preset` 行在 `cordis.patch.yml` 的 `insert` 列表中存在，以前缺少 `rows/lite-preset/` 元数据与图标；补齐后需同步更新 `package.json` 的 `exports` 与测试清单，且不影响预设注册逻辑。
- `tests/client-official-features.test.ts` 对 `officialFeatures.limit.plan` 和 `officialFeatures.limit.present` 存在特定关键词断言（如 `exit_plan_mode`、`present`）；精简文案时需保留准确事实并同步更新测试断言。
- 图标通过 `<img>` 的 base64 data URL 渲染，内部 SVG 不得依赖外部字体或页面 CSS 变量，渐变 id 在单个 SVG 内自包含即可正常工作。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 重绘根包 `icon.svg` 与 `rows/` 下全部 9 个已有功能行的 `icon.svg`，并新增 `rows/lite-preset/icon.svg`，全部采用统一的 `36×36` viewBox、与 DSH 官方插件视觉协调的渐变图标语言，包含 `role="img"` 与英文 `<title>`，单文件不超过 256 KiB。
- **FR-002**: 优化 `src/client/sweeper.tsx` 中侧栏 `BroomIcon` 的 SVG 造型，保持 `16×16` 尺寸与 `currentColor` 描边。
- **FR-003**: 为 `lite-preset` 补齐 `rows/lite-preset/locale/{zh,en}.json` 与 `rows/lite-preset/icon.svg`，并在 `package.json` 的 `exports` 中导出 `./lite-preset/locale/*.json` 与 `./lite-preset/icon`。
- **FR-004**: 精简全部用户可见文本，覆盖 `README.md`、`package.json` 的 `description`、`cordis.patch.yml` 的 `preset-lite.config.description`、`locale/{zh,en}.json`、`rows/*/locale/{zh,en}.json`、`src/client/locales.ts`。
- **FR-005**: 全部用户可见文本 MUST 禁止出现破折号（`—`、`–`、`--`）与中英文圆括号（`(`、`)`、`（`、`）`），且每条功能描述用一句话简洁说明核心作用。
- **FR-006**: 同步更新 `docs/i18n.md`、`tests/metadata.test.ts`、`tests/package-pack.test.ts`、`tests/client-official-features.test.ts` 与 `CHANGELOG.md`，并新增测试断言全部用户可见文本不含破折号与括号。
- **FR-007**: 通过 `pnpm format && pnpm run full-check` 及真实 DSH 宿主浏览器实测，截图验证图标与文案渲染正常且控制台无错误。

### Key Entities

- **Package & Row Artwork**: 根包 `icon.svg` 与 10 个 `rows/<subpath>/icon.svg`，通过 `package.json` 导出供宿主以 base64 data URL 渲染。
- **User-Facing Copy**: `README.md`、`package.json` 描述、`cordis.patch.yml` 预设描述、`locale/*.json`、`rows/*/locale/*.json`、`src/client/locales.ts`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 根包与 10 个功能行均具备自定义 `36×36` SVG 图标，浏览器实测全部正常加载且无占位图。
- **SC-002**: 自动化测试覆盖的全部用户可见文本中，破折号与括号出现次数为 0。
- **SC-003**: `pnpm run full-check` 退出码为 0，真实宿主浏览器实测脚本与人工页面截图核对全部通过。

## Assumptions

- DSH 宿主通过 `<img>` 标签加载插件图标，且内置官方插件普遍采用 `36×36` viewBox 与蓝/青渐变风格。
- 中英文元数据继续保持 `zh` 与 `en` 两份基线语言，键集严格一致，英文保持 sentence case。
