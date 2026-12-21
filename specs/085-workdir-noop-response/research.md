# Research: change_workdir 无变化提示

**Feature**: `fix/085-workdir-noop-response` | **Date**: 2026-12-21

## Decision: 当前目录规范路径的来源

- **Decision**: 在 `resolveWorkspaceTarget` 中调用既有 `resolveRelativeBase` 得到当前工作目录的规范路径，并作为 `currentPath` 返回；相对路径解析继续复用同一结果。
- **Rationale**: `resolveRelativeBase` 已通过 `realpath` 或宿主 `ctx.fs` 规范化当前目录，并在目录无效或越出工作区时回退工作区根目录，能正确处理符号链接、Windows 大小写与尾部路径分隔符；复用它不增加额外探测。
- **Alternatives considered**:
  - 直接比较 `targetPath` 与 `workingDirectory.get(session)` 原始字符串：会被符号链接、斜杠风格、大小写和尾部分隔符差异误判。
  - 比较 `workingDirectory.set()` 返回值与目标路径：两者在成功后恒等，无法区分调用前是否已在该目录。

## Decision: 文案选择优先级

- **Decision**: 在工具执行器中按 `targetPath === currentPath`、`targetPath === workspacePath`、其他三档依次选择无变化、复位与变更文案。
- **Rationale**: 目标等于当前目录时不论其是否为工作区根目录，都应返回无变化提示；只有实际移动后才按移动结果区分复位与普通变更。
- **Alternatives considered**:
  - 仅在 `rawPath` 为 `"."` 时返回无变化提示：无法覆盖等价绝对路径与根目录省略复位调用。
  - 先判断工作区根目录再判断无变化：当前已在根目录时仍会返回复位文案，与用户确认的范围冲突。

## Decision: 测试组织

- **Decision**: 在 `tests/change-workdir.test.ts` 中更新既有 `"."` 与根目录重复调用断言，并补充子目录绝对路径等价调用与根目录 `"."` 用例。
- **Rationale**: 现有测试已覆盖真实临时目录、越界与模拟宿主事件记录，可直接复用并保持确定性。
- **Alternatives considered**:
  - 新增独立测试文件：同一工具行为分散在两个文件，增加维护成本。
