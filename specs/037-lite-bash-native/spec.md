# Feature Specification: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

**Feature Branch**: `feat/037-lite-bash-native`

**Created**: 2026-12-02

**Status**: Approved

**Input**: User description: "lite 模式要把 pwsh 替换为 bash，使用 dsh-bash-native 的 bash；下载 0.3.8 版本作为依赖，把它 bash 对应的行加入简洁模式。引擎校验失败时：工具面不变（保持 pwsh），只给 warning。"

## Open Decisions

None.

## Clarifications

### Session 2026-12-02

- [D-001] Q: 非 Windows 平台是否保持现有 shell 行为？ -> A: 保持现状。非 Windows 继续使用宿主 `bash`，其它预设（`standard`、`ptc`、`minimal`、`cordis`）不变。
- [D-002] Q: 引擎缺失或校验失败时简洁模式如何表现？ -> A: 工具面不变，继续提供 `pwsh`；只输出 warning，不让预设加载失败。
- [D-003] Q: shell 组包含哪些行？ -> A: 只加入 bash 所需的行：bash-native 执行器与 `bash` 工具。终端、PTY 与持久 bash 行不加入，工具面保持 16 个。
- [D-004] Q: 依赖版本如何声明？ -> A: 精确 `0.3.8`。
- [D-005] Q: 依赖类型？ -> A: `dependencies`，安装本包即安装 dsh-bash-native 与引擎。

### Session 2026-12-02（补充）

- [D-002] Q: “引擎校验失败”指运行时引擎不可用，还是实现阶段的验证？ -> A: 运行时。引擎不可用时，Windows 简洁模式仍给出 `pwsh`，只记录 warning。

## Review Record

- [2026-12-02] | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖体积约 51 MB；引擎校验与回退逻辑的实现方式待计划阶段确定
- [2026-12-02] | Decision: Approved | Scope: current full document | Open items: none | Risks: 用户委托自行推进实现、合并与发版；计划审查由用户以委托方式豁免

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式在 Windows 提供真正的 bash (Priority: P1)

使用 Windows 的用户新建「简洁模式」会话后，得到一个 `bash` 工具。它运行 POSIX 命令，使用随插件安装的 rubash 引擎，不依赖 Git for Windows、MSYS2、Cygwin 或 WSL；会话中不再出现 `pwsh` 工具。

**Why this priority**: 这是用户此次要求的核心能力。没有它，简洁模式在 Windows 只有 PowerShell，模型无法按 POSIX 习惯执行命令。

**Independent Test**: 在 Windows 上安装本包并新建简洁模式会话，检查请求中的工具列表只有 `bash`、没有 `pwsh`，并实际执行 `printf`、管道、`test` 等 POSIX 命令。

**Acceptance Scenarios**:

1. **Given** Windows 上安装了本包且引擎校验通过，**When** 新建简洁模式会话，**Then** 工具列表包含 `bash`、不包含 `pwsh`，模型可见工具仍为 16 个。
2. **Given** 简洁模式会话，**When** 调用 `bash` 执行 `printf '%s\n' ok && echo "$?"`，**Then** 输出 `ok` 与 `0`，命令由 rubash 执行。
3. **Given** 简洁模式会话，**When** 调用 `bash` 执行含管道、重定向与 `grep` 的命令，**Then** 语义与 POSIX bash 一致。
4. **Given** 简洁模式会话，**When** 查看系统提示词，**Then** 含 bash 的 shell 环境说明段，且不含 `pwsh` 工具说明。

---

### User Story 2 - 权限模式与工作目录在 bash 下保持有效 (Priority: P1)

用户在 `read-only`、`workspace-write`、`danger-full-access` 三种权限模式下使用简洁模式，`bash` 遵守 DSH 文件策略；命令在会话当前工作目录中执行，后台任务与长输出截断继续工作。

**Why this priority**: 替换执行器不能绕过宿主的沙箱与工具契约，否则是安全回退。

**Independent Test**: 分别在三种权限模式下用 `bash` 读写工作区内外文件，检查拒绝与放行；用 `workdir` 参数执行 `pwd`；用 `run_in_background` 启动任务并读取输出。

**Acceptance Scenarios**:

1. **Given** `workspace-write` 会话，**When** `bash` 写入工作区外路径，**Then** 宿主按文件策略拒绝，结果标记沙箱拒绝。
2. **Given** `danger-full-access` 会话，**When** `bash` 写入同一路径，**Then** 写入成功。
3. **Given** 任意权限模式，**When** `bash` 以 `workdir` 执行 `pwd`，**Then** 输出该目录的 POSIX 路径。
4. **Given** 任意权限模式，**When** `bash` 以 `run_in_background` 启动命令，**Then** 返回 job 标识，`job_output` 能读取结果。

