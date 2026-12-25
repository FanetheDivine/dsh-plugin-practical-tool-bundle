# Feature Specification: 精简各功能行描述文案

**Feature Branch**: `refactor/109-simplify-row-desc`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "精简各行的 desc 描述文案。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 在 Plugins 页一眼看懂每个功能行 (Priority: P1)

用户在 DSH 的 Plugins 页浏览「DSH实用工具组合包」下的 9 个功能行时，每一行在中文与英文界面下都展示精炼、完整的一句话 `meta.description`，不再出现冗长罗列或括号补充解释，帮助用户快速识别核心能力并决定是否启用。

**Why this priority**: 插件管理页是用户开启或关闭各功能行的首要入口，当前部分行（如侧栏能力增强、性能优化、Agent优化等）描述过长或包含括号解释，影响列表可读性。

**Independent Test**: 检查 `rows/*/locale/{zh,en}.json` 全部 9 组元数据文件结构与合规性，并在隔离真实 DSH 宿主 Plugins 页分别切换中文与英文查看各功能行描述展示。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归测试与元数据校验，**Then** `[Unit: Function I/O]` 全部 9 个功能行的 `rows/<row>/locale/{zh,en}.json` 均包含成对的 `meta.title` 与 `meta.description`，不含 BOM 或零宽空格，且随包正常导出。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页并分别在中文与英文下查看全部 9 个功能行，**Then** `[Real-Device: DSH]` 每行均准确显示精简后的单句描述，停用状态下照常显示，页面控制台报错数为 0。

---

### Edge Cases

- 英文 `meta.description` 首词与专有名词（如 `DSH`、`Claude`、`Schema`、`Git Bash`）保持正确大小写，其余采用 sentence case。
- 全部 `meta.description` 均不含破折号、中英文括号补充解释、零宽空格（U+200B）与 BOM（U+FEFF）。
- 功能行处于停用状态时，宿主仍从 `rows/<row>/locale/*.json` 读取描述，精简后的文案在启用与停用状态下保持一致显示。
- 不改动各功能行的 `meta.title`、`package.json` 导出路径、`cordis.patch.yml` 行 id 与现有功能行为。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 仓库 MUST 精简 `rows/*/locale/zh.json` 与 `rows/*/locale/en.json` 中 9 个功能行的 `meta.description`，在保留核心能力识别度的前提下删去细节枚举、实现机制与修饰赘词，中英文提案对照如下：

| 功能行 | 中文 `meta.description` | 英文 `meta.description` |
| --- | --- | --- |
| `agent-optimization` | 配置精简工具 Schema、后台任务规范、Git Bash 替换与目录切换。 | Configures slim tool schemas, background job rules, Git Bash replacement, and directory switching. |
| `claude-skills` | 加载项目 .claude/skills 目录中的技能。 | Loads skills from the project .claude/skills directory. |
| `lite-preset` | 精简工具与提示词的对话预设。 | Chat preset with streamlined tools and prompts. |
| `official-features` | 调整上下文压缩阈值与官方宿主功能开关。 | Configures context compaction ratios and host feature switches. |
| `perf-optimization` | 关闭侧边栏过渡动画并保持终端标签页连接。 | Disables sidebar toggle animations and keeps terminal tabs connected. |
| `reasoning-reset` | 历史推理块报错时自动移除并重试。 | Drops rejected reasoning blocks and retries automatically. |
| `restart` | 在侧栏底部添加重启按钮。 | Adds a restart button to the sidebar footer. |
| `sidebar-file-tools` | 默认显示隐藏项，支持文件管理、文本编辑、引用对话与终端快捷键。 | Shows hidden entries, edits text files, quotes selections, and enhances terminal shortcuts. |
| `sweeper` | 批量归档未置顶会话并删除已归档会话。 | Archives unpinned sessions and deletes archived ones. |

- **FR-002**: 每份 `rows/<row>/locale/zh.json` 与 `rows/<row>/locale/en.json` 的 `meta` 键集 MUST 保持一致，仅包含现有 `title` 与 `description` 字段，保留原有的 `meta.title` 不变。
- **FR-003**: 全部精简后的 `meta.description` MUST 保持单句表达，不含破折号及中英文括号补充解释，不含零宽空格（U+200B）与 BOM（U+FEFF），且英文采用 sentence case。
- **FR-004**: `rows/*/locale/*.json` MUST 继续通过 `package.json` 的 `exports` 与 `files` 声明打入发布 tarball，不得编写断言静态文案字面值的单元测试。
- **FR-005**: `cordis.patch.yml` 中 `preset-lite.config.description`（对话预设描述）与 `lite-preset` 行描述保持同步精简为「精简工具与提示词的对话预设。」。

### Key Entities

- **功能行元数据 (`rows/<row>/locale/{zh,en}.json`)**：DSH 插件管理页展示各子路径行标题与描述的静态国际化资源。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 9 个功能行在中英文下均拥有单句精简的 `meta.description`，最长的 `sidebar-file-tools` 行描述从中文 237 字 / 英文 653 字符缩减至 30 字 / 91 字符以内，且全量行描述无括号与破折号。
- **SC-002**: `pnpm format && pnpm run full-check`（含 `tests/package-pack.test.ts`）以退出码 `0` 通过。
- **SC-003**: 隔离实机 DSH 的 Plugins 页在中英文语言下均正常渲染 9 个功能行的精简描述，控制台报错数为 `0`。

## Assumptions

- 根行元数据 `locale/{zh,en}.json`（「让 DSH 变得更好用」 / `Makes DSH easier to use`）与 `package.json` 的 `description` 已足够简短，本次保持不变。
- `src/client/locales.ts` 中的弹窗提示与配置面板正文文案不在本次「各行的 desc 描述文案」调整范围内。
- 各功能行的中英文 `meta.title` 保持不变。
