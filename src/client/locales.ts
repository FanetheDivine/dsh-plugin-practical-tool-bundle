/**
 * 前端字典与命名空间：清理会话、重启按钮与官方功能开关的全部文案。
 * 导出 NS、zh、en；中文字典是键集事实源。
 */

/** 前端字典命名空间，与插件名一致。 */
export const NS = 'dsh-plugin-practical-tool-bundle';

/** 中文字典。 */
export const zh = {
  'action.label': '清理会话',
  'panel.title': '清理会话',
  'scope.all': '全部会话',
  count: '未置顶 {unpinned} 个 · 已归档 {archived} 个',
  'count.waiting': '正在读取会话…',
  run: '清理',
  runConfirm: '再点一次确认',
  busy: '清理中…',
  close: '关闭',
  hint: '未置顶的会话会被归档，已归档的会话会被永久删除。运行中和打开着的会话会跳过。删除后无法恢复。',
  'result.archived': '已归档 {n} 个',
  'result.deleted': '已删除 {n} 个',
  'result.skipped': '跳过 {n} 个打开中的会话',
  'result.deferred': '{n} 个将在重启后删除',
  'result.failed': '{n} 个失败',
  'result.error': '清理失败，请稍后重试',
  'result.empty': '没有需要清理的会话',
  'result.notReady': '会话还在加载，请稍后再试',
  'restart.label': '重启 DSH',
  'restart.confirmTitle': '重启 DSH？',
  'restart.confirmText': '进行中的对话会中断。服务恢复后页面自动刷新。',
  'restart.cancel': '取消',
  'restart.ok': '重启',
  'restart.restarting': '正在重启…',
  'restart.restartingHint': '服务恢复后页面自动刷新，请保持此页打开。',
  'restart.slowTitle': '重启比平时慢',
  'restart.slowText': '已等待 {seconds} 秒。页面会继续等待，也可以手动刷新。',
  'restart.elapsed': '已等待 {seconds} 秒',
  'restart.reload': '刷新页面',
  'restart.failedTitle': '重启失败',
  'restart.close': '关闭',
  'restart.retry': '重试',
  'restart.log': '日志：{path}',
  'restart.error.duplicate': '已经在重启中。',
  'restart.error.helper': '无法启动重启程序。',
  'restart.error.unknown': '重启请求失败，请稍后重试。',
  'restart.desktopLabel': '重启应用',
  'restart.desktopConfirmTitle': '重启 DeepSeek Harness？',
  'restart.desktopConfirmText': '应用会关闭并自动重新打开。进行中的对话会中断。',
  'restart.desktopRestarting': '正在重启应用…',
  'restart.desktopRestartingHint': '应用会自动重新打开，请不要手动结束进程。',
  'restart.desktopSlowTitle': '应用还没有重新打开',
  'restart.desktopSlowText':
    '已等待 {seconds} 秒。窗口没有出现时，请从开始菜单打开 DeepSeek Harness。',
  'restart.desktopStale': '重启按钮在下次启动后可用。请先手动退出并重新打开应用。',
  'officialFeatures.title': '官方功能开关',
  'officialFeatures.hint':
    '通过修改当前 profile 的 cordis.patch.yml 持久禁用宿主行，只管理直接引入 DSH 的行，不改写预设声明。停用本插件行后，已写入 profile 的禁用配置保留。',
  'officialFeatures.summary': '写入 profile 逐项开关六项官方宿主功能',
  'officialFeatures.loading': '正在读取…',
  'officialFeatures.loadFailed': '读取功能状态失败',
  'officialFeatures.busy': '正在写入 profile 并生效…',
  'officialFeatures.retry': '重试',
  'officialFeatures.readOnly': '当前运行环境不支持写入 profile，仅可查看行状态。',
  'officialFeatures.restartRequired': '已写入 profile 配置，重启 DSH 后生效。',
  'officialFeatures.disabledHeading': '当前已禁用的受管宿主行',
  'officialFeatures.disabledNone': '当前没有被禁用的受管宿主行。',
  'officialFeatures.rowsLabel': '对应宿主行',
  'officialFeatures.changePrefix': '变更内容：',
  'officialFeatures.limitPrefix': '范围说明：',
  'officialFeatures.rowStatus.active': '运行中',
  'officialFeatures.rowStatus.disabled': '已禁用',
  'officialFeatures.rowStatus.conditionalOff': '环境未启用',
  'officialFeatures.rowStatus.missing': '未安装',
  'officialFeatures.error.unavailable': '切换失败：当前环境不支持修改该功能。',
  'officialFeatures.error.apply': '切换失败：DSH 没有接受这次 profile 更改。',
  'officialFeatures.error.unknown': '切换失败，请稍后重试。',
  'officialFeatures.feature.schedule': '自动化任务',
  'officialFeatures.feature.plan': '计划界面',
  'officialFeatures.feature.present': '交付文件引用',
  'officialFeatures.feature.harnessDevContext': 'DSH 开发上下文',
  'officialFeatures.feature.mcpResources': 'MCP 资源工具',
  'officialFeatures.feature.workspaceDependencies': '内置运行环境路径',
  'officialFeatures.change.schedule':
    '停用定时任务服务与任务页面；因服务下线，各预设中的 4 个 schedule_* 工具与提示词一并失效。',
  'officialFeatures.limit.schedule': '已有定时任务数据保留，重新开启后恢复运行。',
  'officialFeatures.change.plan': '隐藏输入框的计划模式界面入口。',
  'officialFeatures.limit.plan':
    '改不了 standard、ptc、cordis 预设内置的 /plan 命令与 exit_plan_mode 工具。',
  'officialFeatures.change.present': '停止向系统提示词注入交付文件链接引用说明。',
  'officialFeatures.limit.present':
    '保留变更文件卡片；改不了 standard、ptc、cordis 预设内置的 present 工具。',
  'officialFeatures.change.harnessDevContext':
    '停止向系统提示词与运行时上下文注入 DSH 源码路径及 Web GUI / HMR 说明。',
  'officialFeatures.limit.harnessDevContext':
    '不影响普通项目开发，仅关闭扩展 DSH 自身源码时的自动上下文提示。',
  'officialFeatures.change.mcpResources':
    '隐藏 list_mcp_resources、list_mcp_resource_templates、read_mcp_resource 三个工具及提示词段。',
  'officialFeatures.limit.mcpResources': '不影响已配置的 MCP Server 管理与普通 MCP Tools 调用。',
  'officialFeatures.change.workspaceDependencies':
    '在 Desktop 环境下隐藏 load_workspace_dependencies 工具。',
  'officialFeatures.limit.workspaceDependencies':
    '仅在 Desktop 且内置运行环境可用时启用；非 Desktop 环境默认未启用。',
} as const;