---

### User Story 3 - 非 Windows 与既有预设不受影响 (Priority: P2)

Linux 与 macOS 上的简洁模式继续使用宿主平台的 `bash`；标准、PTC、minimal 与 cordis 预设保持原样；未安装或停用本包时宿主行为不变。

**Why this priority**: 本次改动只针对 Windows 的 shell 来源，不能改变其它平台与其它预设。

**Independent Test**: 在非 Windows 环境新建简洁模式会话，工具列表仍是宿主 `bash`；对照标准预设的声明与工具面逐项不变。

**Acceptance Scenarios**:

1. **Given** Linux 或 macOS，**When** 新建简洁模式会话，**Then** `bash` 来自宿主平台，dsh-bash-native 的行不加载，`pwsh` 不出现。
2. **Given** 任意平台，**When** 查看 `standard`、`ptc`、`minimal`、`cordis` 预设，**Then** 声明与工具面与本改动前一致。
3. **Given** 停用本包的 `preset-lite` 行，**When** 新建会话，**Then** 预设列表中没有简洁模式。

---

### User Story 4 - 引擎校验失败时保持 pwsh 并告警 (Priority: P1)

Windows 上引擎缺失、校验不通过或无法运行时，简洁模式不把会话变成没有 shell 的状态。工具面与改动前一致，仍提供 `pwsh`，并在日志中给出一条可诊断的 warning。

**Why this priority**: 简洁模式是用户可能设为默认的预设。引擎故障不能阻断会话，也不能让模型面对不可用的 `bash`。

**Independent Test**: 在隔离 profile 中移除或篡改引擎文件，新建简洁模式会话，检查工具列表为 `pwsh`、没有 `bash`，模型可见工具仍为 16 个，日志出现 warning；恢复引擎后重启，工具列表变为 `bash`。

**Acceptance Scenarios**:

1. **Given** Windows 上引擎文件缺失或与校验记录不匹配，**When** 新建简洁模式会话，**Then** 工具列表包含 `pwsh`、不包含 `bash`，模型可见工具仍为 16 个。
2. **Given** 同上，**When** 查看宿主日志，**Then** 出现一条包含引擎路径与失败原因的 warning。
3. **Given** 引擎恢复且校验通过，**When** 重启并新建简洁模式会话，**Then** 工具列表包含 `bash`、不包含 `pwsh`。

---

### Edge Cases

