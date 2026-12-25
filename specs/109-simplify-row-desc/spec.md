# Feature Specification: 精简各功能行描述文案

**Feature Branch**: `refactor/109-simplify-row-desc`

**Created**: 2026-12-26

**Status**: Confirmed

**Input**: User description: "精简各行的 desc 描述文案。"（用户于提交 `52342ed` 直接调整了 `rows/*/locale/zh.json` 的中文标题与描述，并指示后续自行对齐实现并合并 PR）

## Clarifications

### Session 2026-12-26

- Q: 各功能行的中文标题与 `meta.description` 采用何种文案? → A: 以用户提交 `52342ed` 的 `rows/*/locale/zh.json` 为准，保留 `lite-preset`、`reasoning-reset`、`restart` 原有文案，更新其余 6 行的中文标题与描述，并据此对齐英文 `rows/*/locale/en.json`、`README.md` 章节标题及实机测试脚本选择器。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 在 Plugins 页中英文下查看精简一致的功能行标题与描述 (Priority: P1)

用户在 DSH 的 Plugins 页浏览「DSH 实用工具组合包」下的 9 个功能行时，中文与英文界面均展示精简后的单句描述及对应标题，帮助用户一眼了解每行的核心用途。

**Why this priority**: 插件管理页是用户启用或停用各功能行的入口，精简后的单句描述消除冗长细节枚举，英文元数据与实机脚本需与用户已确认的中文文案保持一致。

**Independent Test**: 运行全量构建与打包回归测试确认全部 `rows/*/locale/{zh,en}.json` 有效且进包，并在隔离真实 DSH 宿主 Plugins 页核对各功能行的标题、描述展示与配置面板交互。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归测试，**Then** `[Unit: Function I/O]` 全部 9 个功能行的 `rows/<row>/locale/{zh,en}.json` 均包含一致的 `meta.title` 与 `meta.description` 键集、合法 JSON、无 BOM 或零宽空格，且随 `rows` 正常打入发布包。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页查看功能行列表并执行全量浏览器用例（含「配置 Agent 优化」面板开关），**Then** `[Real-Device: DSH]` 全部功能行正常显示对齐后的标题与精简描述，停用状态下照常显示，页面控制台报错数为 0。

---

### Edge Cases

- 用户提交的中文文案原文保留不变。
- 英文 `meta.title` 与 `meta.description` 遵循 sentence case（专有名词 `DSH`、`Agent`、`Claude Skill`、`tab` 等保持自然写法），保持单句表达，不含破折号、括号补充解释、零宽空格（U+200B）与 BOM（U+FEFF）。
- `rows/agent-optimization/locale/zh.json` 的 `meta.title` 变更为 `Agent 优化` 后，`.dsh/skills/real-device-test/scripts/browser-test.mjs` 中的配置按钮定位同步更新，避免实机回归失败。
- 不改动 `locale/{zh,en}.json` 根行元数据、`package.json` 导出路径、`cordis.patch.yml` 行声明与现有运行时功能逻辑。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `rows/*/locale/zh.json` MUST 保持用户提交 `52342ed` 的内容，并据此同步更新 `rows/*/locale/en.json` 中 6 个变更行的元数据，完整对照如下：

| 功能行 | 中文 `meta.title` / `meta.description`（用户已提交） | 英文 `meta.title` / `meta.description`（对齐目标） |
| --- | --- | --- |
| `agent-optimization` | `Agent 优化` / `优化所有 Agent 的 tool, prompt等。` | `Agent optimization` / `Optimizes tools and prompts for all agents.` |
| `claude-skills` | `Claude Skill` / `自动读取项目 .claude/skills 目录中的技能。` | `Claude Skill` / `Loads skills from the project's .claude/skills directory automatically.` |
| `lite-preset` | `简洁模式` / `精简工具与提示词的轻量对话预设。` | `Concise mode` / `Lightweight chat preset with streamlined tools and prompts.` |
| `official-features` | `官方插件配置` / `可视化地调整官方插件。` | `Official plugin settings` / `Visually configure official plugins.` |
| `perf-optimization` | `性能优化` / `优化 DSH 的速度和内存。` | `Performance optimization` / `Optimizes DSH speed and memory usage.` |
| `reasoning-reset` | `推理报错自动重试` / `历史推理块导致模型报错时自动去除并重试。` | `Retry on reasoning errors` / `Drops rejected past reasoning and retries the request automatically.` |
| `restart` | `重启按钮` / `在侧栏底部添加一键重启按钮。` | `Restart button` / `Adds a one-click restart button at the bottom of the sidebar.` |
| `sidebar-file-tools` | `侧栏能力增强` / `优化文件和 shell tab的使用体验。` | `Sidebar tools` / `Improves the file and shell tab experience.` |
| `sweeper` | `清理会话` / `在侧栏底部批量清理会话。` | `Sweep sessions` / `Batch-sweeps sessions from the bottom of the sidebar.` |

- **FR-002**: 每份 `rows/<row>/locale/zh.json` 与 `rows/<row>/locale/en.json` 的 `meta` 键集 MUST 保持一致（`title`、`description`），均为合法 UTF-8 JSON，不含零宽空格（U+200B）与 BOM（U+FEFF），英文描述保持单句、无破折号与括号补充解释。
- **FR-003**: `README.md` 中的功能章节标题 MUST 与更新后的中文行标题保持同步（`## Agent 优化`、`## Claude Skill`、`## 清理会话`）。
- **FR-004**: `.dsh/skills/real-device-test/scripts/browser-test.mjs` 及对应 skill 文档中引用「配置 Agent优化」的定位与说明 MUST 同步更新为 `配置 Agent 优化`。
- **FR-005**: `rows/*/locale/*.json` MUST 继续经 `package.json` 的 `exports` 与 `files` 声明进入发布 tarball，不得编写断言静态文案字面值的单元测试。

### Key Entities

- **功能行元数据 (`rows/<row>/locale/{zh,en}.json`)**：DSH 插件管理页展示各子路径行标题与描述的静态国际化资源。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 9 个功能行的中英文 `meta.title` 与 `meta.description` 对照一致，无冗余实现枚举、无括号或破折号补充解释。
- **SC-002**: `pnpm format && pnpm run full-check`（含 `tests/package-pack.test.ts`）以退出码 `0` 通过。
- **SC-003**: 隔离实机 DSH 全量测试（`run-test.mjs` 与 `browser-test.mjs`）全项通过，Plugins 页在中英文下正常显示各行标题与精简描述，控制台报错数为 `0`。

## Assumptions

- 根行元数据 `locale/{zh,en}.json` 与 `package.json` 的 `description` 保持现状不变。
- `src/client/locales.ts` 中的配置面板摘要与组件提示文案保持现状不变。
- 代码注释与历史归档 changelog 中出现过的旧行名（如 `Agent优化`）属于技术说明或历史记录，不在本次用户可见行元数据变更范围内。
