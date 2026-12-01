/**
 * 官方功能清单：六项直接引入 DSH 宿主层的安全功能及其对应的宿主行 id。
 * 不改写任何预设子行；条件停用行（如 workspace-dependencies）标记 `conditional: true` 防止误写 `disabled: false`。
 */

/** 面板中的功能顺序，也是路由里的键序。 */
export const FEATURE_IDS = [
  'schedule',
  'plan',
  'present',
  'harnessDevContext',
  'mcpResources',
  'workspaceDependencies',
] as const;

/** 一个受管官方功能标识。 */
export type FeatureId = (typeof FEATURE_IDS)[number];

/** 一个功能的声明式定义。 */
export interface FeatureSpec {
  /** 功能标识，同时是路由与字典键后缀。 */
  readonly id: FeatureId;
  /** 直接引入 DSH 的受管宿主行 id 列表，按完整 id 或组路径末段匹配。 */
  readonly hostRows: readonly string[];
  /** 是否在部分环境下由 bundle 层通过 `!!js` 条件停用。 */
  readonly conditional?: boolean;
}

/**
 * 六项经实机验证安全的官方宿主行功能清单。
 * 后续增删官方宿主行开关只需调整此声明表与前端字典。
 */
export const FEATURES: readonly FeatureSpec[] = [
  {
    id: 'schedule',
    hostRows: ['schedule', 'ui-schedule'],
  },
  {
    id: 'plan',
    hostRows: ['ui-plan'],
  },
  {
    id: 'present',
    hostRows: ['deliverable-file-references'],
  },
  {
    id: 'harnessDevContext',
    hostRows: ['harness-dev-context'],
  },
  {
    id: 'mcpResources',
    hostRows: ['mcp-resources'],
  },
  {
    id: 'workspaceDependencies',
    hostRows: ['workspace-dependencies'],
    conditional: true,
  },
];

/** 按标识取功能定义。 */
export function featureOf(id: string): FeatureSpec | undefined {
  return FEATURES.find((feature) => feature.id === id);
}

/** 判断值是否是已知功能标识。 */
export function isFeatureId(value: unknown): value is FeatureId {
  return typeof value === 'string' && FEATURE_IDS.includes(value as FeatureId);
}
