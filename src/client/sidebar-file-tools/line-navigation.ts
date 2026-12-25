/**
 * 右侧文档区行号导航协调纯逻辑：规范化宿主行号参数、钳制文档行边界，
 * 并基于 `tab.navigation.revision` 跟踪每次导航的等待、定位与去重状态。
 */

/** 单次渲染周期传入行导航协调器的只读快照。 */
export interface LineNavigationInput {
  readonly key: string;
  readonly revision: number | undefined;
  readonly rawLine: unknown;
  readonly draftLoaded: boolean;
  readonly draftFailed: boolean;
  readonly editorReady: boolean;
  readonly previewDraft: boolean;
  readonly preservePreview?: boolean;
}

/** 行导航协调器返回的确定性动作。 */
export type LineNavigationAction =
  | { readonly kind: 'noop' }
  | { readonly kind: 'wait' }
  | { readonly kind: 'exit-preview' }
  | { readonly kind: 'settle'; readonly revision: number | undefined }
  | { readonly kind: 'reveal'; readonly line: number; readonly revision: number | undefined };

/** 规范化宿主传入的 1-based 行号；非正有限数值、非安全整数与非数字统一返回 undefined。 */
export function normalizeNavigationLine(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const line = Math.trunc(raw);
  return Number.isSafeInteger(line) && line >= 1 ? line : undefined;
}

/** 将目标行号钳制到 `[1, Math.max(1, totalLines)]` 有效范围。 */
export function clampLineNumber(line: number, totalLines: number): number {
  const maxLine = Math.max(1, Math.trunc(totalLines));
  const normalized = Number.isFinite(line) ? Math.trunc(line) : 1;
  return Math.max(1, Math.min(maxLine, normalized));
}

/** 组合非空 `tabId` 与 `resourceAddress` 生成跨会话且区分同文件副本的导航键，任一为空时回退另一标识。 */
export function resolveNavigationKey(tabId: string | undefined, resourceAddress: string): string {
  const trimmedTab = tabId?.trim() ?? '';
  const trimmedAddr = resourceAddress.trim();
  if (trimmedTab !== '' && trimmedAddr !== '') return `tab:${trimmedTab}::${trimmedAddr}`;
  if (trimmedTab !== '') return `tab:${trimmedTab}`;
  return `addr:${trimmedAddr}`;
}

/** 跟踪每个 Tab 最近一次已消费的导航版本，区分新导航与普通重挂。 */
export class LineNavigationTracker {
  private readonly handled = new Map<string, number>();
  private readonly fallbackLine = new Map<string, number>();
  private readonly signalCleanups = new Map<
    string,
    { readonly signal: AbortSignal; readonly dispose: () => void }
  >();

  /** 将导航键与标签页生命周期 `AbortSignal` 关联，信号中止或换绑新实例时自动清理旧状态。 */
  bindSignal(key: string, signal: AbortSignal | undefined): void {
    if (signal === undefined) return;
    const existing = this.signalCleanups.get(key);
    if (existing?.signal === signal) return;
    if (existing !== undefined) {
      existing.dispose();
      this.signalCleanups.delete(key);
      this.handled.delete(key);
      this.fallbackLine.delete(key);
    }
    if (signal.aborted) {
      this.handled.delete(key);
      this.fallbackLine.delete(key);
      return;
    }
    const onAbort = (): void => {
      if (this.signalCleanups.get(key)?.signal === signal) {
        this.signalCleanups.delete(key);
        this.handled.delete(key);
        this.fallbackLine.delete(key);
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });
    this.signalCleanups.set(key, {
      signal,
      dispose: () => {
        signal.removeEventListener('abort', onAbort);
      },
    });
  }

  /** 依据当前导航快照与正文/编辑器状态计算下一步动作。 */
  plan(input: LineNavigationInput): LineNavigationAction {
    const line = normalizeNavigationLine(input.rawLine);
    const hasRevision = typeof input.revision === 'number' && Number.isFinite(input.revision);

    if (hasRevision) {
      if (this.handled.get(input.key) === input.revision) return { kind: 'noop' };
      if (line === undefined) return { kind: 'settle', revision: input.revision };
      if (input.draftFailed && !input.draftLoaded) {
        return { kind: 'settle', revision: input.revision };
      }
      if (input.previewDraft) {
        if (input.preservePreview !== true) return { kind: 'exit-preview' };
        return input.draftLoaded
          ? { kind: 'reveal', line, revision: input.revision }
          : { kind: 'wait' };
      }
      if (!input.draftLoaded || !input.editorReady) return { kind: 'wait' };
      return { kind: 'reveal', line, revision: input.revision };
    }

    if (line === undefined) {
      return this.fallbackLine.has(input.key)
        ? { kind: 'settle', revision: undefined }
        : { kind: 'noop' };
    }
    if (this.fallbackLine.get(input.key) === line) return { kind: 'noop' };
    if (input.draftFailed && !input.draftLoaded) return { kind: 'settle', revision: undefined };
    if (input.previewDraft) {
      if (input.preservePreview !== true) return { kind: 'exit-preview' };
      return input.draftLoaded ? { kind: 'reveal', line, revision: undefined } : { kind: 'wait' };
    }
    if (!input.draftLoaded || !input.editorReady) return { kind: 'wait' };
    return { kind: 'reveal', line, revision: undefined };
  }

  /** 记录本次导航已被消费。 */
  commit(key: string, revision: number | undefined, line?: number): void {
    if (typeof revision === 'number' && Number.isFinite(revision)) {
      this.handled.set(key, revision);
      this.fallbackLine.delete(key);
      return;
    }
    if (line !== undefined) {
      this.fallbackLine.set(key, line);
    } else {
      this.fallbackLine.delete(key);
    }
  }

  /** 清除单个导航键的已消费状态并解除生命周期信号监听。 */
  clear(key: string): void {
    const cleanup = this.signalCleanups.get(key);
    if (cleanup !== undefined) {
      cleanup.dispose();
      this.signalCleanups.delete(key);
    }
    this.handled.delete(key);
    this.fallbackLine.delete(key);
  }

  /** 清空全部导航跟踪状态并解除所有生命周期信号监听（用于插件卸载或测试重置）。 */
  reset(): void {
    for (const cleanup of this.signalCleanups.values()) {
      cleanup.dispose();
    }
    this.signalCleanups.clear();
    this.handled.clear();
    this.fallbackLine.clear();
  }
}

/** 侧栏文档区共享的行导航协调单例。 */
export const lineNavigationTracker = new LineNavigationTracker();
