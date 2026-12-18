# Quickstart: 编辑态注释快捷键在桌面端生效

## 自动化验证

在仓库根目录运行：

```sh
pnpm install
pnpm format
pnpm check
pnpm build
```

预期结果：

- `tests/client-editor-shortcut-host.test.ts` 全部通过，覆盖编辑器桥接注册/注销与宿主 `shortcuts.open` 命令包装/还原。
- 类型检查、Biome lint、全部 code 与 dist 测试通过。
- 构建生成 `dist/index.mjs`、`dist/client.js` 与按需分包。

## 本地单功能测试插件

在仓库根目录构建后，将运行产物复制到仓库外的本地目录 `<local-plugin-dir>`，保留 `package.json`、`dist`、`rows`、`locale`、`assets`、`icon.svg` 与 `README.md`，并用下列内容替换该目录的 `cordis.patch.yml`（仅根行与文件增强行）：

```yaml
- insert:
    - id: dsh-plugin-practical-tool-bundle
      name: dsh-plugin-practical-tool-bundle
    - id: sidebar-file-tools
      name: dsh-plugin-practical-tool-bundle/sidebar-file-tools
      config:
        fontSize: 16
```

当前 desktop profile 由 DSH Desktop 独占管理，`dsh plugin --profile desktop ...` 会被 CLI 拒绝。使用 DSH Desktop 安装目录 `resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs` 自带的 pnpm，在 `<desktop-profile-dir>` 执行：

```sh
node <bundled-pnpm> --dir <desktop-profile-dir> add <local-plugin-dir> --offline
```

在当前 desktop profile 的 `cordis.patch.yml` 中移除 `sidebar-file-tools` 行的 `disabled: true`，保留原有 `config.fontSize`，重启 DSH 桌面端后验证。

## 桌面端手工验收

1. 打开一个可编辑代码文件（如 `.ts` 或 `.py`），聚焦代码编辑区。
2. 分别按下 `Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/` 与 `Ctrl/Cmd+/`：当前行或选区切换注释，不出现「快捷键」弹窗。
3. 在中文输入法等使 `Ctrl+?` 表现为 `Ctrl+/` 的环境中重复步骤 2：仍切换注释且不出现「快捷键」弹窗。
4. 在编辑区外（文件树、对话输入框、设置页）按下 `Ctrl/Cmd+/`：宿主「快捷键」速查仍按原有行为打开或关闭。
5. 打开只读 Diff 左侧面板与纯文本文件编辑区，按下注释快捷键：内容保持不变且不出现「快捷键」弹窗。
6. 在编辑器内查找面板输入框中按下 `Ctrl/Cmd+/`：不切换注释，宿主快捷键行为不变。
7. 停用「右侧文件栏增强」行或卸载本地测试插件后，按 `Ctrl/Cmd+/` 恢复宿主默认行为。