/** 英文字典，键集与中文一致。 */
export const en: Record<PracticalToolKey, string> = {
  'action.label': 'Sweep sessions',
  'panel.title': 'Sweep sessions',
  'scope.all': 'All sessions',
  count: '{unpinned} unpinned · {archived} archived',
  'count.waiting': 'Loading sessions…',
  run: 'Sweep',
  runConfirm: 'Click again to confirm',
  busy: 'Sweeping…',
  close: 'Close',
  hint: 'Unpinned sessions are archived and archived sessions are permanently deleted. Running and open sessions are skipped. Deleted sessions cannot be restored.',
  'result.archived': 'Archived {n}',
  'result.deleted': 'Deleted {n}',
  'result.skipped': 'Skipped {n} open',
  'result.deferred': '{n} deleted after restart',
  'result.failed': '{n} failed',
  'result.error': 'Sweep failed. Try again later.',
  'result.empty': 'Nothing to sweep',
  'result.notReady': 'Sessions are still loading. Try again in a moment.',
  'restart.label': 'Restart DSH',
  'restart.confirmTitle': 'Restart DSH?',
  'restart.confirmText':
    'Running conversations will stop. The page reloads when the service is back.',
  'restart.cancel': 'Cancel',
  'restart.ok': 'Restart',
  'restart.restarting': 'Restarting…',
  'restart.restartingHint': 'The page reloads when the service is back. Keep this page open.',
  'restart.slowTitle': 'Restart is taking longer',
  'restart.slowText': 'Waited {seconds}s. The page keeps waiting, or you can reload now.',
  'restart.elapsed': 'Waited {seconds}s',
  'restart.reload': 'Reload page',
  'restart.failedTitle': 'Restart failed',
  'restart.close': 'Close',
  'restart.retry': 'Retry',
  'restart.log': 'Log: {path}',
  'restart.error.duplicate': 'A restart is already in progress.',
  'restart.error.helper': "Couldn't start the restart helper.",
  'restart.error.unknown': 'The restart request failed. Try again later.',
  'restart.desktopLabel': 'Restart app',
  'restart.desktopConfirmTitle': 'Restart DeepSeek Harness?',
  'restart.desktopConfirmText': 'The app closes and opens again. Running conversations will stop.',
  'restart.desktopRestarting': 'Restarting the app…',
  'restart.desktopRestartingHint': "The app opens again by itself. Don't end the process manually.",
  'restart.desktopSlowTitle': "The app hasn't reopened yet",
  'restart.desktopSlowText':
    "Waited {seconds}s. If the window doesn't appear, open DeepSeek Harness from the Start menu.",
  'restart.desktopStale':
    'The restart button works after the next launch. Quit and reopen the app once.',
  'officialFeatures.title': 'Official feature switches',
  'officialFeatures.hint':
    'Writes disabled host rows directly into this profile’s cordis.patch.yml without modifying preset declarations. Saved disables remain active even if this row is turned off.',
  'officialFeatures.summary': 'Turn six official host features on or off in profile config',
  'officialFeatures.loading': 'Loading…',
  'officialFeatures.loadFailed': "Couldn't load feature status",
  'officialFeatures.busy': 'Saving to profile…',
  'officialFeatures.retry': 'Retry',
  'officialFeatures.readOnly': 'This host does not expose profile management; status is read-only.',
  'officialFeatures.restartRequired':
    'Saved to profile. Restart DSH for the change to take effect.',
  'officialFeatures.disabledHeading': 'Currently disabled managed host rows',
  'officialFeatures.disabledNone': 'No managed host rows are disabled.',
  'officialFeatures.rowsLabel': 'Host rows',
  'officialFeatures.changePrefix': 'Changes: ',
  'officialFeatures.limitPrefix': 'Scope note: ',
  'officialFeatures.rowStatus.active': 'Active',
  'officialFeatures.rowStatus.disabled': 'Disabled',
  'officialFeatures.rowStatus.conditionalOff': 'Inactive in env',
  'officialFeatures.rowStatus.missing': 'Missing',
  'officialFeatures.error.unavailable':
    'Switch failed: this feature cannot be changed in the current environment.',
  'officialFeatures.error.apply': "Switch failed: DSH didn't accept the profile change.",
  'officialFeatures.error.unknown': 'Switch failed. Try again later.',
  'officialFeatures.feature.schedule': 'Schedule',
  'officialFeatures.feature.plan': 'Plan UI',
  'officialFeatures.feature.present': 'Deliverable file references',
  'officialFeatures.feature.harnessDevContext': 'DSH dev context',
  'officialFeatures.feature.mcpResources': 'MCP resource tools',
  'officialFeatures.feature.workspaceDependencies': 'Bundled runtime paths',
  'officialFeatures.change.schedule':
    'Disables the Schedule service and page; all four schedule_* tools and prompts stop registering across presets.',
  'officialFeatures.limit.schedule':
    'Existing scheduled tasks stay stored and resume when re-enabled.',
  'officialFeatures.change.plan': 'Hides the composer plan-mode UI control.',
  'officialFeatures.limit.plan':
    'Does not remove /plan or exit_plan_mode tools built into the standard, ptc, and cordis presets.',
  'officialFeatures.change.present':
    'Stops injecting deliverable file-reference guidance into the system prompt.',
  'officialFeatures.limit.present':
    'Keeps changed-file cards and does not remove the present tool built into the standard, ptc, and cordis presets.',
  'officialFeatures.change.harnessDevContext':
    'Stops injecting DSH source-checkout and Web GUI/HMR guidance into the system prompt and runtime context.',
  'officialFeatures.limit.harnessDevContext':
    'Only affects automatic self-hosting context when extending DSH itself.',
  'officialFeatures.change.mcpResources':
    'Hides list_mcp_resources, list_mcp_resource_templates, read_mcp_resource, and their prompt section.',
  'officialFeatures.limit.mcpResources':
    'Does not affect configured MCP servers or ordinary MCP tool calls.',
  'officialFeatures.change.workspaceDependencies':
    'Hides load_workspace_dependencies in Desktop environments.',
  'officialFeatures.limit.workspaceDependencies':
    'Only active on Desktop with a bundled runtime; inactive by default elsewhere.',
};

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 本插件前端文案，键集取自中文字典。 */
    'dsh-plugin-practical-tool-bundle': PracticalToolKey;
  }
}

/** 本插件前端可用的字典键。 */
export type PracticalToolKey = keyof typeof zh;
