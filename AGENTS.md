# 项目说明

DSH 插件 `dsh-plugin-practical-tool-bundle`（中文标题「DSH实用工具组合包」）。一个包内按顺序包含 5 个功能行：简洁模式（15 工具，`read` 上限 300 行，含五段通用行为约束提示词）、Agent 优化（精简工具 Schema、后台任务等待规范、pwsh 替换为 bash、`change_workdir`）、体验优化（侧栏能力增强、Shell 保持连接、禁止过渡动画、加载项目 Claude 技能、推理报错自动重试、非正常结束 Turn 允许 Fork）、小工具（重启按钮、清理会话按钮）、官方插件配置。

- 常用 pnpm 脚本：`dev`、`build`、`check`、`full-check`、`release`、`test:code`、`test:dist`、`lint`、`lint:fix`、`format`。
- 命令说明见 [development.md](./docs/development.md#命令)。

# 文档索引

- [README.md](./README.md)：面向用户的功能简介。
- [how-it-works.md](./docs/how-it-works.md)：行结构、路由与前端装卸。
- [known-risks.md](./docs/known-risks.md)：已知风险与宿主限制。
- [development.md](./docs/development.md)：本地开发、命令、测试、Spec Kit 命令一览、worktree 脚本维护与文件地图。
- [i18n.md](./docs/i18n.md)：插件与行元数据、前端字典的国际化规范。

# 主工作区

主工作区指仓库根目录的检出，即 `git worktree list` 的第一项。

- 主工作区 MUST 位于 `main` 分支，并保持干净：`git status --porcelain` 输出为空。
- 状态不满足上述约束时，先恢复再继续：未提交变更存入 stash，其他分支切回 `main`，未推送的提交保存在临时分支。
- 在主工作区只运行 `git fetch`、`git pull` 与可恢复的操作。可恢复的操作指不丢失已提交内容与未提交变更的操作：
  - `git stash`
  - `git switch`
  - `git branch`
  - `git reset --hard`，只在目标提交已保存到临时分支时使用
  - `git worktree remove`
  - `git branch -D`
- 任何变更 MUST 在 worktree 中进行，文档、配置、spec 与代码同样适用。

# 开发流程

收到需求、缺陷或其他变更要求时，立刻加载 `speckit-worktree-create` 并按下列步骤推进。

## 主流程

| 步骤 | skill | 说明 |
| --- | --- | --- |
| 1 | `speckit-worktree-create` |  |
| 2 | `speckit-specify` |  |
| 3 | `speckit-plan` |  |
| 4 | `speckit-tasks` |  |
| 5 | `speckit-analyze` | 按需；变更涉及范围广或改动较多时改为必做 |
| 6 | `speckit-implement` |  |
| 7 | `speckit-worktree-finish` | 用户验收或放弃后执行 |

## 关于 `issue` 的说明

`issue` 指不在主流程预期中的缺陷、新需求或需求更正等，包括但不限于以下情形：

- 自测发现了缺陷
- 用户或子代理提出缺陷
- 用户希望调整需求或增加需求

处理 `issue` 时 MUST 遵循 `speckit-intake` 的流程。

## 提交规则

- 主流程中产生文件变更的每个步骤结束后 MUST commit。
- `tasks.md` 的每个实施阶段 MUST 对应一个 commit，包含本阶段产出与对应任务的 `[X]` 勾选。
- 已提交的 commit 禁止使用 `git reset` 或交互式 rebase 抹除。

# 发布前检查

- 全部跟踪文件只包含公网 URL 与仓库内路径，规则见[宪章](./.specify/constitution.md)原则 V。
- 密码、令牌、私钥与本机专属路径不得进入提交，包含提交历史。

# 写作规范

适用于所有由 AI 产出的文档、注释、spec、plan、提交说明与回复。

- 简洁优先。只写必要信息，删除铺垫、重复和流水账。
- 用读者熟悉的词。沿用代码、宿主文档和业界的现有名称，不自造术语。
- 一句话只讲一件事。内容超过一行时拆成有序列表、无序列表或表格。
- 直接写结论。少用括号和破折号补充解释，需要补充时另起一句。
- 用肯定句描述应该怎样做。
- 禁用两类句式：
  - 堆叠否定，例如「A，不 B，不 C」。仅写A。
  - 「不是 A，而是 B」。直接写 B。
- 只描述当前状态，不写新旧对比或变更过程。
