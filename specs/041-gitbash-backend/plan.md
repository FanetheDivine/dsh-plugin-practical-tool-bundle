# Implementation Plan: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Branch**: `feat/041-gitbash-backend` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/041-gitbash-backend/spec.md`

**Status**: Approved

## Open Decisions

（经 Phase 0 技术探索，所有实现细节已结合宿主实际源码与规格决策完全确定，无阻断实现的未决项；若审阅有调整可在审查时提出。）

## Clarifications

### Session 2026-12-03

- 所有实现细节由已批准的规格（`D-001` ~ `D-007`）与 Phase 0 宿主源码探索（`R-001` ~ `R-006`）完全锚定，无需追加访谈。

## Review Record

- 2026-12-03 | Decision: Approved | Scope: current full document | Open items: none | Risks: relies on host runtime `@deepseek-ai/dsh-bash-local`, `@deepseek-ai/dsh-tool-bash`, `ctx.sandboxPolicy`, and `session/event`; falls back to `pwsh` when local Git Bash is unavailable or session is not `danger-full-access`

## Summary

将 `bash-instead-of-pwsh` 行的命令执行后端从随包 `dsh-bash-native`（rubash）彻底切换为用户本机安装的 Git Bash，同时按会话权限模式分流并升级提示与文档：

1. **移除 `dsh-bash-native` 依赖**，改为在运行时从宿主 DSH 安装解析 `@deepseek-ai/dsh-bash-local`（`LocalBashExecutor`）与 `@deepseek-ai/dsh-tool-bash`，基于 `LocalBashExecutor` 构造 `GitBashExecutor` 子类执行 `<gitBashPath> -c <command>`，复用宿主超时、后台任务、输出截断落盘与 `$DSH_*` 受管环境。
2. **多源探测用户本机 Git Bash**：按 `config.bashPath` → `DSH_GIT_BASH_PATH` → Windows 注册表 `GitForWindows` → `PATH` 中 `git.exe` 推导 → 常见安装路径顺序探测，优先 `bin\bash.exe`，严格排除 WSL 与 rubash shim 并以 `--version` 校验。
3. **仅在 `danger-full-access`（或无沙箱服务）会话生效**：读取 `ctx.sandboxPolicy.resolve({ session })`，受限模式（`read-only` / `workspace-write`）保留宿主 `pwsh`；监听 `session/event` 的 `sandbox/mode` 事件在会话切换权限模式时动态挂载或释放。
4. **更新 `bash` 顶层描述并包装报错提示**：在 `BASH_DESCRIPTION` 明确说明 Windows Git Bash（MSYS2）、无法通过独立 argv 传参及 MSYS 路径解析与转换问题；包装 `bash` 工具的 `output.render` 与 `execute`，在非零退出/信号/超时与非中止基础设施报错时附带英文 Git Bash 排查提示，同时保证提示位于 `[exit code: N]` / `[killed by signal: X]` 标记之前以兼容宿主 `parseExitStatus` 终端卡片解析。
5. **精简 `slim-tool-schema`**：移除覆写 `bash`/`pwsh` 顶层 `description` 的逻辑，仅保留参数裁剪。
6. **重写面向用户的文案与同步开发文档**：精简重写 `README.md`、`locale/*.json`、`rows/*/locale/*.json`、`package.json#description`，同步更新 `docs/` 与 `AGENTS.md`。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9.0（ESM）

