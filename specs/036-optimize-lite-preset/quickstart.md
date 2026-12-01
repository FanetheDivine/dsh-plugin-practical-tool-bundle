# Quickstart & Verification Guide

## 前置条件

- Node.js >= 24.9.0，pnpm 11，已安装依赖（`pnpm install`）。
- 本机已安装对应版本 `@deepseek-ai/dsh` `0.2.2-rc.5`。

## 1. 静态检查与单元测试

```powershell
pnpm format
pnpm check
pnpm build
```

预期全部退出码为 0，覆盖：
- `tests/codex-behavior.test.ts`：两段精简文案、词数、证据闭环与止损收敛规则、无 `{{` 与模型名。
- `tests/lite-preset.test.ts`：`tool-fs` 含 `{ applyPatch: false, readLimit: 300 }`。
- `tests/slim-tool-schema.test.ts`：独立功能行对 `bash`/`pwsh`/`edit`/`write` 的 Schema 裁剪、描述精简、`description` 入参保留、执行透传、PTC 跳过、热卸载恢复。
- `tests/official-features-*.test.ts`：6 项声明式清单、profile 写入调用、条件行保护（不写 `disabled: false`）、行状态与 `disabledRows` 汇总、停用不回滚、错误态。
- `tests/client-official-features.test.ts`：配置页每项变更内容/局限说明、受管行状态与已禁用行汇总列表渲染、中英文字典键集一致。
- `tests/metadata.test.ts` & `tests/package-pack.test.ts`：7 个功能行元数据、图标与打包产物回归。
- `tests/dependency-versions.test.ts`：`dsh-*` 依赖版本锁定与 `minimumReleaseAgeExclude` 对齐。

## 2. 真机端到端验证（隔离临时 profile）

在临时隔离 profile（`dsh-base` + `dsh-web-app` + 链接安装本仓库 + mock provider + HMR live）中验证：
1. **装载**：根行 + 7 个功能行（含新增 `slim-tool-schema`）+ `preset-lite` 全部处于 `ACTIVE`。
2. **简洁模式**：
   - `codex-behavior` 两段精简英文出现且顺序正确，多轮静态一致；
   - 默认 `read` 超过 300 行文件返回恰好 300 行并带 `offset=301` 续读提示。
3. **精简工具 Schema 独立行**：
   - 启用状态下，`lite` 与 `standard` 新会话的 `bash`/`pwsh`/`edit`/`write` Schema 无 `sandbox_permissions`/`justification`，`bash`/`pwsh` 顶层描述精简，`description` 入参保留，工具真实执行成功；
   - `ptc` 预设仍正常暴露 `run_code` 与完整 SDK，不受影响；
   - 停用 `slim-tool-schema` 行后，新会话恢复官方完整 Schema（`sandbox_permissions`/`justification` 与原始描述回来）。
4. **重构后的「官方功能开关」**：
   - `GET /api/dsh-practical-tools/official-features` 返回 6 项功能、行明细与 `disabledRows`；
   - `POST` 关闭 `harnessDevContext`、`mcpResources`、`schedule`、`plan`、`present`，核对 `cordis.patch.yml` 已持久化写入 `disabled: true`，4 个官方预设全部健康无 `broken`，新会话移除对应提示词与 4 个 `schedule_*` 工具；
   - 全新重启后（即使停用 `official-features` 行），禁用状态保持生效、不回滚；
   - 重新开启后，`cordis.patch.yml` 冗余覆写自动清理、功能恢复；
   - 非 Desktop 环境下 `workspaceDependencies` 显示环境未启用，不误写 `disabled: false`。
5. **浏览器 UI 核验**：
   - Plugins 页打开「官方功能开关」配置页，验证 6 项功能标题、变更内容/改不了的范围说明、受管行 id 与状态标签、已禁用行汇总区域及零控制台报错。
6. **清理**：测试完成后关闭临时进程并删除临时 profile 目录。
