/**
 * 「右侧文件栏增强」前端子插件装配入口：
 * 按状态路由热装卸隐藏项控制、零 loading 文本二态编辑器、顶部 Tab 未保存实心圆、
 * 全入口统一保存与冲突弹窗、未保存关闭二次确认、独立 Diff Tab 与配置页字号面板。
 */
import type { Context } from '@deepseek-ai/cordis';
// Type-only：拉取 plugins.row.config 槽位声明。
// Type-only：拉取 ctx.slots 服务类型声明。
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import { IconFolderOpenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { type ComponentType, useEffect, useState } from 'react';
import { loadClientChunk } from '../chunk-loader.ts';
import { en, NS, type PracticalToolKey, zh } from '../locales.ts';
import { createDiffTabComponents, type SidebarRightTabRegistryLike } from './conflict-tabs.tsx';
import {
  type ContextMenusLike,
  type FileOpsHostBridge,
  installFileOpsContextMenu,
} from './context-menu.tsx';
import { disposeDeleteConfirm } from './delete-confirm.tsx';
import type { createDirBrowserTabComponents } from './dir-browser-tab.tsx';
import { basenameOfPath, normalizePosixPath, sidebarDraftStore } from './draft-store.ts';
import {
  CODE_BODY_ID,
  EDITABLE_RICH_SOURCE_RENDERER_ID,
  EDITABLE_SOURCE_MENU_LABEL,
  EDITABLE_TEXT_EXTENSIONS,
  EDITABLE_TEXT_RENDERER_ID,
  EditableDocumentBody,
  installViewerMenuCoordinator,
  PLAIN_BODY_ID,
  RICH_PREVIEW_EXTENSIONS,
  SHADOW_PRIORITY,
} from './editable-document.tsx';
import { clearFileClipboard } from './file-clipboard.ts';
import { installFileShortcuts } from './file-shortcuts.ts';
import { installFontSizeController } from './font-size.ts';
import { installHiddenFilesEnhancement } from './hidden-files.ts';
import { type HostServicesLike, installHoverMentionEnhancement } from './hover-mention.ts';
import { disposeInlineTreeInput } from './inline-tree-input.tsx';
import { installPathBarEdit } from './path-bar-edit.tsx';
import {
  DIR_BROWSER_KIND,
  disposeDirBrowserStyle,
  SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
} from './sft-styles.ts';
import {
  CONFLICT_DIFF_KIND,
  DocumentTabTitle,
  installCloseGuard,
  type SidebarRightLike,
  TEXT_PREVIEW_TAB_ID,
} from './tab-title-and-close.tsx';
import { installTextQuoteIntegration } from './text-quote-integration.tsx';
import { textQuoteJumpStore } from './text-quote-jump.ts';
import { installTextQuotePopover } from './text-quote-popover.ts';

/** 宿主文档区正文槽位名。 */
export const DOCUMENT_BODY_SLOT = 'sidebar.right.tab.document';

/** 宿主右侧 Tab 标题槽位名。 */
export const TAB_TITLE_SLOT = 'sidebar.right.pane.tab.title';

/** 宿主右侧 Tab 正文槽位名。 */
export const TAB_BODY_SLOT = 'sidebar.right.pane.tab';

/** 宿主动态槽位注册接口最小视图，避免引入额外平台包依赖。 */
interface DynamicSlotsLike {
  inject(slot: string, callback: () => () => void): () => void;
  register(
    options: {
      readonly name: string;
      readonly key: string;
      readonly priority?: number;
      readonly locale: typeof NS;
    },
    component: unknown,
  ): () => void;
}

/** 宿主 `ctx.documentPreviews` 注册接口最小声明。 */
interface DocumentPreviewRegistryLike {
  register(definition: {
    readonly id: string;
    readonly extensions: readonly string[];
    readonly priority?: 'extension' | 'builtin';
    readonly title: () => string;
    readonly loading: 'renderer' | 'text-pages' | 'bytes-complete';
    readonly wrap?: boolean;
    readonly sourceLines?: boolean;
  }): () => void;
}

/** 从可选的 `ctx.workspaces` 与 `ctx.sessions` 服务读取已知工作区目录路径列表。 */
function collectKnownCwds(ctx: Context): readonly string[] {
  const cwds = new Set<string>();
  const visit = (item: unknown): void => {
    if (typeof item !== 'object' || item === null) return;
    const record = item as Record<string, unknown>;
    for (const field of ['cwd', 'path', 'root', 'directory']) {
      if (typeof record[field] === 'string' && record[field].trim() !== '') {
        cwds.add(record[field]);
      }
    }
  };
  const collectFromSnapshot = (snapshot: unknown): void => {
    if (typeof snapshot !== 'object' || snapshot === null) return;
    if (Array.isArray(snapshot)) {
      for (const item of snapshot) visit(item);
      return;
    }
    const rec = snapshot as Record<string, unknown>;
    if (Array.isArray(rec.items)) for (const item of rec.items) visit(item);
    if (Array.isArray(rec.workspaces)) for (const item of rec.workspaces) visit(item);
    if (typeof rec.byId === 'object' && rec.byId !== null) {
      for (const item of Object.values(rec.byId as Record<string, unknown>)) visit(item);
    }
  };

  const workspaces = (
    ctx as unknown as {
      workspaces?: {
        list?: { getSnapshot?: () => unknown };
        getSnapshot?: () => unknown;
      };
    }
  ).workspaces;
  if (workspaces !== undefined) {
    collectFromSnapshot(workspaces.list?.getSnapshot?.() ?? workspaces.getSnapshot?.());
  }

  const sessions = (
    ctx as unknown as {
      get?: (name: string) => unknown;
    }
  ).get?.('sessions') as
    | {
        readonly list?: { getSnapshot?: () => unknown };
        getSnapshot?: () => unknown;
      }
    | undefined;
  if (sessions !== undefined) {
    collectFromSnapshot(sessions.list?.getSnapshot?.() ?? sessions.getSnapshot?.());
  }

  return [...cwds];
}

/** 订阅宿主工作区与会话列表变动，以便新工作区打开时即时同步隐藏项偏好。 */
function subscribeKnownCwds(ctx: Context, onChange: () => void): () => void {
  const unsubscribes: Array<() => void> = [];
  const subscribeSource = (source: unknown): void => {
    if (typeof source !== 'object' || source === null) return;
    const sub = (source as { subscribe?: (listener: () => void) => unknown }).subscribe;
    if (typeof sub !== 'function') return;
    try {
      const off = sub.call(source, onChange);
      if (typeof off === 'function') unsubscribes.push(off as () => void);
    } catch {
      // 宿主订阅接口不可用时静默跳过
    }
  };

  const workspaces = (ctx as unknown as { workspaces?: { list?: unknown } }).workspaces;
  if (workspaces !== undefined) {
    subscribeSource(workspaces.list ?? workspaces);
  }
  const sessions = (ctx as unknown as { get?: (name: string) => unknown }).get?.('sessions') as
    | { readonly list?: unknown }
    | undefined;
  if (sessions !== undefined) {
    subscribeSource(sessions.list ?? sessions);
  }

  return () => {
    for (const off of unsubscribes.splice(0)) off();
  };
}

/** 基于当前语言环境翻译插件词条。 */
function createTranslator(ctx: Context): (key: PracticalToolKey) => string {
  return (key) => {
    const active = (
      ctx as unknown as {
        locale?: { getLocale?: () => { readonly active?: string } };
      }
    ).locale?.getLocale?.().active;
    return active?.toLowerCase().startsWith('en') ? en[key] : zh[key];
  };
}

/** 从宿主 `sessions` 服务读取指定会话的工作区根目录 `cwd`。 */
function readSessionCwd(host: HostServicesLike, sessionId: string | undefined): string | undefined {
  if (sessionId === undefined || sessionId === '') return undefined;
  const sessions = host.get('sessions') as
    | {
        readonly list?: {
          getSnapshot?: () => { readonly byId?: Record<string, { cwd?: string }> };
        };
        getSnapshot?: () => { readonly byId?: Record<string, { cwd?: string }> };
      }
    | undefined;
  const byId = sessions?.list?.getSnapshot?.()?.byId ?? sessions?.getSnapshot?.()?.byId;
  const cwd = byId?.[sessionId]?.cwd;
  return typeof cwd === 'string' && cwd.trim() !== '' ? cwd : undefined;
}

/** 按需加载字号配置面板组件（摘要视图同步渲染）。 */
function LazySidebarFileToolsConfigPanel(
  props: Partial<PluginConfigViewProps> & { readonly t: TranslateNS<typeof NS> },
) {
  const [Panel, setPanel] = useState<ComponentType<
    Partial<PluginConfigViewProps> & { readonly t: TranslateNS<typeof NS> }
  > | null>(null);
  const isSummary = props.view === 'summary';

  useEffect(() => {
    if (isSummary) return;
    let cancelled = false;
    void loadClientChunk<{
      readonly SidebarFileToolsConfigPanel: ComponentType<
        Partial<PluginConfigViewProps> & { readonly t: TranslateNS<typeof NS> }
      >;
    }>(
      'client.sft-config.js',
      process.env.VITEST ? () => import('./config-panel.tsx') : undefined,
    ).then((mod) => {
      if (!cancelled) setPanel(() => mod.SidebarFileToolsConfigPanel);
    });
    return () => {
      cancelled = true;
    };
  }, [isSummary]);

  if (isSummary) return <span>{props.t('sidebarFileTools.config.summary')}</span>;
  if (Panel === null) return null;
  return <Panel {...props} />;
}

/** 构造按需加载的目录浏览 Tab 标题与主体组件对。 */
function createLazyDirBrowserTabComponents(
  sidebarRight: SidebarRightLike | undefined,
  t: (key: PracticalToolKey) => string,
) {
  type DirTabComponents = ReturnType<typeof createDirBrowserTabComponents>;

  function DirBrowserTabTitle(props: Parameters<DirTabComponents['DirBrowserTabTitle']>[0]) {
    const info = props.useTabInfo();
    const rawDir =
      info.navigation?.params?.dir ?? info.tab.navigation?.params?.dir ?? info.tab.params?.dir;
    const dir =
      typeof rawDir === 'string' && rawDir.trim() !== '' ? normalizePosixPath(rawDir) : '';
    const label =
      dir === '' ? t('sidebarFileTools.ops.dirBrowser.title') : basenameOfPath(dir) || dir;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <IconFolderOpenOutlineRegular />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {label}
        </span>
      </span>
    );
  }

  function LazyDirBrowserTabBody(props: Parameters<DirTabComponents['DirBrowserTabBody']>[0]) {
    const [Body, setBody] = useState<DirTabComponents['DirBrowserTabBody'] | null>(null);

    useEffect(() => {
      let cancelled = false;
      void loadClientChunk<{
        readonly createDirBrowserTabComponents: typeof createDirBrowserTabComponents;
      }>(
        'client.sft-dir-browser.js',
        process.env.VITEST ? () => import('./dir-browser-tab.tsx') : undefined,
      ).then((mod) => {
        if (!cancelled) {
          const components = mod.createDirBrowserTabComponents(sidebarRight, t);
          setBody(() => components.DirBrowserTabBody);
        }
      });
      return () => {
        cancelled = true;
      };
    }, []);

    if (Body === null) return null;
    return <Body {...props} />;
  }

  return { DirBrowserTabTitle, DirBrowserTabBody: LazyDirBrowserTabBody };
}