**Primary Dependencies**:
- 宿主运行时解析（不新增静态依赖）：`@deepseek-ai/dsh-bash-local`、`@deepseek-ai/dsh-tool-bash`
- 现有 `peerDependencies` / `devDependencies`：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-*`（0.2.2-rc.5）
- `dependencies`：移除 `dsh-bash-native`，仅保留 `yaml`

**Storage**: N/A（无持久化文件）

**Testing**: Vitest 4（`code` 与 `dist` 两个测试项目），Biome 2.5，TypeScript `tsc --noEmit`

**Target Platform**: Windows（`bash-instead-of-pwsh` 运行目标）；非 Windows 平台静默跳过；`slim-tool-schema` 全平台生效

**Project Type**: DSH 插件包（多入口 ESM 宿主插件 + 浏览器前端产物）

**Performance Goals**: 本机 Git Bash 探测在插件启用时仅执行一次（单次候选 `--version` 超时上限 10s），命令执行零额外启动开销

**Constraints**:
- 不新增 `@deepseek-ai/dsh-*` 外部包依赖，避免版本漂移与双份实例
- 不破坏宿主 `parseExitStatus` 的尾部退出码正则契约
- 严格遵守宪章原则 V，仓库内不出现本机绝对路径或私有 URL

**Scale/Scope**: 涉及 `src/bash-instead-of-pwsh/`、`src/slim-tool-schema/`、对应 `tests/`、包配置与中英文文档/元数据

## Constitution Check

*GATE: Checked before Phase 0 and re-checked after Phase 1 design.*

| Principle | Status | Verification |
| --- | --- | --- |
| **I. 宿主依赖版本** | PASS | 不新增 `@deepseek-ai/dsh-*` 静态依赖；移除 `dsh-bash-native` 及其 `pnpm-workspace.yaml` 豁免项；现有全部 `@deepseek-ai/dsh-*` 仍锁定为 `0.2.2-rc.5` 并与 `minimumReleaseAgeExclude` 一致（由 `tests/dependency-versions.test.ts` 回归）。 |
| **II. 测试同步（不可协商）** | PASS | 同步重写/补充 `tests/bash-instead-of-pwsh-probe.test.ts`、`tests/bash-instead-of-pwsh.test.ts`、`tests/slim-tool-schema.test.ts`；新增执行器与报错提示装饰单元测试；保持 `tests/package-pack.test.ts` 与 `tests/metadata.test.ts` 全绿；变更不升级 `dsh` 版本。 |
| **III. 文档结构** | PASS | `README.md` 仅写用户视角功能简介与局限；内部机制写 `docs/how-it-works.md`，风险写 `docs/known-risks.md`，测试与文件地图写 `docs/development.md`；每处信息单一归属不互抄；`locale/` 与 `rows/*/locale/` 同步更新；每个新建/修改文件顶部写一两句职责注释，函数与常量一句话说明。 |
| **IV. 质量门禁** | PASS | 实施后执行 `pnpm format && pnpm check && pnpm build`，确保零报错通过。 |
| **V. 公开引用** | PASS | 所有代码、测试、规格、计划与文档均只用占位路径（如 `C:\Program Files\Git` 通用示例或 `<repo>`）与公网 URL，不含本机用户目录或私密路径。 |

## Project Structure

### Documentation (this feature)

```text
specs/041-gitbash-backend/
├── spec.md              # 已批准的功能规格
├── plan.md              # 本文件
├── research.md          # Phase 0 探索与宿主源码调研
├── data-model.md        # Phase 1 实体、判定与状态转换
├── quickstart.md        # Phase 1 验证步骤与场景
└── checklists/
    └── requirements.md  # 规格质量检查清单（全部通过）
```

### Source Code (repository root)

```text
src/
├── bash-instead-of-pwsh.ts                 # 公开入口桶（汇总导出）
├── bash-instead-of-pwsh/
│   ├── compose.ts                          # 工具名常量、替换判定（平台+就绪+沙箱模式）与告警文本
│   ├── description.ts                      # Git Bash 工具描述与报错提示常量 + 报错结果/异常装饰纯函数
│   ├── executor.ts                         # [新增] 基于宿主 LocalBashExecutor 构造 GitBashExecutor 类插件
│   ├── host-plugins.ts                     # 从宿主安装动态加载 @deepseek-ai/dsh-bash-local 与 @deepseek-ai/dsh-tool-bash
│   ├── index.ts                            # 插件入口：可选 Config(bashPath)、探针、按会话模式挂载/释放与工具装饰
│   └── probe.ts                            # [重写] 本机 Git Bash 多源发现与 --version 校验
└── slim-tool-schema/
    ├── index.ts                            # 原生工具 Schema 裁剪插件（保持结构不变）
    └── transform.ts                        # 移除 bash/pwsh 顶层描述覆写，仅保留参数裁剪

tests/
├── bash-instead-of-pwsh-probe.test.ts      # [重写] 本机 Git Bash 多源发现、优先级、WSL/rubash 排除与校验测试
├── bash-instead-of-pwsh.test.ts            # [更新] 沙箱模式分流、动态切换、执行器、描述与报错提示（含 parseExitStatus 兼容）
└── slim-tool-schema.test.ts                # [更新] 验证只裁参数、保留原始顶层 description

package.json                                # 移除 dsh-bash-native，更新面向用户的简洁 description
pnpm-workspace.yaml                         # 移除 dsh-bash-native@0.3.8
cordis.patch.yml                            # 更新 bash-instead-of-pwsh 与 slim-tool-schema 行注释
README.md                                   # 全面精简重写，仅用户视角描述功能与局限
locale/
├── zh.json                                 # 精简重写插件中文元数据
└── en.json                                 # 精简重写插件英文元数据
rows/
├── bash-instead-of-pwsh/locale/{zh,en}.json
└── slim-tool-schema/locale/{zh,en}.json
docs/
├── how-it-works.md                         # 更新两行工作机制
├── known-risks.md                          # 更新两行已知风险
└── development.md                          # 更新测试说明与文件地图
AGENTS.md                                   # 同步项目说明与简介
```

**Structure Decision**: 沿用现有单包多入口架构，在 `src/bash-instead-of-pwsh/` 下按职责拆分为 `probe.ts`（本机发现与校验）、`executor.ts`（Git Bash `ShellExecutor` 构造）、`description.ts`（描述与报错提示装饰）、`compose.ts`（门禁与告警）、`host-plugins.ts`（宿主模块加载）、`index.ts`（会话编排），与现有目录风格完全一致，无需调整 `tsdown.config.ts` 入口表。

## Complexity Tracking

无宪章偏离项。
