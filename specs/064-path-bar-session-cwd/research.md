# Research: 路径栏按会话当前工作目录解析跳转

## 宿主会话目录来源

- Decision: 读取顺序为 `sessions.binding(sessionId).session.projections.faceOf('workingDirectory').getSnapshot()`、`sessions.list` 快照的 `projectionsBySession[sessionId].values.workingDirectory`、`byId[sessionId].projectionValues.workingDirectory`、`byId[sessionId].cwd`，空字符串视为未设置。
- Rationale: 宿主 `@deepseek-ai/dsh-api-session-controller` 的 `sessionDirectory`/`selectSessionDirectory` 使用同一顺序；`byId.cwd` 只是会话头部记录的初始项目目录，会话切换工作目录后不再代表当前目录。
- Alternatives Considered: 只在路径栏提交时特殊判断初始目录；会遗漏根目录保护、删除联动与文本引用等其他读取点。

## 读取点替换范围

- Decision: `index.tsx` 的 `readSessionCwd`、`text-quote-jump.ts` 的 `resolveSessionCwd` 与 `dir-browser-tab.tsx` 的 `useSessions` 选择器统一调用 `session-cwd.ts`。
- Rationale: 这些位置都决定会话当前目录或工作区根目录，口径必须一致。
- Alternatives Considered: 保留各文件独立解析；容易再次出现口径漂移。

## 测试策略

- Decision: 直接测试新增读取函数对绑定投影、列表投影、初始 `cwd` 与空值的解析；在路径栏导航场景中验证 session 初始目录为仓库根、当前目录为工作树目录时提交仓库根会打开新的目录浏览 Tab，提交当前工作树目录仍切回原生 `files` Tab。
- Rationale: 覆盖用户报告路径与回归边界，不依赖真实宿主。
- Alternatives Considered: 只做真实宿主验证；缺少可重复的自动化回归。
