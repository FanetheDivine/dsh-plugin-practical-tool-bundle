/**
 * 「右侧文件栏增强」前端子插件装配入口：
 * 按状态路由热装卸隐藏项控制、文本二态编辑器与配置页字号面板。
 */
import type { Context } from '@deepseek-ai/cordis';
import { installHiddenFilesEnhancement } from './hidden-files.ts';

/** 从可选的 `ctx.workspaces` 服务读取已知工作区目录路径列表。 */
function collectKnownCwds(ctx: Context): readonly string[] {
  const workspaces = (
    ctx as unknown as {
      workspaces?: {
        list?: { getSnapshot?: () => unknown };
        getSnapshot?: () => unknown;
      };
    }
  ).workspaces;
  if (workspaces === undefined) return [];
  const snapshot = workspaces.list?.getSnapshot?.() ?? workspaces.getSnapshot?.();
  if (typeof snapshot !== 'object' || snapshot === null) return [];
  const cwds: string[] = [];
  const visit = (item: unknown): void => {
    if (typeof item !== 'object' || item === null) return;
    const record = item as Record<string, unknown>;
    for (const field of ['cwd', 'path', 'root', 'directory']) {
      if (typeof record[field] === 'string' && record[field].trim() !== '') {
        cwds.push(record[field]);
      }
    }
  };
  if (Array.isArray(snapshot)) {
    for (const item of snapshot) visit(item);
  } else {
    const rec = snapshot as Record<string, unknown>;
    if (Array.isArray(rec.items)) for (const item of rec.items) visit(item);
    if (Array.isArray(rec.workspaces)) for (const item of rec.workspaces) visit(item);
    if (typeof rec.byId === 'object' && rec.byId !== null) {
      for (const item of Object.values(rec.byId as Record<string, unknown>)) visit(item);
    }
  }
  return cwds;
}

/**
 * 挂载「右侧文件栏增强」前端子插件。
 * @param ctx - 子插件上下文。
 */
export function installSidebarFileTools(ctx: Context): void {
  ctx.effect(
    () =>
      installHiddenFilesEnhancement({
        getKnownCwds: () => collectKnownCwds(ctx),
      }),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools hidden files',
  );
}
