# Research: 升级 DSH 依赖到 `0.3.0-rc.1`

## 1. 目标版本与 npm 依赖矩阵

- **Decision**: 将全部 `@deepseek-ai/dsh-*` 依赖从 `0.2.2-rc.5` 升级至 `0.3.0-rc.1`，非 `dsh-*` 的 `@deepseek-ai/*` 依赖对齐 `@deepseek-ai/dsh@0.3.0-rc.1` 的 `dependencies` 声明。
- **Rationale**:
  - `@deepseek-ai/dsh` 在 npm 上 `latest` 标签仍为 `0.2.2-rc.5`（仓库当前版本），`next` 标签为 `0.3.0-rc.1`（当前已发布的最高版本）。
  - `@deepseek-ai/dsh@0.3.0-rc.1` 声明 `@deepseek-ai/cordis: ~4.2.0` 与 `@deepseek-ai/cordis-plugin-loader: ~1.2.0`。
- **Alternatives Considered**:
  - 保留 `0.2.2-rc.5`：与“升级到最新版本”需求不符。

## 2. `0.3.0-rc.1` 破坏性变更对本包的影响分析

经核查 `@deepseek-ai/dsh@0.3.0-rc.1` 的 `docs/upgrade-guide/` 与核心包清单，以下变更直接影响本包：

1. **`@deepseek-ai/dsh-session` 拆分为 `dsh-session` 与 `dsh-session-store`**（`v0.2.3-alpha.3/session-store-package`）
   - **Decision**: 在 `package.json` 的 `peerDependencies` 与 `devDependencies`（及 `pnpm-workspace.yaml`）新增 `@deepseek-ai/dsh-session-store@0.3.0-rc.1`，并将 `src/reasoning-reset/host.ts` 的 `appendPluginRecord` 导入来源改为 `@deepseek-ai/dsh-session-store`。
   - **Rationale**: `@deepseek-ai/dsh-session` 不再是插件且移除了 `appendPluginRecord` 运行时导出，保留 `Session` 等接口定义。
   - **Alternatives Considered**: 保留旧导入会在类型检查与运行时报告缺失导出错误。

2. **客户端运行环境切换至 React 19**（`v0.2.3-alpha.2/react-19-client-runtime`）
   - **Decision**: 将 `package.json` `devDependencies` 中的 `react`、`react-dom` 升至 `^19.3.1`，`@types/react`、`@types/react-dom` 升至 `~19.3.0`，并检查 `src/client/*.tsx` 与 `tests/client-*.test.ts` 的 React 19 类型兼容性。
   - **Rationale**: `@deepseek-ai/dsh-client-ui-react@0.3.0-rc.1` 与 DSH 0.3.0 客户端运行时提供 React 19.3；使用 React 18 类型编译会与 `dsh-client-ui-slots` / `dsh-client-ui-primitives` 类型冲突。
   - **Alternatives Considered**: 保留 React 18 类型会导致 `typecheck` 失败或测试渲染环境失配。

3. **Client 包转为动态插件包与源码目录迁移**（`v0.2.3-alpha.2/client-packages-dynamic-plugins`）
   - **Decision**: 将 `tests/support/primitives.ts` 中 `@deepseek-ai/dsh-client-ui-primitives/src/...` 路径更新为 `@deepseek-ai/dsh-client-ui-primitives/src/client/...`，并在 `vitest.config.ts` 中兼容 `@deepseek-ai/dsh-client-ui-primitives` 与 `@deepseek-ai/dsh-client-ui-primitives/client` 别名；核查 `src/client/*.ts(x)` 中 `/client` 入口引用。
   - **Rationale**: `@deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.1` 已将组件源码移至 `src/client/` 下；其根入口与 `/client` 入口在 TS 与浏览器模块表中保持兼容，但测试别名直指源码文件，必须更新路径。
   - **Alternatives Considered**: 改为直接引入打包产物 `lib/` 会触发未声明的第三方依赖（shiki/katex）解析失败。

4. **工具执行器改名为工具根注册表**（`v0.2.3-alpha.2/tool-registry-roots`）
   - **Decision**: 更新 `src/slim-tool-schema/index.ts` 的 `CUSTOM_EXECUTOR_PATTERN` 以同时匹配旧名称 `tool-executor-*` 与新名称 `tool-registry-*`（排除 `native`），并同步更新 `tests/slim-tool-schema.test.ts`、`docs/known-risks.md`。
   - **Rationale**: 0.3.0-rc.1 中 PTC 预设行包名由 `@deepseek-ai/dsh-tool-executor-ptc` 改为 `@deepseek-ai/dsh-tool-registry-ptc`，原有正则 `/tool-executor-(?!native\b)/` 无法识别新版 PTC 会话。
   - **Alternatives Considered**: 仅匹配 `tool-registry-*` 会丢失对旧版命名的兼容性，双匹配更稳妥。

5. **预设与官方功能行核对**
   - **Decision**: 保留 `cordis.patch.yml` 的 `preset-lite` 与 `src/official-features/catalog.ts` 的 `MANAGED_FEATURES` 现有行配置；确认 `tool-fs` 已显式配置 `applyPatch: false`（应对 `v0.2.3-alpha.2/apply-patch-default-on`），`dsh-web-app@0.3.0-rc.1` 中受管宿主行 ID 均保持有效。
   - **Rationale**: 实查 `dsh-web-app@0.3.0-rc.1` 的 `cordis.patch.yml` 与 `presets/standard.patch.yml`，受管行与 lite 子集模块名称均兼容。

6. **Node.js 引擎与 `PLATFORM_MODULES` 核对**
   - **Decision**: 核查 `@deepseek-ai/dsh@0.3.0-rc.1` 要求运行时 Node `^24.22.3 || >=26.13.1`，本包 `package.json` `engines.node` 保持 `>=24.9.0` 以免阻塞本地 Node `v24.9.0` 下的开发测试，并在 `docs/known-risks.md` 记录宿主运行版本要求；核查 `tsdown.config.ts` 的 `PLATFORM_MODULES` 与 `0.3.0-rc.1` 浏览器模块表的兼容性（在安装 `0.3.0-rc.1` 后进一步验证 `tests/client-bundle.test.ts` 与 `dsh-client-modules` 源码）。
   - **Rationale**: CI 使用 `node-version: 24`（最新 24.x），本地当前环境为 Node `v24.9.0`。

## 3. 实机测试安排

- **Decision**: 本阶段完成全部依赖升级、代码适配与本地验证（`pnpm format && pnpm check && pnpm build`）；遵循用户指令“实机测试要串行，先把升级与本地验证做完，等我通知再跑实机实测”，暂不启动 `real-device-test` 与 PR 合并收尾。
- **Rationale**: 用户明确要求串行执行实机测试并在通知后再运行。
