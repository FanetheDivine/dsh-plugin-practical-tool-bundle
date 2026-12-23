/**
 * 行标识与路由常量。宿主与前端共用同一份字符串，避免两侧写错。
 */

/** 包名，也是根行的 id、前端产物的注册 id。 */
export const PLUGIN_NAME = 'dsh-plugin-practical-tool-bundle';

/** 本包全部 HTTP 路由的前缀。 */
export const API_BASE = '/api/dsh-practical-tools';

/** 根行提供的状态路由。 */
export const STATUS_PATH = `${API_BASE}/status`;

/** Agent优化行提供的探针路由。 */
export const AGENT_OPTIMIZATION_PROBE_PATH = `${API_BASE}/agent-optimization/probe`;

/** 清理会话路由。 */
export const SWEEP_PATH = `${API_BASE}/sweep`;

/** 重启行的路由。 */
export const RESTART_INFO_PATH = `${API_BASE}/restart/info`;
export const RESTART_ACTION_PATH = `${API_BASE}/restart`;

/** 手机样式表路由。 */
export const MOBILE_CSS_PATH = `${API_BASE}/mobile.css`;

/** 官方功能管理路由：读取受管官方宿主行状态，或切换其中一个。 */
export const OFFICIAL_FEATURES_PATH = `${API_BASE}/official-features`;

/** 压缩参数配置路由：读取或更新上下文压缩阈值参数。 */
export const COMPACTION_CONFIG_PATH = `${API_BASE}/compaction-config`;

/** 侧栏能力增强文件读写路由：读取全量文本或手动保存。 */
export const SIDEBAR_FILE_TOOLS_FILE_PATH = `${API_BASE}/sidebar-file-tools/file`;

/** 侧栏能力增强文件操作路由前缀。 */
export const SIDEBAR_FILE_TOOLS_OPS_PREFIX = `${API_BASE}/sidebar-file-tools/ops`;

/** 侧栏能力增强文件操作子路由。 */
export const SIDEBAR_FILE_TOOLS_OPS_PATHS = {
  rename: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/rename`,
  create: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/create`,
  delete: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/delete`,
  resolve: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/resolve`,
  list: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/list`,
  search: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/search`,
  clipboard: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/clipboard`,
  paste: `${SIDEBAR_FILE_TOOLS_OPS_PREFIX}/paste`,
} as const;

/** profile 中各行的 id，与 cordis.patch.yml 一致。 */
export const ROW_IDS = {
  root: PLUGIN_NAME,
  sweeper: 'session-sweeper',
  reasoningReset: 'reasoning-reset',
  claudeSkills: 'claude-skills',
  restart: 'restart-button',
  mobile: 'mobile-touch-ui',
  officialFeatures: 'official-features',
  agentOptimization: 'agent-optimization',
  sidebarFileTools: 'sidebar-file-tools',
  perfOptimization: 'perf-optimization',
} as const;

/** 状态路由回答中使用的行名。 */
export type RowName =
  | 'sweeper'
  | 'reasoningReset'
  | 'claudeSkills'
  | 'restart'
  | 'mobile'
  | 'officialFeatures'
  | 'agentOptimization'
  | 'sidebarFileTools'
  | 'perfOptimization';

/** 行名到 profile 行 id 的映射。 */
export const ROW_NAME_TO_ID: Readonly<Record<RowName, string>> = {
  sweeper: ROW_IDS.sweeper,
  reasoningReset: ROW_IDS.reasoningReset,
  claudeSkills: ROW_IDS.claudeSkills,
  restart: ROW_IDS.restart,
  mobile: ROW_IDS.mobile,
  officialFeatures: ROW_IDS.officialFeatures,
  agentOptimization: ROW_IDS.agentOptimization,
  sidebarFileTools: ROW_IDS.sidebarFileTools,
  perfOptimization: ROW_IDS.perfOptimization,
};
