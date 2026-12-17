/**
 * 「性能优化」前端分包：
 * 禁用宿主包含右侧栏轨道的布局容器在 `[data-animating]` 期间的宽度过渡动画，减少全页重排。
 */
import type { Context } from '@deepseek-ai/cordis';

/** 注入性能优化样式的 `<style>` 元素 id。 */
export const PERF_OPTIMIZATION_STYLE_ID = 'dsh-perf-optimization-style';

/** 样式来源标记，便于排查定位。 */
const CSS_OWNER = 'dsh-plugin-practical-tool-bundle: perf optimization';

/** 仅禁用含右侧栏轨道容器的动画过渡，不影响其他组件动效。 */
export const PERF_OPTIMIZATION_CSS = [
  'div:has(> [data-rightbar-col])[data-animating] {',
  '  transition: none !important;',
  '}',
].join('\n');

/**
 * 挂载性能优化样式，在子插件停用或卸载时自动清理。
 * @param ctx - 子插件上下文。
 */
export function installPerfOptimization(ctx: Context): void {
  ctx.effect(() => {
    if (typeof document === 'undefined' || document.head === null) return () => undefined;
    let style = document.getElementById(PERF_OPTIMIZATION_STYLE_ID);
    if (style === null) {
      style = document.createElement('style');
      style.setAttribute('id', PERF_OPTIMIZATION_STYLE_ID);
      style.setAttribute('data-plugin-css', CSS_OWNER);
      document.head.appendChild(style);
    }
    style.textContent = PERF_OPTIMIZATION_CSS;
    return () => {
      style.remove();
    };
  }, 'dsh-plugin-practical-tool-bundle: perf optimization style');
}
