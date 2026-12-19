# Changelog

## [Unreleased]

### Changed

- 简洁模式：在 `codex-behavior` 的 `## Execution and decisions` 提示词中增加探索与并行任务充分利用 `subagent`、使用 `send_message` 向 `subagent` 发消息或唤醒空闲/已报错 `subagent` 继续工作的规则。
- 重构全仓测试体系：移除 README、shell 脚本、文案/CSS 字面匹配、假 DOM、`renderToStaticMarkup`、假 HTTP 路由胶水与宿主机环境探测测试；聚焦插件前后端纯函数的输入输出与边界处理，并由构建配置单一事实源派生全量产物新鲜度校验。
- 重构 `.dsh/skills/real-device-test/` 隔离实机端到端测试：强制对齐插件锁定版本独立安装 `@deepseek-ai/dsh`，使用独立 `DSH_HOME`、独立 profile 与独立非仓库测试工作区，补齐全部功能行装载、文件操作路由与侧栏交互验证。
- 升级项目宪章至 `3.0.0`，确立测试原则、`pnpm format && pnpm run full-check` 交付门禁与 Spec 阶段测试门禁，移除 `speckit-tasks` 与 `tasks-template.md` 中的 `Tests are OPTIONAL` 冲突表述，修复 `package.json` `exports` 声明路径并同步更新 `AGENTS.md` 与 `docs/`。

### Fixed

- 右侧文件栏增强：顶部路径栏常驻展示轻量输入框并保持原有两态样式，支持直接选中文本复制并在提交、取消、失焦、聚焦偏离或路径变化时重置为当前路径。
