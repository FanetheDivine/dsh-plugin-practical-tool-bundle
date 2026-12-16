/**
 * 文件重命名、剪切移动与删除后的右侧栏 Tab 与草稿同步：
 * 1. 重命名或剪切移动时先迁移 `sidebarDraftStore`，再用 `replaceTab` 原地替换已打开 Tab。
 * 2. 删除后关闭受影响的干净 Tab，存在未保存草稿的 Tab 经 `sidebarRight.close` 触发既有确认关闭流程。
 */
import {
  buildSessionFileAddress,
  normalizePosixPath,
  pathCompareKey,
  remapPathPrefix,
  resolveAddressAbsolutePath,
  sidebarDraftStore,
} from './draft-store.ts';
import {
  CONFLICT_DIFF_KIND,
  resolveDirtyCloseTarget,
  type SidebarRightLike,
  type SidebarTabRecordLike,
} from './tab-title-and-close.tsx';

/** 判断候选路径是否等于目标路径或位于其子树内。 */
function isAtOrUnderPath(candidateAbs: string, targetAbs: string): boolean {
  const candKey = pathCompareKey(candidateAbs);
  const targetKey = pathCompareKey(targetAbs);
  if (candKey === targetKey) return true;
  const prefix = targetKey.endsWith('/') ? targetKey : `${targetKey}/`;
  return candKey.startsWith(prefix);
}

/** 获取指定会话下已打开的全部右侧 Tab。 */
function listSessionTabs(
  sidebarRight: SidebarRightLike | undefined,
  sessionId: string | undefined,
): readonly SidebarTabRecordLike[] {
  if (sidebarRight?.tabsIn === undefined || sessionId === undefined || sessionId === '') return [];
  return sidebarRight.tabsIn(sessionId);
}

/**
 * 重命名或剪切移动完成后，同步迁移 `sidebarDraftStore` 与所有受影响的已打开右侧 Tab。
 * @param sidebarRight - 宿主 `ctx.sidebarRight` 实例。
 * @param sessionId - 当前会话标识。
 * @param cwd - 当前会话工作区根目录。
 * @param oldAbsPath - 变更前的绝对路径。
 * @param newAbsPath - 变更后的绝对路径。
 */
export function syncRenamedPath(
  sidebarRight: SidebarRightLike | undefined,
  sessionId: string | undefined,
  cwd: string | undefined,
  oldAbsPath: string,
  newAbsPath: string,
): void {
  const normOld = normalizePosixPath(oldAbsPath);
  const normNew = normalizePosixPath(newAbsPath);
  if (normOld === normNew) return;

  // 先迁移草稿与 Diff 存储，保证新 Tab 挂载首帧即可无闪烁读取原草稿
  const migratedAddresses = sidebarDraftStore.migratePathPrefix(sessionId, cwd, normOld, normNew);

  if (sidebarRight === undefined || sessionId === undefined) return;
  const tabs = listSessionTabs(sidebarRight, sessionId);

  for (const tab of tabs) {
    if (tab.kind !== 'text') continue;
    const mapped = migratedAddresses.get(tab.contentId);
    let nextAddress = mapped;
    if (nextAddress === undefined) {
      const abs = resolveAddressAbsolutePath(tab.contentId, cwd);
      if (abs === undefined) continue;
      const nextAbs = remapPathPrefix(abs, normOld, normNew);
      if (nextAbs === undefined) continue;
      nextAddress = buildSessionFileAddress(sessionId, cwd, nextAbs);
    }
    if (nextAddress === tab.contentId) continue;

    if (typeof sidebarRight.openResourceIn === 'function') {
      sidebarRight.openResourceIn(sessionId, nextAddress, {
        replaceTab: tab.id,
        ...(tab.paneId === undefined ? {} : { paneId: tab.paneId }),
      });
    } else if (typeof sidebarRight.openResource === 'function') {
      sidebarRight.openResource(nextAddress, {
        replaceTab: tab.id,
        ...(tab.paneId === undefined ? {} : { paneId: tab.paneId }),
      });
    }
  }
}

/**
 * 删除文件或文件夹完成后，关闭对应已打开右侧 Tab；若存在未保存草稿，走既有确认关闭弹窗保护。
 * @param sidebarRight - 宿主 `ctx.sidebarRight` 实例。
 * @param sessionId - 当前会话标识。
 * @param cwd - 当前会话工作区根目录。
 * @param deletedAbsPath - 被删除条目的绝对路径。
 */
export function syncDeletedPath(
  sidebarRight: SidebarRightLike | undefined,
  sessionId: string | undefined,
  cwd: string | undefined,
  deletedAbsPath: string,
): void {
  if (sidebarRight === undefined || sessionId === undefined) return;
  const tabs = listSessionTabs(sidebarRight, sessionId);
  const cleanTabs: SidebarTabRecordLike[] = [];
  const dirtyTabs: SidebarTabRecordLike[] = [];

  for (const tab of tabs) {
    let tabAbs: string | undefined;
    if (tab.kind === 'text') {
      tabAbs = resolveAddressAbsolutePath(tab.contentId, cwd);
    } else if (tab.kind === CONFLICT_DIFF_KIND) {
      const diff = sidebarDraftStore.findDiffByTab(tab.id, tab.contentId);
      if (diff !== undefined) tabAbs = resolveAddressAbsolutePath(diff.address, cwd);
    }
    if (tabAbs === undefined || !isAtOrUnderPath(tabAbs, deletedAbsPath)) continue;

    if (resolveDirtyCloseTarget(sidebarRight, tab.id) !== undefined) {
      dirtyTabs.push(tab);
    } else {
      cleanTabs.push(tab);
    }
  }

  for (const tab of cleanTabs) {
    if (typeof sidebarRight.closeIn === 'function') {
      sidebarRight.closeIn(sessionId, tab.id);
    } else {
      sidebarRight.close?.(tab.id);
    }
  }

  // 脏 Tab 通过被 closeGuard 包装的 `sidebarRight.close` 依次触发未保存确认弹窗
  for (const tab of dirtyTabs) {
    if (typeof sidebarRight.close === 'function') {
      sidebarRight.close(tab.id);
    } else if (typeof sidebarRight.closeIn === 'function') {
      sidebarRight.closeIn(sessionId, tab.id);
    }
  }
}
