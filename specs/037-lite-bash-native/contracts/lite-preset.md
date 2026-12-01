# 契约：简洁模式预设（lite）

**Feature**: `feat/037-lite-bash-native`

## 1. 预设行

`cordis.patch.yml` 中的行：

```yaml
- id: preset-lite
  name: dsh-plugin-practical-tool-bundle/lite-preset
  config:
    id: lite
    name: 简洁模式
    order: 2
    description: ...
    plugins: [...]
```

- 行为本包模块，`apply` 上设置 `Symbol.for('cordis.group')`。
- `config.plugins` 保持现有 16 工具清单与 `!!js` 节点；模块只在 Windows 就绪时插入 shell 组并停用 `tool-pwsh`。

## 2. 模块导出

| 导出 | 类型 | 契约 |
| --- | --- | --- |
| `name` | string | `lite-preset` |
| `inject` | string[] | `['agentPresets']` |
| `apply` | function | 异步；注册预设并返回清理 |
| `apply[Symbol.for('cordis.group')]` | true | 让 Loader 保留子行 `!!js` |

## 3. 组合输出

### 3.1 Windows 且引擎就绪

- `tool-pwsh` 行 `disabled: true`。
- 在 `tool-pwsh` 原位置插入：

```yaml
- id: lite-bash-shell
  name: cordis:group
  group: true
  isolate:
    shell: true
  config:
    - id: bash-native
      name: dsh-plugin-practical-tool-bundle/lite-bash-executor
      config:
        confine: true
        requireEngineOnLoad: false
    - id: tool-bash
      name: '@deepseek-ai/dsh-tool-bash'
```

- `tool-bash` 顶层行保持原 `disabled: !!js process.platform === 'win32'`。

### 3.2 Windows 且引擎未就绪

- 不插入组。
- `tool-pwsh` 保持原 `disabled: !!js process.platform !== 'win32'`。
- 输出一条 warning。

### 3.3 非 Windows

- 配置原样注册。
- 不探测、不告警。

## 4. 执行器桥接

`package.json`：

```json
"./lite-bash-executor": {
  "types": "./dist/lite-bash-executor.d.ts",
  "import": "./dist/lite-bash-executor.mjs"
}
```

模块内容：`export { default } from 'dsh-bash-native';`

## 5. 探针

```ts
interface EngineProbe {
  ready: boolean;
  enginePath?: string;
  reason?: string;
}
```

- 成功条件：锁记录的 `bytes` 与 `sha256` 匹配，且引擎 `--version` 在 10 秒内以退出码 0 结束并输出非空。
- 失败不抛异常，返回 `reason`。

## 6. 告警

- 文本：`lite: bash engine unavailable, keeping pwsh. <reason> (engine: <path>)`。
- 每次预设注册最多一条。
- 不改变预设健康状态。