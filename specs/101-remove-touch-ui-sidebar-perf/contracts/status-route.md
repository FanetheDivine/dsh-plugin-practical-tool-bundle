# Contract: 状态路由与已移除路由

## `GET /api/dsh-practical-tools/status`

- **提供行**：根行 `dsh-plugin-practical-tool-bundle`
- **认证**：位于宿主 `/api` 认证围栏内
- **响应头**：`content-type: application/json; charset=utf-8`、`cache-control: no-store`

### 响应体（`200 OK`）

```json
{
  "ok": true,
  "rows": {
    "sweeper": true,
    "reasoningReset": true,
    "claudeSkills": true,
    "restart": true,
    "officialFeatures": true,
    "agentOptimization": true,
    "sidebarFileTools": true,
    "perfOptimization": true
  }
}
```

- 不再包含 `mobile` 键。
- 宿主 `loader` 不可用时，上述 8 个键均为 `null`。

## `GET /api/dsh-practical-tools/mobile.css`（已移除）

- **状态码**：`404 Not Found`（不再由本插件注册该路由）。
