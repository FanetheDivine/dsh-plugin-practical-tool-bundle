# Changelog

## [2.0.24] - 2026-12-21

## Unreleased

### Changed

- 迁移纯 Node 单元测试体系：建立基于 `tsdown.config.ts` 与 `package.json` `exports` 单一事实源的全量产物新鲜度校验与 `package-pack` 最小发布防线，移除假 DOM、`renderToStaticMarkup`、静态文本与宿主机探测等脆弱测试，统一按纯函数输入输出与显式边界条件重构测试。
- 实机测试脚本升级为四重隔离：自动安装锁定版本独立 `@deepseek-ai/dsh` 到隔离缓存，强制使用独立临时 `DSH_HOME`、独立 profile 与独立 `test-workspace`，新增 `gui-down.sh` 精确控制进程生命周期。
- 新增 `.specify/scripts/wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh` 克制输出轮询脚本，并在工作流与发布 skill 中启用。
- 升级项目宪章至 `v3.0.0`，新增原则 VII（脚本输出克制）与 Spec 阶段门禁对照表，同步更新模板、技能与开发者文档。

### Fixed

- 修复 `package.json` 中 10 个子路径导出的 `types` 声明与 `tsconfig.build.json` 实际生成路径不一致的问题，并调整 `scripts.release` 顺序为先 `pnpm format` 再 `pnpm run full-check`。
- 修复 `change_workdir` 在解析目标与当前目录一致时仍返回 `Working directory changed` 的问题：现返回 `You are still in <cwd>. The workspace root is <workspace>.`，且不重复记录目录变更。
