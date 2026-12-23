# Changelog

## Unreleased

- **简洁模式**: `codex:communication` 系统提示词补充 Windows 文件链接路径规范，明确要求盘符绝对路径省略前导 `/`（示例 `C:/path#L10`，禁止 `/C:/path`），修复 Windows 下模型输出 `/D:/...` 无效文件链接路径的问题。
