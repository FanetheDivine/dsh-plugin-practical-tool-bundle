/**
 * 「性能优化」前端分包：
 * 关闭宿主左右侧边栏展开与收起时的宽度、抽屉位移、遮罩、停靠滑动及内容渐显（`wide-in`）动画；
 * 为宿主终端标签页类型补上 `keepMounted`，切换标签页与会话时保留终端实例与连接。
 */
import type { Context } from '@deepseek-ai/cordis';

/** 注入性能优化样式的 `<style>` 元素 id。 */
export const PERF_OPTIMIZATION_STYLE_ID = 'dsh-perf-optimization-style';

/** 宿主终端标签页的 kind。 */
export const TERMINAL_TAB_KIND = 'terminal';

/** 样式来源标记，便于排查定位。 */
const CSS_OWNER = 'dsh-plugin-practical-tool-bundle: perf optimization';

/** 日志前缀。 */
const LOG_PREFIX = '[dsh-plugin-practical-tool-bundle] perf-optimization:';

/** 仅禁用宿主左右侧边栏开关期间的过渡与渐显动画，不影响按钮悬停与非侧栏组件动效。 */
export const PERF_OPTIMIZATION_CSS = [
  'div:has(> [data-rightbar-col])[data-animating],',
  'div:has(> [data-rightbar-col])[data-animating] > [data-side],',
  'div:has(> [data-rightbar-col])[data-sidebar-drawer] > [data-sidebar-mask],',
  'div:has(> [data-rightbar-col])[data-sidebar-drawer] > div:has([data-sidebar-toggle]),',
  '[data-sidebar-animating],',
  'div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="fading"] > *,',
  '[data-sidebar-right-panel] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {',
  '  transition: none !important;',
  '}',
  'div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="wide"],',
  'div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="railIn"] * {',
  '  animation: none !important;',
  '}',
].join('\n');

/** 宿主终端标签页定义的最小视图。 */
export interface TerminalTabDefinitionLike {
  keepMounted?: boolean;
}

/** 宿主 `sidebarRightTabs` 注册表的最小视图。 */
export interface SidebarRightTabsLike {
  get(kind: string): TerminalTabDefinitionLike | undefined;
  subscribe(listener: () => void): (() => void) | undefined;
}

/** 判断值是否具备注册表所需的 `get` 与 `subscribe`。 */
function isSidebarRightTabsLike(value: unknown): value is SidebarRightTabsLike {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.get === 'function' && typeof candidate.subscribe === 'function';
}

/** 输出一条性能优化警告。 */
function warnPerf(message: string): void {
  console.warn(`${LOG_PREFIX} ${message}`);
}

/**
 * 为终端标签页定义写入 `keepMounted: true`，并订阅后续注册补写。
 * 返回恢复函数：取消订阅并把修改过的定义恢复为原属性描述符。
 * @param registry - 宿主 `sidebarRightTabs` 注册表，缺失或接口不兼容时跳过并告警。
 * @param warn - 警告输出函数，默认写控制台。
 */
export function retainTerminalTabs(
  registry: unknown,
  warn: (message: string) => void = warnPerf,
): () => void {
  if (!isSidebarRightTabsLike(registry)) {
    warn('sidebarRightTabs unavailable; terminal tab retention skipped');
    return () => undefined;
  }

  /** 已修改的定义及其原属性描述符；`undefined` 表示原先没有自有属性。 */
  const patched = new Map<object, PropertyDescriptor | undefined>();
  let missingWarned = false;
  let unsubscribed = false;

  const patchCurrent = (): void => {
    let definition: unknown;
    try {
      definition = registry.get(TERMINAL_TAB_KIND);
    } catch (error) {
      warn(
        `terminal tab definition lookup failed; terminal tab retention skipped: ${String(error)}`,
      );
      return;
    }
    if (definition === undefined || definition === null) {
      if (!missingWarned) {
        missingWarned = true;
        warn('terminal tab type is not registered; terminal tab retention skipped');
      }
      return;
    }
    if (typeof definition !== 'object') {
      warn('terminal tab definition is not an object; terminal tab retention skipped');
      return;
    }
    if (patched.has(definition)) return;
    const target = definition as TerminalTabDefinitionLike;
    if (target.keepMounted === true) return;

    const descriptor = Object.getOwnPropertyDescriptor(target, 'keepMounted');
    if (descriptor === undefined && !Object.isExtensible(target)) {
      warn('terminal tab definition is not extensible; terminal tab retention skipped');
      return;
    }
    if (
      descriptor !== undefined &&
      descriptor.configurable === false &&
      descriptor.writable !== true
    ) {
      warn('terminal tab definition is not modifiable; terminal tab retention skipped');
      return;
    }
    try {
      Object.defineProperty(
        target,
        'keepMounted',
        descriptor === undefined
          ? { value: true, configurable: true, enumerable: true, writable: true }
          : { ...descriptor, value: true },
      );
    } catch (error) {
      warn(
        `terminal tab definition could not be modified; terminal tab retention skipped: ${String(error)}`,
      );
      return;
    }
    patched.set(target, descriptor);
  };

  let unsubscribe: (() => void) | undefined;
  try {
    const result = registry.subscribe(patchCurrent);
    if (typeof result === 'function') unsubscribe = result;
  } catch (error) {
    warn(`terminal tab registry subscription failed: ${String(error)}`);
  }
  patchCurrent();

  return () => {
    if (unsubscribed) return;
    unsubscribed = true;
    if (unsubscribe !== undefined) {
      try {
        unsubscribe();
      } catch (error) {
        warn(`terminal tab registry unsubscribe failed: ${String(error)}`);
      }
      unsubscribe = undefined;
    }
    for (const [definition, descriptor] of patched) {
      try {
        if (descriptor === undefined) {
          if (!Reflect.deleteProperty(definition, 'keepMounted')) {
            warn('terminal tab definition could not restore keepMounted');
          }
        } else {
          Object.defineProperty(definition, 'keepMounted', descriptor);
        }
      } catch (error) {
        warn(`terminal tab definition could not restore keepMounted: ${String(error)}`);
      }
    }
    patched.clear();
  };
}

/**
 * 通过可选宿主服务注入终端标签页保留逻辑。
 * @param ctx - 性能优化子插件上下文。
 */
function installTerminalRetention(ctx: Context): void {
  const inject = (
    ctx as unknown as { inject?: (services: string[], callback: (subCtx: Context) => void) => void }
  ).inject;
  if (typeof inject !== 'function') {
    const registry = (ctx as unknown as { sidebarRightTabs?: unknown }).sidebarRightTabs;
    if (registry !== undefined) {
      ctx.effect(
        () => retainTerminalTabs(registry),
        'dsh-plugin-practical-tool-bundle: terminal tab retention',
      );
    }
    return;
  }
  ctx.inject(['sidebarRightTabs' as never], (subCtx) => {
    const registry = (subCtx as unknown as { sidebarRightTabs?: unknown }).sidebarRightTabs;
    subCtx.effect(
      () => retainTerminalTabs(registry),
      'dsh-plugin-practical-tool-bundle: terminal tab retention',
    );
  });
}

/**
 * 挂载侧栏过渡与渐显动画禁用样式，在子插件停用或卸载时自动清理。
 * @param ctx - 子插件上下文。
 */
export function installDisableTransitions(ctx: Context): void {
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

/**
 * 挂载终端标签页保持连接逻辑，在子插件停用或卸载时自动恢复原定义。
 * @param ctx - 子插件上下文。
 */
export function installKeepTerminalMounted(ctx: Context): void {
  installTerminalRetention(ctx);
}
