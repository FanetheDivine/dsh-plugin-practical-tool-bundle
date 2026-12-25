# Research: 精简功能行描述文案

## Repository Findings

- **插件与行元数据位置**（[docs/i18n.md](../../docs/i18n.md)）：
  - 根行元数据位于 `locale/zh.json` 与 `locale/en.json`，当前 `meta.description` 分别为「让 DSH 变得更好用」与 `Makes DSH easier to use`，已极简。
  - 9 个功能行元数据位于 `rows/<row>/locale/zh.json` 与 `rows/<row>/locale/en.json`，均在 `package.json` 的 `exports`（`./<row>/locale/*.json`）与 `files`（`rows`）中声明，随包发布并由宿主在 Plugins 页读取（停用状态照常读取）。
- **现有各行 `meta.description` 现状**：
  - `rows/sidebar-file-tools/locale/{zh,en}.json`：中文 237 字、英文 653 字符，罗列全部子功能细节，且含中文括号补充说明，违反 [docs/i18n.md](../../docs/i18n.md#行元数据) 的「禁止括号补充解释、保持一句话」规则。
  - `rows/perf-optimization/locale/{zh,en}.json`：中文 47 字、英文 172 字符，包含「展开和收起」「切换时的连接」「减少界面布局重排与重连」等原理与冗余修饰。
  - `rows/agent-optimization/locale/{zh,en}.json`：中文 49 字、英文 119 字符，含「统一配置」「pwsh 替换为 UTF-8 环境下的」「change_workdir 工具」等展开细节。
  - `rows/official-features/locale/{zh,en}.json`：中文 30 字，含「在配置页」「逐项关闭或恢复」等冗余表述；英文 71 字符。
  - `rows/claude-skills/locale/{zh,en}.json`、`rows/sweeper/locale/{zh,en}.json`、`rows/reasoning-reset/locale/{zh,en}.json`、`rows/restart/locale/{zh,en}.json`、`rows/lite-preset/locale/{zh,en}.json`：存在少量可进一步收紧的修饰词（如「一键」「自动」「在侧栏底部」等）。
- **文案与测试约束**：
  - [docs/i18n.md](../../docs/i18n.md)：中英文 `meta` 键集 MUST 一致；英文使用 sentence case；用户可见文案禁止出现破折号与中英文括号补充解释，每条说明保持一句话；不含零宽空格 U+200B 与 BOM U+FEFF。
  - [AGENTS.md](../../AGENTS.md#写作规范)：简洁优先，一句话只讲一件事，直接写结论，用读者熟悉的词。
  - [.specify/constitution.md](../../.specify/constitution.md) 原则 II：禁止编写静态文案或标点风格字面值断言的单元测试；元数据打包边界由 `tests/package-pack.test.ts`（`pnpm test:dist`）覆盖；Plugins 页渲染效果需通过隔离实机验证（`[Real-Device: DSH]`）。
- **相关非元数据文本**：
  - `cordis.patch.yml` 中 `preset-lite.config.description` 为对话预设切换器文案（「精简工具与提示词的轻量对话预设。」）；`src/client/locales.ts` 中 `officialFeatures.summary` 与 `agentOptimization.summary` 为配置详情页头部摘要。本次核心聚焦各功能行的 `meta.description`，`preset-lite.config.description` 可视需要保持与 `lite-preset` 行描述一致。
