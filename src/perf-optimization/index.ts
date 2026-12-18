/**
 * 「性能优化」功能行宿主入口。
 * 本行通过根行状态路由通知浏览器按需装卸性能优化样式，宿主侧无需额外路由。
 */

/** 功能行插件名，与 cordis.patch.yml 一致。 */
export const name = 'dsh-plugin-practical-tool-bundle/perf-optimization';

/** 插件启用钩子，占位以便宿主 loader 记录行激活状态。 */
export function apply(): void {}