/**
 * 挂载「右侧文件栏增强」前端子插件。
 * @param ctx - 子插件上下文。
 */
export function installSidebarFileTools(ctx: Context): void {
  const translate = createTranslator(ctx);

  ctx.effect(
    () => () => {
      textQuoteJumpStore.clear();
      sidebarDraftStore.dispose();
    },
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools draft store',
  );

  ctx.effect(
    () =>
      installHiddenFilesEnhancement({
        getKnownCwds: () => collectKnownCwds(ctx),
        subscribeCwds: (onChange) => subscribeKnownCwds(ctx, onChange),
        slots: (
          ctx as unknown as { slots?: { entries?: (slotName: string) => readonly unknown[] } }
        ).slots,
      }),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools hidden files',
  );

  ctx.effect(
    () =>
      installHoverMentionEnhancement({
        host: ctx as unknown as HostServicesLike,
        translate,
      }),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools hover mention',
  );

  ctx.effect(
    () =>
      installTextQuotePopover({
        host: ctx as unknown as HostServicesLike,
        translate,
      }),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools text quote popover',
  );

  installTextQuoteIntegration(ctx, translate);

  ctx.effect(
    () => installViewerMenuCoordinator(),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools viewer menu',
  );

  ctx.effect(
    () => installFontSizeController(),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools font size',
  );

  const slots = (ctx as unknown as { slots?: DynamicSlotsLike }).slots;
  if (slots !== undefined) {
    ctx.effect(
      () =>
        ctx.slots.inject('plugins.row.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.row.config',
              key: SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY,
              locale: NS,
            },
            LazySidebarFileToolsConfigPanel,
          ),
        ),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools row config',
    );

    ctx.effect(
      () =>
        slots.inject(DOCUMENT_BODY_SLOT, () => {
          const offCode = slots.register(
            {
              name: DOCUMENT_BODY_SLOT,
              key: CODE_BODY_ID,
              priority: SHADOW_PRIORITY,
              locale: NS,
            },
            EditableDocumentBody,
          );
          const offPlain = slots.register(
            {
              name: DOCUMENT_BODY_SLOT,
              key: PLAIN_BODY_ID,
              priority: SHADOW_PRIORITY,
              locale: NS,
            },
            EditableDocumentBody,
          );
          const offTextRenderer = slots.register(
            {
              name: DOCUMENT_BODY_SLOT,
              key: EDITABLE_TEXT_RENDERER_ID,
              priority: SHADOW_PRIORITY,
              locale: NS,
            },
            EditableDocumentBody,
          );
          const offRichRenderer = slots.register(
            {
              name: DOCUMENT_BODY_SLOT,
              key: EDITABLE_RICH_SOURCE_RENDERER_ID,
              priority: SHADOW_PRIORITY,
              locale: NS,
            },
            EditableDocumentBody,
          );
          return () => {
            offRichRenderer();
            offTextRenderer();
            offPlain();
            offCode();
          };
        }),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools document body',
    );

    // 覆盖宿主文档 Tab 标题芯片：在 FileTypeIcon 左侧原生渲染未保存实心圆点
    ctx.effect(
      () =>
        slots.inject(TAB_TITLE_SLOT, () =>
          slots.register(
            {
              name: TAB_TITLE_SLOT,
              key: TEXT_PREVIEW_TAB_ID,
              priority: SHADOW_PRIORITY,
              locale: NS,
            },
            DocumentTabTitle,
          ),
        ),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools tab title dot',
    );
  }

  // 注册零 loading 的 `loading: 'renderer'` 文档预览定义，消除编辑与保存时的宿主 loading 闪烁
  const mountDocumentPreviewRenderers = (
    documentPreviews: DocumentPreviewRegistryLike | undefined,
  ): (() => void) => {
    if (documentPreviews === undefined) return () => undefined;
    const offText = documentPreviews.register({
      id: EDITABLE_TEXT_RENDERER_ID,
      extensions: EDITABLE_TEXT_EXTENSIONS,
      priority: 'extension',
      title: () => EDITABLE_SOURCE_MENU_LABEL,
      loading: 'renderer',
      wrap: true,
      sourceLines: true,
    });
    const offRich = documentPreviews.register({
      id: EDITABLE_RICH_SOURCE_RENDERER_ID,
      extensions: RICH_PREVIEW_EXTENSIONS,
      priority: 'builtin',
      title: () => EDITABLE_SOURCE_MENU_LABEL,
      loading: 'renderer',
      wrap: true,
      sourceLines: true,
    });
    return () => {
      offRich();
      offText();
    };
  };

  // 文件操作桥接（重命名、新建、删除、路径跳转、剪贴板与快捷键共用）
  const hostServices = ctx as unknown as HostServicesLike;
  const fileOpsBridge: FileOpsHostBridge = {
    getSessionCwd: (sessionId) => readSessionCwd(hostServices, sessionId),
    getSidebarRight: () => hostServices.get('sidebarRight') as SidebarRightLike | undefined,
    getContextMenus: () => hostServices.get('contextMenus') as ContextMenusLike | undefined,
    t: translate,
  };

  ctx.effect(
    () => () => {
      disposeInlineTreeInput();
      disposeDeleteConfirm();
      disposeDirBrowserStyle();
      clearFileClipboard();
    },
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools inline input cleanup',
  );

  ctx.effect(
    () => installPathBarEdit(fileOpsBridge),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools path bar edit',
  );

  ctx.effect(
    () => installFileShortcuts(fileOpsBridge),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools shortcuts',
  );

  // 挂载依赖宿主 sidebarRight / sidebarRightTabs 的统一保存冲突弹窗、关闭确认与独立 Diff Tab
  const mountSidebarRightFeatures = (
    sidebarRight: SidebarRightLike | undefined,
    sidebarRightTabs: SidebarRightTabRegistryLike | undefined,
  ): (() => void) => {
    const disposers: Array<() => void> = [];
    disposers.push(installCloseGuard(sidebarRight, translate));

    if (sidebarRightTabs !== undefined && slots !== undefined) {
      const { ConflictDiffTabTitle, ConflictDiffTabBody } = createDiffTabComponents(
        sidebarRight,
        translate,
      );
      disposers.push(
        sidebarRightTabs.register({
          id: CONFLICT_DIFF_KIND,
          kind: CONFLICT_DIFF_KIND,
          multiple: true,
          priority: 'extension',
          title: () => translate('sidebarFileTools.conflict.diffSuffix'),
        }),
      );
      disposers.push(
        slots.inject(TAB_BODY_SLOT, () =>
          slots.register(
            { name: TAB_BODY_SLOT, key: CONFLICT_DIFF_KIND, locale: NS },
            ConflictDiffTabBody,
          ),
        ),
      );
      disposers.push(
        slots.inject(TAB_TITLE_SLOT, () =>
          slots.register(
            { name: TAB_TITLE_SLOT, key: CONFLICT_DIFF_KIND, locale: NS },
            ConflictDiffTabTitle,
          ),
        ),
      );

      const { DirBrowserTabTitle, DirBrowserTabBody } = createLazyDirBrowserTabComponents(
        sidebarRight,
        translate,
      );
      disposers.push(
        sidebarRightTabs.register({
          id: DIR_BROWSER_KIND,
          kind: DIR_BROWSER_KIND,
          multiple: true,
          priority: 'extension',
          title: () => translate('sidebarFileTools.ops.dirBrowser.title'),
        }),
      );
      disposers.push(
        slots.inject(TAB_BODY_SLOT, () =>
          slots.register(
            { name: TAB_BODY_SLOT, key: DIR_BROWSER_KIND, locale: NS },
            DirBrowserTabBody,
          ),
        ),
      );
      disposers.push(
        slots.inject(TAB_TITLE_SLOT, () =>
          slots.register(
            { name: TAB_TITLE_SLOT, key: DIR_BROWSER_KIND, locale: NS },
            DirBrowserTabTitle,
          ),
        ),
      );
    }

    return () => {
      for (let i = disposers.length - 1; i >= 0; i -= 1) {
        disposers[i]?.();
      }
    };
  };

  if (typeof ctx.inject === 'function') {
    ctx.inject(['documentPreviews' as never], (subCtx) => {
      const typed = subCtx as unknown as { documentPreviews?: DocumentPreviewRegistryLike };
      subCtx.effect(
        () => mountDocumentPreviewRenderers(typed.documentPreviews),
        'dsh-plugin-practical-tool-bundle: sidebar-file-tools renderer previews',
      );
    });
    ctx.inject(['sidebarRight' as never, 'sidebarRightTabs' as never], (subCtx) => {
      const typed = subCtx as unknown as {
        sidebarRight?: SidebarRightLike;
        sidebarRightTabs?: SidebarRightTabRegistryLike;
      };
      subCtx.effect(
        () => mountSidebarRightFeatures(typed.sidebarRight, typed.sidebarRightTabs),
        'dsh-plugin-practical-tool-bundle: sidebar-file-tools close guard & diff tab',
      );
    });
    ctx.inject(['contextMenus' as never], (subCtx) => {
      const typed = subCtx as unknown as { contextMenus?: ContextMenusLike };
      subCtx.effect(
        () => installFileOpsContextMenu(typed.contextMenus, slots, fileOpsBridge),
        'dsh-plugin-practical-tool-bundle: sidebar-file-tools context menus',
      );
    });
  } else {
    const typed = ctx as unknown as {
      documentPreviews?: DocumentPreviewRegistryLike;
      sidebarRight?: SidebarRightLike;
      sidebarRightTabs?: SidebarRightTabRegistryLike;
      contextMenus?: ContextMenusLike;
    };
    ctx.effect(
      () => mountDocumentPreviewRenderers(typed.documentPreviews),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools renderer previews',
    );
    ctx.effect(
      () => mountSidebarRightFeatures(typed.sidebarRight, typed.sidebarRightTabs),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools close guard & diff tab',
    );
    ctx.effect(
      () => installFileOpsContextMenu(typed.contextMenus, slots, fileOpsBridge),
      'dsh-plugin-practical-tool-bundle: sidebar-file-tools context menus',
    );
  }
}
