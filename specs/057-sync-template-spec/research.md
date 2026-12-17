# Research: 同步模板 Spec Kit 与前端风格约束变更

## 1. 模板差异核对范围

- **Decision**: 同步 `dsh-plugin-template` PR #25、#26、#28、#29、#30、#31 中属于 Spec Kit 工作流、宪章约束、worktree 脚本与配套测试的变更，跳过模板示例专属文件（`demo_echo`、`README.md` 示例文案、`docs/template-conversion.md`）。
- **Rationale**: 逐一比对两仓提交历史后确认，本仓已同步 PR #21（分批访谈）、PR #22（前端完整 URL）、PR #24（`sync-main.sh --prepare` 与合并轮询节奏），尚未同步的公共基础设施变更正是 PR #25、#26、#28、#29、#30、#31。
- **Alternatives Considered**: 全量覆盖模板文件。被拒绝，因为本仓拥有多行架构、特化的宪章原则 I（`2.4.0` peerDependencies 范围）与原则 II（`assets`、`locale`、`rows`、`icon.svg` 清单）以及专属 `real-device-test`/`release` 技能。

## 2. `.specify/` 布局与脚本变更

- **Decision**: 将 `.specify/` 打薄至 13 个文件：`.specify/constitution.md`、`.specify/worktree-config.yml`、`.specify/templates/*.md`（5 个）、`.specify/scripts/*.sh`（6 个），删除其余全部上游外壳目录与文件。
- **Rationale**: 与模板 PR #31 一致；同时从模板同步 `create-worktree.sh`（更新 `CONFIG_FILE="$SCRIPT_DIR/../worktree-config.yml"` 与 base ref 检查 `.specify/scripts/create-worktree.sh`）及 `finish-worktree.sh`（PR #25 的 `--abandon` 关闭 open PR 并删除远程分支、`WORKTREE_GH` 覆盖与警告退出码 `5`）。
- **Alternatives Considered**: 仅删壳而保留旧版 `finish-worktree.sh`。被拒绝，因为 `tests/worktree-extension.test.ts` 与工作流技能均依赖 `--abandon` 的新行为。

## 3. 宪章版本与内容合并

- **Decision**: 保留本仓 `2.4.0` 原则 I 与原则 II；在原则 III 并入模板的「用户文档/技术文档」分类与 README 规则并保留 `locale/`、`rows/` 元数据同步要求；新增原则 VI「前端 UI 风格」；版本递增为 `2.5.0`。
- **Rationale**: `2b9720e` 已在本仓将原则 I 升级至 `2.4.0`，同步模板原则 III 细节与新增原则 VI 属于 MINOR 实质扩展，递增至 `2.5.0` 符合治理规则。
- **Alternatives Considered**: 直接覆盖为模板的 `2.2.0` 宪章。被拒绝，会丢失本仓 `peerDependencies` 兼容范围与完整打包清单约束。

## 4. `speckit-*` 技能与 `AGENTS.md` 单点维护

- **Decision**: 从模板同步全部 12 个 `speckit-*` skill（含新增 `speckit-intake`），将 front matter `metadata.author` 设为 `dsh-plugin-practical-tool-bundle`；`AGENTS.md` 采用模板精简版主流程表、`## 关于 speckit-intake 的说明` 与 `## 提交规则`，保留本仓 `# 项目说明`、`# 文档索引` 与 `# 发布前检查`（更新宪章路径）。
- **Rationale**: 保持与模板一致的单一归属与工作流门禁，同时保留本仓的发布前路径安全提示。
- **Alternatives Considered**: 在 `AGENTS.md` 中保留旧版流程表。被拒绝，旧表缺少 `speckit-worktree-create`、`speckit-intake` 与三处规划文档提交边界。
