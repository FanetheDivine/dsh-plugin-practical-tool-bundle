/**
 * 宿主快捷键桥接：当焦点位于插件代码编辑器正文且宿主 `shortcuts.open` 的有效绑定为注释快捷键时，
 * 接管该命令以切换注释并阻止桌面端宿主弹出快捷键速查，其余场景保持宿主默认行为。
 */
import {
  isPluginEditorContentTarget,
  triggerEditorCommentToggle,
} from './editor-shortcut-bridge.ts';

/** 宿主快捷键上下文最小视图。 */
export interface HostShortcutContextLike {
  readonly target?: Element | null;
  readonly modal?: string | null;
}

/** 宿主快捷键处理结果最小视图。 */
export type HostShortcutResolutionLike =
  | { readonly status: 'handled'; readonly run: () => void }
  | { readonly status: 'blocked'; readonly reason: string }
  | { readonly status: 'pass' };

/** 宿主快捷键命令最小视图。 */
export interface HostShortcutCommandLike {
  readonly id?: string;
  resolve: (context: HostShortcutContextLike) => HostShortcutResolutionLike;
}

/** 宿主快捷键目录行最小视图。 */
export interface HostShortcutCatalogRowLike {
  readonly id: string;
  readonly binding: {
    readonly code: string;
    readonly modifiers: readonly string[];
  } | null;
}

/** 宿主快捷键服务最小视图。 */
export interface HostShortcutsServiceLike {
  readonly registry?: {
    readonly commands?: Map<string, HostShortcutCommandLike>;
  };
  readonly catalog?: {
    readonly getSnapshot?: () => readonly HostShortcutCatalogRowLike[];
    readonly subscribe?: (listener: () => void) => (() => void) | void;
  };
}

/** 宿主「快捷键速查」命令 id。 */
const SHORTCUTS_OPEN_ID = 'shortcuts.open';

/** 已安装的宿主命令包装记录。 */
interface PatchedCommand {
  readonly command: HostShortcutCommandLike;
  readonly originalResolve: HostShortcutCommandLike['resolve'];
  readonly patchedResolve: HostShortcutCommandLike['resolve'];
}

/** 判断有效绑定是否为注释快捷键：Slash 搭配单个主修饰键，可选 Shift。 */
export function isCommentShortcutBinding(binding: HostShortcutCatalogRowLike['binding']): boolean {
  if (binding === null || binding.code !== 'Slash') return false;
  const { modifiers } = binding;
  if (modifiers.length === 1) {
    return modifiers[0] === 'control' || modifiers[0] === 'meta';
  }
  if (modifiers.length === 2) {
    return (
      modifiers.includes('shift') && (modifiers.includes('control') || modifiers.includes('meta'))
    );
  }
  return false;
}

/**
 * 安装宿主快捷键桥接；随目录变化同步包装或还原 `shortcuts.open` 命令。
 * @param shortcuts - 宿主 `ctx.shortcuts` 服务。
 * @returns 清理函数，恢复宿主原始命令实现。
 */
export function installHostShortcutBridge(shortcuts: unknown): () => void {
  if (typeof shortcuts !== 'object' || shortcuts === null) return () => undefined;
  const service = shortcuts as HostShortcutsServiceLike;
  const commands = service.registry?.commands;
  let patched: PatchedCommand | undefined;
  let disposed = false;

  const restore = (): void => {
    if (patched === undefined) return;
    const current = patched;
    patched = undefined;
    if (current.command.resolve !== current.patchedResolve) return;
    try {
      current.command.resolve = current.originalResolve;
    } catch {
      // 宿主命令对象只读时无法还原，保持现状
    }
  };

  const sync = (): void => {
    if (disposed) return;
    const row = service.catalog?.getSnapshot?.().find((item) => item.id === SHORTCUTS_OPEN_ID);
    if (row === undefined || !isCommentShortcutBinding(row.binding)) {
      restore();
      return;
    }
    const command = commands?.get(SHORTCUTS_OPEN_ID);
    if (command === undefined || typeof command.resolve !== 'function') {
      restore();
      return;
    }
    if (patched !== undefined && patched.command === command) return;
    restore();

    const originalResolve = command.resolve;
    const patchedResolve: HostShortcutCommandLike['resolve'] = (context) => {
      const modal = context.modal ?? null;
      const target = context.target ?? null;
      if (modal === null && isPluginEditorContentTarget(target)) {
        return {
          status: 'handled',
          run: () => {
            triggerEditorCommentToggle(target);
          },
        };
      }
      return originalResolve.call(command, context);
    };
    try {
      command.resolve = patchedResolve;
    } catch {
      return;
    }
    if (command.resolve !== patchedResolve) return;
    patched = { command, originalResolve, patchedResolve };
  };

  let unsubscribe: (() => void) | undefined;
  try {
    const off = service.catalog?.subscribe?.(sync);
    if (typeof off === 'function') unsubscribe = off;
  } catch {
    // 目录订阅不可用时保留初次同步
  }
  sync();

  return () => {
    disposed = true;
    try {
      unsubscribe?.();
    } catch {
      // 忽略退订异常
    }
    restore();
  };
}
