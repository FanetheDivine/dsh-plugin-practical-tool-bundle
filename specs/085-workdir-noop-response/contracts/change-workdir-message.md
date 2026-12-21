# Contract: change_workdir 返回消息

**Feature**: `fix/085-workdir-noop-response` | **Date**: 2026-12-21

## 返回载荷

```ts
{
  message: string,
  cwd: string,
  workspace: string,
}
```

`render` 返回 `[{ type: 'text', text: value.message }]`。

## 消息规则

| 调用结果 | `message` |
| --- | --- |
| 解析目标等于调用前当前工作目录 | `You are still in ${cwd}. The workspace root is ${workspace}.` |
| 解析目标为工作区根目录且与当前目录不同 | `Working directory reset to workspace root` |
| 解析目标为其他工作区子目录且与当前目录不同 | `Working directory changed` |

## 不变约束

- 参数名仍为 `path`，省略或空串仍复位至工作区根目录。
- 输出字段仍为 `message`、`cwd`、`workspace`。
- 错误码与错误消息保持不变。
- 无变化调用不产生重复目录变更事件或通知。
