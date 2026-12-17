# 插件清单契约：宿主兼容性声明

## 消费方

DSH 插件管理器与 `@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility` 在安装、启用与启动阶段读取插件 `package.json`。

## 提供方声明

```json
{
  "engines": {
    "node": ">=24.9.0"
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "~4.2.0",
    "@deepseek-ai/dsh-home-paths": ">=0.3.0-rc.2",
    "@deepseek-ai/dsh-llm": ">=0.3.0-rc.2",
    "@deepseek-ai/dsh-session": ">=0.3.0-rc.2",
    "@deepseek-ai/dsh-session-store": ">=0.3.0-rc.2",
    "@deepseek-ai/dsh-skill": ">=0.3.0-rc.2"
  }
}
```

## 宿主判断规则

1. `engines.dsh` 不存在时，检查 `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-*` 的 `peerDependencies`。
2. 每个范围通过 `semver.satisfies(宿主版本, 范围, { includePrerelease: true })` 判断。
3. 其他包名前缀的 `peerDependencies` 不参与兼容性判断。
4. 任一范围不满足时输出 `incompatible-version`，拒绝加载并提示卸载重装或授予精确版本豁免。

## 版本行为

| 宿主版本 | `0.3.0-rc.2` | `>=0.3.0-rc.2` |
| --- | --- | --- |
| `0.3.0-rc.1` | 不匹配 | 不匹配 |
| `0.3.0-rc.2` | 匹配 | 匹配 |
| `0.3.0-rc.3` | 不匹配 | 匹配 |
| `0.3.0` | 不匹配 | 匹配 |
