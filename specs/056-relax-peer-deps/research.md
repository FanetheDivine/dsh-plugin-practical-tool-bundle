# Research: 放宽宿主 peerDependencies 范围并记录版本漂移风险

## R1 DSH 宿主兼容性检查机制

**Decision**: 将 `package.json` 的 `peerDependencies` 中 5 个 `@deepseek-ai/dsh-*` 包改为 `>=0.3.0-rc.2`，不添加 `engines.dsh`。

**Rationale**:

- `@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility` 在 manifest 声明 `engines.dsh` 时只检查该字段并忽略 `peerDependencies`。
- 未声明 `engines.dsh` 时，只检查 `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-*` 的 `peerDependencies`，通过 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })` 判断。
- 精确范围 `0.3.0-rc.2` 不匹配运行时 `0.3.0-rc.3`；`>=0.3.0-rc.2` 匹配 `0.3.0-rc.2`、`0.3.0-rc.3` 与后续版本，并拒绝低于下界的版本。
- `@deepseek-ai/cordis` 不参与 dsh 兼容性检查，保持 `~4.2.0` 不变。

**Alternatives Considered**:

- 保持精确版本 `0.3.0-rc.2`：被宿主 `0.3.0-rc.3` 判定不兼容并拒绝加载。
- 使用 `^0.3.0-rc.2`：用户明确选择 `>=` 写法。
- 添加 `engines.dsh`:用户决策 P-001 拒绝，保持 `peerDependencies` 作为兼容性声明入口。

## R2 依赖版本测试结构

**Decision**: 在 `tests/dependency-versions.test.ts` 中分别读取 `devDependencies` 与 `peerDependencies`：

- `devDependencies` 中全部 `@deepseek-ai/dsh-*` 必须锁定同一个确切版本。
- `peerDependencies` 中全部 `@deepseek-ai/dsh-*` 必须为 `>=<锁定版本>`，每个包名都必须在 `devDependencies` 中锁定同一版本。
- `minimumReleaseAgeExclude` 按确切开发依赖版本 `<包名>@<版本>` 逐项校验，保留锁文件与旧版本残留校验。

**Rationale**:

- 现有 `readDshDependencies` 把各依赖字段合并到同一个 `Map`，`peerDependencies` 覆盖 `devDependencies`，导致范围字符串进入确切版本断言。
- pnpm 的 `minimumReleaseAgeExclude` 条目匹配确切版本，`>=` 范围不应写入排除清单。
- 拆分后同时守住构建锁定版本与宿主兼容下界不漂移。

**Alternatives Considered**:

- 放宽全部依赖字段：用户决策 D-002 拒绝，构建与测试继续对齐 `0.3.0-rc.2`。
- 测试只校验非空范围：用户决策 D-004 拒绝，要求下界等于开发依赖锁定版本。

## R3 宪章原则 I 修订

**Decision**: 将 `.specify/memory/constitution.md` 修订为 `2.4.0`，原则 I 区分两个字段：

- `devDependencies` 中的 `@deepseek-ai/dsh-*` 锁定为同一个确切版本。
- `peerDependencies` 中的 `@deepseek-ai/dsh-*` 使用 `>=<锁定版本>` 下界范围，下界与开发依赖一致。
- cordis 与传递 peer 依赖版本要求、`minimumReleaseAgeExclude` 要求保持不变。

**Rationale**: 规格决策 D-003 要求同步修订宪章；用户决策 P-002 选择 MINOR 递增，因为规则实质扩展且未删除原则。

**Alternatives Considered**:

- 只在 plan 的 Complexity Tracking 记录偏离：用户决策 D-003 拒绝。
- 递增 MAJOR 或 PATCH：与规则实质扩展程度不符，用户决策 P-002 选择 MINOR。

## R4 文档与变更记录

**Decision**:

- `docs/known-risks.md` 的「宿主版本」节记录当前 `peerDependencies` 下界、开发依赖对齐版本、宿主接受更新版本后可能的 API 不匹配表现与升级后实机验证要求。
- `docs/development.md` 的测试文件地图同步 `tests/dependency-versions.test.ts` 的职责说明。
- `CHANGELOG.md` 增加本次变更条目。

**Rationale**: 按宪章原则 III，机制与风险属于 `docs/`，测试地图属于 `docs/development.md`，其他分支在 push 或 merge 时维护 CHANGELOG。

**Alternatives Considered**:

- 更新 README：本次不改变用户可见功能入口，风险已在 `docs/known-risks.md` 归属。
- 只在注释说明：无法让升级后的用户查阅风险。

## R5 真实宿主验证

**Decision**: 使用 `real-device-test` skill 的流程，设置 `RDT_DSH_VERSION=0.3.0-rc.3` 搭建隔离 profile，验证插件通过兼容性检查并装载根行与全部功能行，再运行浏览器路由回归用例。

**Rationale**: 单元测试只能断言 manifest 与测试逻辑；兼容性错误发生在真实宿主插件管理器加载阶段，需要真实宿主确认。

**Alternatives Considered**:

- 只运行 `pnpm check`：无法验证宿主实际接受 `>=0.3.0-rc.2` 范围。
- 修改全局 DSH 安装：会破坏本机环境；skill 脚本在版本不一致时安装到 `~/.dsh-local/dsh-0.3.0-rc.3`。