- Windows 上路径含空格、中文或盘符；rubash 参数规则与 POSIX 路径转换。
- 会话工作目录在网络盘或被删除；`bash` 调用与工作区切换的诊断。
- `read-only` 模式下执行会写文件的命令；拒绝信息与沙箱升级说明。
- 长输出超过内存上限；spill 文件路径与截断提示。
- 引擎二进制被杀毒软件隔离、权限不足或被替换；校验失败时回退 `pwsh` 并告警。
- 引擎校验通过但首次调用因环境问题失败；`bash` 返回执行错误，工具面不回退。
- 宿主升级后 dsh-bash-native 依赖的宿主包版本变化；`bash` 工具或 shell 服务接口漂移。
- 用户同时安装提供 `bash` 的其它插件；工具名冲突与预设挂载审计。
- 卸载本包后残留的引擎状态目录；下次安装的复用与校验。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 本包 MUST 在 `dependencies` 中声明 `dsh-bash-native`，版本精确为 `0.3.8`；安装本包时该依赖与其引擎、工具链一起安装。
- **FR-002**: Windows 上的 `lite` 预设 MUST 在引擎校验通过时提供 `bash` 工具，由 dsh-bash-native 的 rubash 引擎执行，并在同一预设作用域内提供 `shell` 服务。
- **FR-003**: Windows 上的 `lite` 预设 MUST 在引擎校验通过时不提供 `pwsh` 工具。
- **FR-004**: Windows 上的 `lite` 模型可见工具 MUST 恒为 16 个；引擎校验通过时为 `bash`，校验失败时为 `pwsh`，其余 15 个工具不变。
- **FR-005**: `bash` MUST 使用 POSIX bash 语义执行命令，包括管道、重定向、变量、退出码与常见 coreutils 命令；执行环境 MUST NOT 依赖 MSYS、Cygwin、WSL 或系统 `bash`。
- **FR-006**: `bash` MUST 遵守会话权限模式与 DSH 文件策略，并在结果中保留沙箱拒绝标记与升级提示。
- **FR-007**: `bash` MUST 支持 `workdir`、`timeoutMs`、`run_in_background`、`description` 等既有参数，后台任务 MUST 接入宿主 jobs 与 spill 机制。
- **FR-008**: 引擎校验通过时，简洁模式会话的系统提示词 MUST 包含 bash 的 shell 环境说明段，且不包含 `pwsh` 工具说明；校验失败时反向成立。
- **FR-009**: 非 Windows 平台的 `lite` MUST 保持现状：使用宿主平台的 `bash`，不加载 dsh-bash-native 的执行器行。
- **FR-010**: 引擎缺失、与 `engine.lock.json` 不匹配或校验探针无法运行时，Windows 的 `lite` MUST 保持 `pwsh`、保持 16 个模型可见工具，并输出一条包含引擎路径与失败原因的 warning；预设 MUST NOT 因引擎故障加载失败。
- **FR-011**: 本改动 MUST 只影响 `lite` 预设；`standard`、`ptc`、`minimal`、`cordis` 与其它功能行保持原样。
- **FR-012**: 依赖升级或宿主升级导致 dsh-bash-native 的模块路径、导出、引擎校验记录或配置契约变化时，测试 MUST 失败并指出漂移点。
- **FR-013**: 安装包 MUST 包含运行所需内容；插件管理器安装后无需用户手工复制引擎或设置 PATH。
- **FR-014**: 单元测试 MUST 覆盖 `lite` 声明、平台条件、依赖声明、两种引擎状态下的工具面与文档同步；真机测试 MUST 覆盖 Windows 上的实际命令执行、权限模式、后台任务与引擎失败回退。
- **FR-015**: `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、locale 元数据与 CHANGELOG MUST 同步描述简洁模式的新 shell 来源、依赖体积与失败回退。

### Key Entities

- **简洁模式预设（`lite`）**: 一个 agent preset 声明；平台与引擎校验结果决定 shell 工具，Windows 在 `bash` 与 `pwsh` 之间择一，其它平台使用宿主 `bash`。
- **shell 作用域组**: 预设内的隔离组，提供 `shell` 服务并挂载 `bash` 工具；与预设其它行共享 jobs、文件与权限服务。
- **dsh-bash-native 依赖**: 第三方运行时依赖，携带 rubash 引擎、工具链、引擎校验记录与执行器模块。
- **bash 工具**: 模型可见的 shell 工具，参数与输出契约沿用宿主 `bash` 工具。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Windows 简洁模式新会话的模型可见工具恰为 16 个；引擎正常时 `bash` 出现 1 次、`pwsh` 0 次，引擎失败时 `pwsh` 1 次、`bash` 0 次。
- **SC-002**: Windows 简洁模式中 `bash` 执行 POSIX 命令的成功率为 100%（测试集覆盖变量、管道、重定向、`grep`、`sed`、退出码、子 shell）。
- **SC-003**: 在 `workspace-write` 下，工作区外写入被拒绝的比例为 100%，拒绝结果带沙箱标记；在 `danger-full-access` 下同一写入成功。
- **SC-004**: `bash` 的后台任务与长输出用例全部通过，输出可经 `job_output` 或 spill 路径取回。
- **SC-005**: 非 Windows 的简洁模式工具面与改动前逐项一致，`pwsh` 出现 0 次。
- **SC-006**: 隔离 profile 中安装本包后，简洁模式预设健康状态为可用，`bash` 首次调用无需额外安装步骤即成功。
- **SC-007**: 引擎不可用时，会话仍可新建并保留 `pwsh`，日志 warning 包含引擎路径与失败原因，用户无需阅读源码即可判断下一步。

## Assumptions

- 目标平台为 Windows 10/11 x64；非 Windows 平台继续使用宿主 shell。
- 宿主版本与 `@deepseek-ai/dsh-agent` 对齐的 DSH 版本支持当前 preset 声明与 dsh-bash-native 0.3.8。
- 用户通过 DSH 插件管理器安装本包；安装环境允许下载 npm 依赖。
- 用户接受本包安装体积增加约 51 MB（rubash 引擎与工具链）。
- 引擎校验结果在进程启动或预设注册时确定；修复引擎后需要重启宿主才能切换回 `bash`。
- 现有简洁模式的 16 工具清单、`read` 300 行上限与两段行为提示词保持不变。