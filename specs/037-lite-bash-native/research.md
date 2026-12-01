# Research: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

## R-001 预设注册路径与行解析

**Decision**: 把 `preset-lite` 行改为本包模块，由它在注册前组合行；预设子行通过本包子路径命名第三方执行器。

**Findings**:

- 宿主 `@deepseek-ai/dsh-agent-preset` 0.2.2-rc.5 的 `AgentPreset` 只把配置交给 `ctx.agentPresets.register(config)`；`EntryGroup.key` 让 Loader 保留子行中的 `!!js` 节点，注册表挂载时再求值。
- `@deepseek-ai/dsh-agent-preset-registry` 0.2.2-rc.5 的 `mountPreset` 在 `record.context.baseUrl`（宿主安装基址）下调用 `prepareProfileEntries`，再挂载子行。当前 `preset-lite` 的 `dsh-plugin-practical-tool-bundle/lite-send-message`、`codex-behavior` 就是这样解析的，证明 profile 包名与子路径可用。
- `dsh-bash-native` 不在宿主安装中，直接以包名写进预设行没有解析保证；它的自有预设用绝对 URL 命名执行器。

**Rationale**: 由本包模块注册时组合，可在注册前得到引擎状态，不需要在 YAML 中做包解析或依赖行顺序。

**Alternatives considered**:

- 声明式 `!!js` 条件：表达式需要从宿主基址定位本包依赖并同步探测，解析与求值时机不受本包控制。
- 同时挂 `bash` 与 `pwsh`，运行期 deny 一个：工具 schema 可隐藏，但两个工具插件各自的 `system-prompt` 段仍会进入提示词；需要额外的提示词过滤。
- 复制 bash-native 的完整 shell 组：多出终端与持久 bash 行，超出本次范围。

## R-002 第三方执行器桥接

**Decision**: 新增 `src/lite-bash-executor.ts`，`export { default } from 'dsh-bash-native'`，并注册 `./lite-bash-executor` 导出与 tsdown 入口。

**Rationale**: 预设行只出现本包自己的子路径，解析路径与现有 lite 子行一致；桥接模块从本包依赖树解析 dsh-bash-native，版本由 `dependencies` 锁定。

**Alternatives considered**:

- 预设行直接写 `dsh-bash-native`：依赖包提升位置与 `prepareProfileEntries` 的解析规则不保证。
- 在构建时把执行器打进来：引擎路径由 `import.meta.url` 推导，打包会破坏包根定位。

## R-003 引擎校验标准

**Decision**: 校验 `engine.lock.json.artifact` 的 `bytes` 与 `sha256`，再用 10 秒超时同步执行引擎 `--version`，退出码 0 且输出非空即视为就绪。

**Findings**:

- dsh-bash-native 0.3.8 的 `engine.lock.json` 记录 `artifact.path`、`sha256`、`bytes`；`artifact.js` 用同一记录做打包引擎校验。
- 其 `verify.js` 还执行 `--identity`、版本与行为签名；这些检查由执行器在挂载时完成。本包只需要在注册前决定行，锁哈希加一次启动探针足以区分“缺文件/被篡改/不能运行”。
- 探针在宿主进程启动时运行一次，不在会话沙箱内；不依赖受限令牌下的命名管道。

**Rationale**: 不深度导入 bash-native 内部模块，只依赖锁文件这一稳定契约；启动探针覆盖权限、杀毒隔离与损坏。

**Alternatives considered**:

- 深度导入 `lib/artifact.js`/`lib/verify.js`：绕过包导出，升级漂移面更大。
- 只查文件存在：无法发现篡改或截断。
- 完整复刻行为签名：与执行器重复，且签名可能随版本变化。

## R-004 预设生命周期与热替换

**Decision**: `apply` 中等待 `agentPresets.register`，用 `ctx.effect` 注销；重复 id 时记录 warning 并保留旧注册。

**Findings**:

- 注册表在重复 id 时抛出 `Duplicate agent preset: <id>`，没有替换接口。
- dsh-bash-native 的自有预设对同一错误按升级残留处理，只告警并继续。

**Rationale**: 与宿主升级路径一致；避免热替换把预设从列表移除。

## R-005 平台边界

**Decision**: 只在 `process.platform === 'win32'` 探测与组合；其它平台把原配置原样注册。

**Rationale**: dsh-bash-native 只提供 Windows rubash 引擎；非 Windows 的 lite 继续使用宿主 `bash`，不引入无用行。

## R-006 依赖与体积

**Decision**: `dependencies` 精确 `0.3.8`；安装体积约 51 MB。

**Findings**:

- 已安装 0.3.8 目录实测 51.1 MB：`engine/win32-x64/rubash.exe` 15.4 MB，`toolchain/win32-x64` 约 30 MB。
- 包声明 Windows 引擎与工具链，安装时随依赖一起落盘，无需用户额外步骤。

**Risk**: 非 Windows 用户也会下载该体积；用户已确认接受。

## R-007 提示词与工具面

**Decision**: 引擎就绪时只挂 `tool-bash`，不挂 `tool-pwsh`；失败时相反。

**Findings**:

- `@deepseek-ai/dsh-tool-bash` 与 `dsh-tool-pwsh` 各自注册一句 `system-prompt` 段；同时挂载会让提示词同时描述两种 shell。
- 按状态替换行可以同时保证工具 schema 与提示词一致，模型可见工具恒为 16 个。

## R-008 依赖漂移检测

**Decision**: 单元测试固定 `engine.lock.json` 的键与执行器默认导出；组合测试固定两种状态的完整行清单。

**Rationale**: 升级 dsh-bash-native 或宿主工具包时，测试先于真机暴露结构变化。