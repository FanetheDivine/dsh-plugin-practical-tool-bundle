# Quickstart Validation: Markdown 行引用保留已打开标签页格式

## 1. 单元与全量构建门禁

在当前 worktree 根目录执行：

```sh
pnpm format && pnpm run full-check
```

预期：类型检查、Biome lint、全部源码单元测试（含 `tests/client-sidebar-line-navigation.test.ts`）、构建与产物打包校验退出码均为 0。

## 2. 隔离实机端到端验证（Real-Device: DSH）

按 `.dsh/skills/real-device-test/SKILL.md` 启动四重隔离 DSH GUI 并验证：

1. **未打开 `.md` 标签页点击行号链接**：
   - 确认 `guide.md` 未在右侧栏打开时，点击聊天区 `[guide.md:60](...#L60)`。
   - 确认右侧栏以宿主 Markdown 渲染态打开 `guide.md`（存在 `[data-document-markdown]`），第 60 行对应元素具备 `[data-dsh-sft-md-mark="60"]` 并滚动至 `[data-textpreview-body]` 顶部高亮 2 秒。
2. **已打开处于干净源码态的 `.md` 标签页点击行号链接**：
   - 点击顶栏切换 `guide.md` 到「源码」编辑态，确认挂载 `[data-dsh-sft-editor="true"]`。
   - 点击聊天区 `[guide.md:95](...#L95)`，确认标签页停留在源码编辑态（未切换至宿主渲染态与草稿预览态），CodeMirror 第 95 行滚动至 `.cm-scroller` 顶部并显示 2 秒高亮。
3. **已打开处于未保存源码态的 `.md` 标签页点击行号链接**：
   - 在源码编辑器末尾追加未保存文本，确认存在 `[data-dsh-sft-dirty="true"]`。
   - 点击聊天区 `[guide.md:60](...#L60)`，确认保留未保存内容且停留在源码编辑态，第 60 行滚动至顶部并高亮。
4. **已打开处于草稿渲染预览态的 `.md` 标签页点击行号链接**：
   - 点击顶栏「Markdown」按钮进入草稿渲染预览态（`[data-dsh-sft-draft-preview="true"]`）。
   - 点击聊天区 `[guide.md:95](...#L95)`，确认停留在草稿渲染预览态且 `[data-dsh-sft-draft-preview-body]` 内对应渲染元素滚动至顶部并高亮。
5. **已打开处于宿主渲染态的 `.md` 标签页点击行号链接**：
   - 撤销或保存后切回宿主渲染态，点击聊天区 `[guide.md:60](...#L60)`，确认停留在宿主渲染态并滚顶高亮；切换标签页返回 0 次误闪且控制台 0 报错。
6. **插件文件夹 Tab `.` 开头文件与文件夹颜色对齐宿主 `files` Tab（`I-001`）**：
   - 同时打开宿主原生 `files` Tab 与插件 `dsh-sft-dir-browser` Tab，确认开启显示隐藏项后，两者的目录树与搜索树中 `.` 开头文件与文件夹计算文字颜色一致（主前景色 `--dsw-alias-label-primary`）。
