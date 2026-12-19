/**
 * 「右侧文件栏增强」前端核心纯逻辑单元测试：
 * 覆盖 SidebarDraftStore 状态机、逐行 Diff、草稿富预览解析、脏 Tab 关闭判定与语言元数据识别边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseDelimitedRows,
  splitMarkdownFrontmatter,
} from '../src/client/sidebar-file-tools/draft-preview.tsx';
import {
  type DocumentDraft,
  isDiffDirty,
  isDraftDirty,
  isTextDirty,
  SidebarDraftStore,
  sidebarDraftStore,
} from '../src/client/sidebar-file-tools/draft-store.ts';
import {
  defaultRenderLabelForPath,
  errorKeyForCode,
  hasRichPreview,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  resolveEditorLanguageMeta,
  resolveLanguageLabel,
} from '../src/client/sidebar-file-tools/language-meta.ts';
import {
  applyLeftLineToRight,
  computeLineDiff,
} from '../src/client/sidebar-file-tools/line-diff.ts';
import {
  CONFLICT_DIFF_KIND,
  findTabById,
  resolveDirtyCloseTarget,
  type SidebarRightLike,
} from '../src/client/sidebar-file-tools/tab-title-and-close.tsx';

afterEach(() => {
  sidebarDraftStore.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SidebarDraftStore 状态转换、脏标、冲突、订阅与跨路径隔离', () => {
  it('按内容与编辑标记判定文本、草稿与 Diff 脏态边界', () => {
    expect(isTextDirty('', '')).toBe(false);
    expect(isTextDirty('abc', 'abc')).toBe(false);
    expect(isTextDirty('abc', 'ab')).toBe(true);
    expect(isTextDirty('abc', 'abd')).toBe(true);
    expect(isTextDirty('a\nb', 'a\r\nb')).toBe(true);

    expect(isDraftDirty(undefined)).toBe(false);
    const baseDraft: DocumentDraft = {
      address: 'dsh-resource://file/session/s1/a.ts',
      sessionId: 's1',
      path: 'a.ts',
      basename: 'a.ts',
      draftText: 'changed',
      diskText: 'origin',
      baseVersion: undefined,
      diskVersion: undefined,
      readOnly: false,
      loaded: false,
      userEdited: false,
      saving: false,
      savedFlash: false,
      errorCode: undefined,
    };
    // 尚未加载且用户未编辑时不误报脏态
    expect(isDraftDirty(baseDraft)).toBe(false);
    expect(isDraftDirty({ ...baseDraft, userEdited: true })).toBe(true);
    expect(isDraftDirty({ ...baseDraft, loaded: true })).toBe(true);
    expect(isDraftDirty({ ...baseDraft, loaded: true, draftText: 'origin' })).toBe(false);

    expect(isDiffDirty(undefined)).toBe(false);
  });

  it('维护草稿创建、重挂不覆写、脏态回退自消与重置清理', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/src/README.md';

    const created = store.ensureDraft(addr, 'line1\nline2');
    expect(created.sessionId).toBe('s1');
    expect(created.path).toBe('src/README.md');
    expect(created.basename).toBe('README.md');
    expect(created.readOnly).toBe(false);
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.hasAnyDirty()).toBe(false);

    // 未修改内容或不存在地址保存时直接 noop
    expect(await store.saveDraft(addr, false)).toEqual({ ok: true, noop: true });
    expect(await store.saveDraft('dsh-resource://file/session/s1/missing.ts', false)).toEqual({
      ok: true,
      noop: true,
    });

    // 用户编辑后立即标脏；再次 ensureDraft 传入旧磁盘内容不覆盖已有草稿
    store.updateDraftText(addr, 'line1\nedited');
    expect(store.isAddressDirty(addr)).toBe(true);
    expect(store.hasAnyDirty()).toBe(true);

    const remounted = store.ensureDraft(addr, 'line1\nline2');
    expect(remounted.draftText).toBe('line1\nedited');

    // 手动改回原内容后自动清除脏态
    store.updateDraftText(addr, 'line1\nline2');
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.hasAnyDirty()).toBe(false);

    // 无法解析的非宿主地址强制只读，强制保存也保持 noop
    const invalidDraft = store.ensureDraft('https://example.com/a.txt', 'hello');
    expect(invalidDraft.readOnly).toBe(true);
    expect(await store.saveDraft('https://example.com/a.txt', true)).toEqual({
      ok: true,
      noop: true,
    });

    // discardDraft 与 dispose 清理状态
    store.updateDraftText(addr, 'dirty-again');
    store.discardDraft(addr);
    expect(store.getDraft(addr)).toBeUndefined();
    expect(store.isAddressDirty(addr)).toBe(false);

    store.ensureDraft(addr, 'init');
    store.updateDraftText(addr, 'modified');
    store.dispose();
    expect(store.getDraft(addr)).toBeUndefined();
    expect(store.hasAnyDirty()).toBe(false);
  });

  it('管理冲突 Diff 快照、左右编辑同步、Tab 绑定与重复准备复用策略', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/config.yaml';

    expect(store.prepareDiffForAddress(addr)).toBeUndefined();

    store.ensureDraft(addr, 'disk-base');
    store.updateDraftText(addr, 'draft-v1');

    const diff = store.prepareDiffForAddress(addr);
    expect(diff).toBeDefined();
    if (diff === undefined) return;
    expect(diff.draftText).toBe('draft-v1');
    expect(diff.diskText).toBe('disk-base');
    expect(diff.diffRightText).toBe('disk-base');
    expect(isDiffDirty(diff)).toBe(false);
    expect(store.findDiffByAddress(addr)?.diffId).toBe(diff.diffId);
    expect(await store.saveDiff(diff.diffId, false)).toEqual({ ok: true, noop: true });

    // 原编辑 Tab 继续修改时，同地址已打开 Diff 的左侧草稿实时联动更新
    store.updateDraftText(addr, 'draft-v2');
    expect(store.getDiff(diff.diffId)?.draftText).toBe('draft-v2');
    expect(store.getDiff(diff.diffId)?.diffRightText).toBe('disk-base');

    // 编辑 Diff 右侧真实文件缓冲并验证脏态与恢复
    store.updateDiffRightText(diff.diffId, 'merged-right');
    expect(isDiffDirty(store.getDiff(diff.diffId))).toBe(true);

    // 再次 prepareDiffForAddress 复用 diffId，并保留已脏右侧内容不丢失
    const refreshed = store.prepareDiffForAddress(addr);
    expect(refreshed?.diffId).toBe(diff.diffId);
    expect(refreshed?.diffRightText).toBe('merged-right');

    // 绑定与反查 Diff Tab
    store.bindDiffTab(diff.diffId, 'tab-diff-1', 'sidebar://diff/1');
    expect(store.findDiffByTab('tab-diff-1')?.diffId).toBe(diff.diffId);
    expect(store.findDiffByTab('other-tab', 'sidebar://diff/1')?.diffId).toBe(diff.diffId);
    expect(store.findDiffByTab('other-tab', 'sidebar://diff/999')).toBeUndefined();

    // 仅 Diff 脏而常规草稿干净时，hasAnyDirty 仍为 true
    store.updateDraftText(addr, 'disk-base');
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.hasAnyDirty()).toBe(true);

    store.updateDiffRightText(diff.diffId, 'disk-base');
    expect(isDiffDirty(store.getDiff(diff.diffId))).toBe(false);
    expect(store.hasAnyDirty()).toBe(false);

    store.detachDiffTab(diff.diffId);
    expect(store.getDiff(diff.diffId)).toBeUndefined();
    expect(store.findDiffByAddress(addr)).toBeUndefined();
    store.dispose();
  });

  it('精确触发订阅通知、跳过无变化操作并支持取消订阅与跨路径隔离', () => {
    const store = new SidebarDraftStore();
    const addrA = 'dsh-resource://file/session/s1/a.ts';
    const addrB = 'dsh-resource://file/session/s1/b.ts';
    const addrS2 = 'dsh-resource://file/session/s2/a.ts';

    const listenerA = vi.fn();
    const listenerB = vi.fn();
    const unsubA = store.subscribe(listenerA);
    const unsubB = store.subscribe(listenerB);
    const startRev = store.getRevision();

    store.ensureDraft(addrA, 'a');
    expect(store.getRevision()).toBe(startRev + 1);
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(1);

    // 重复 ensureDraft、相同文本更新、删除不存在路径均不触发通知
    const revBeforeNoops = store.getRevision();
    store.ensureDraft(addrA, 'ignored');
    store.updateDraftText(addrA, 'a');
    store.updateDraftText('dsh-resource://file/session/s1/none.ts', 'x');
    store.discardDraft('dsh-resource://file/session/s1/none.ts');
    store.detachDiffTab('nonexistent-diff');
    expect(store.getRevision()).toBe(revBeforeNoops);
    expect(listenerA).toHaveBeenCalledTimes(1);

    // 取消 listenerA 后，仅 listenerB 继续收到通知
    unsubA();
    store.ensureDraft(addrB, 'b');
    store.ensureDraft(addrS2, 'a-s2');
    store.updateDraftText(addrA, 'a-dirty');
    store.updateDraftText(addrB, 'b-dirty');
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(5);

    // 跨路径与跨会话完全隔离：修改或丢弃 addrA 不影响 addrB 与 addrS2
    store.discardDraft(addrA);
    expect(store.getDraft(addrA)).toBeUndefined();
    expect(store.getDraft(addrB)?.draftText).toBe('b-dirty');
    expect(store.getDraft(addrS2)?.draftText).toBe('a-s2');
    expect(store.isAddressDirty(addrB)).toBe(true);
    expect(store.isAddressDirty(addrS2)).toBe(false);
    expect(store.hasAnyDirty()).toBe(true);

    unsubB();
    store.dispose();
  });

  it('verifyDiskNow 覆盖首载保留编辑、干净同步、脏态自消、脏态冲突与错误/只读降级', async () => {
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/note.md';
    const jsonResp = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });

    // 首载前用户已编辑：保留 draftText，补齐 diskText 与 baseVersion
    store.ensureDraft(addr, 'stale');
    store.updateDraftText(addr, 'user-early-edit');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'disk-v1', version: 'v1' }))
      // 脏态下磁盘变更与草稿不同 -> conflict，保留用户草稿与原 baseVersion
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'disk-v2', version: 'v2' }))
      // 脏态下磁盘恰好与草稿一致 -> synced 自动消脏并更新 baseVersion
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'user-early-edit', version: 'v3' }))
      // 干净态下磁盘变更 -> synced 覆盖 draftText
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'disk-v4', version: 'v4' }))
      // 相同磁盘文本 -> unchanged
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'disk-v4', version: 'v4' }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await store.verifyDiskNow(addr)).toBe('synced');
    expect(store.getDraft(addr)?.draftText).toBe('user-early-edit');
    expect(store.getDraft(addr)?.diskText).toBe('disk-v1');
    expect(store.getDraft(addr)?.baseVersion).toBe('v1');

    expect(await store.verifyDiskNow(addr)).toBe('conflict');
    expect(store.getDraft(addr)?.draftText).toBe('user-early-edit');
    expect(store.getDraft(addr)?.diskText).toBe('disk-v2');
    expect(store.getDraft(addr)?.baseVersion).toBe('v1');
    expect(store.getDraft(addr)?.diskVersion).toBe('v2');

    expect(await store.verifyDiskNow(addr)).toBe('synced');
    expect(store.isAddressDirty(addr)).toBe(false);
    expect(store.getDraft(addr)?.baseVersion).toBe('v3');

    expect(await store.verifyDiskNow(addr)).toBe('synced');
    expect(store.getDraft(addr)?.draftText).toBe('disk-v4');
    expect(store.getDraft(addr)?.baseVersion).toBe('v4');

    expect(await store.verifyDiskNow(addr)).toBe('unchanged');

    // 未加载草稿遇到 not-text 错误 -> 标记 readOnly 与 errorCode
    const binAddr = 'dsh-resource://file/session/s1/a.bin';
    store.ensureDraft(binAddr, '');
    fetchMock.mockResolvedValueOnce(jsonResp({ ok: false, error: 'not-text' }, 415));
    expect(await store.verifyDiskNow(binAddr)).toBe('error');
    expect(store.getDraft(binAddr)?.readOnly).toBe(true);
    expect(store.getDraft(binAddr)?.errorCode).toBe('not-text');

    store.dispose();
  });

  it('saveDraft 与 saveDiff 覆盖真实写盘、版本漂移预检、409 冲突收敛、强制覆盖与定时检查', async () => {
    vi.useFakeTimers();
    const store = new SidebarDraftStore();
    const addr = 'dsh-resource://file/session/s1/app.ts';
    const jsonResp = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });

    store.ensureDraft(addr, 'v1');
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. verifyDiskNow 加载 v1
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'v1', version: 'ver-1' }))
      // 2. saveDraft 正常写入成功
      .mockResolvedValueOnce(jsonResp({ ok: true, version: 'ver-2' }))
      // 3. saveDraft 收到服务端 409 冲突 -> 重读磁盘发现内容不同 -> 返回 conflict
      .mockResolvedValueOnce(jsonResp({ ok: false, error: 'conflict' }, 409))
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'external-v3', version: 'ver-3' }))
      // 4. 非强制再次 saveDraft 命中本地版本漂移预检 -> verifyDiskNow 返回最新磁盘 -> conflict
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'external-v3', version: 'ver-3' }))
      // 5. force=true 强制覆盖成功（不传 expectedVersion）
      .mockResolvedValueOnce(jsonResp({ ok: true, version: 'ver-4' }))
      // 6. saveDiff 409 冲突 -> refreshDiffDisk 更新磁盘
      .mockResolvedValueOnce(jsonResp({ ok: false, error: 'conflict' }, 409))
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'disk-v5', version: 'ver-5' }))
      // 7. saveDiff 写入成功并同步回原草稿
      .mockResolvedValueOnce(jsonResp({ ok: true, version: 'ver-6' }))
      // 8. scheduleDiskCheck 防抖触发一次 verifyDiskNow
      .mockResolvedValueOnce(jsonResp({ ok: true, text: 'merged-final', version: 'ver-6' }));
    vi.stubGlobal('fetch', fetchMock);

    await store.verifyDiskNow(addr);
    store.updateDraftText(addr, 'v2');
    expect(await store.saveDraft(addr, false)).toEqual({ ok: true });
    expect(store.getDraft(addr)?.baseVersion).toBe('ver-2');
    expect(store.getDraft(addr)?.savedFlash).toBe(true);
    expect(store.isAddressDirty(addr)).toBe(false);

    // 409 冲突
    store.updateDraftText(addr, 'local-v3');
    expect(await store.saveDraft(addr, false)).toEqual({
      ok: false,
      conflict: true,
      errorCode: 'conflict',
    });
    expect(store.getDraft(addr)?.diskText).toBe('external-v3');
    expect(store.getDraft(addr)?.diskVersion).toBe('ver-3');
    expect(store.getDraft(addr)?.baseVersion).toBe('ver-2');

    // 本地版本漂移预检
    expect(await store.saveDraft(addr, false)).toEqual({
      ok: false,
      conflict: true,
      errorCode: 'conflict',
    });

    // force=true 覆盖成功
    expect(await store.saveDraft(addr, true)).toEqual({ ok: true });
    const forceCallInit = fetchMock.mock.calls[5]?.[1];
    expect(JSON.parse(String(forceCallInit?.body))).toMatchObject({
      force: true,
      content: 'local-v3',
    });
    expect(JSON.parse(String(forceCallInit?.body)).expectedVersion).toBeUndefined();
    expect(store.getDraft(addr)?.baseVersion).toBe('ver-4');

    // Diff 右侧保存 409 冲突与成功回写原草稿
    store.updateDraftText(addr, 'merged-final');
    const diff = store.prepareDiffForAddress(addr);
    expect(diff).toBeDefined();
    if (diff === undefined) return;
    store.updateDiffRightText(diff.diffId, 'merged-final');
    expect(await store.saveDiff(diff.diffId, false)).toEqual({
      ok: false,
      conflict: true,
      errorCode: 'conflict',
    });
    expect(store.getDiff(diff.diffId)?.diskVersion).toBe('ver-5');

    expect(await store.saveDiff(diff.diffId, true)).toEqual({ ok: true });
    expect(store.getDiff(diff.diffId)?.diskVersion).toBe('ver-6');
    expect(store.getDraft(addr)?.baseVersion).toBe('ver-6');
    expect(store.isAddressDirty(addr)).toBe(false);

    // scheduleDiskCheck 连续调用合并为单次防抖校验
    const callsBeforeDebounce = fetchMock.mock.calls.length;
    store.scheduleDiskCheck(addr, 100);
    store.scheduleDiskCheck(addr, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeDebounce + 1);

    store.dispose();
  });
});

describe('line-diff 逐行差异计算与向右整行替换', () => {
  it('覆盖空输入、完全相同、纯插入、纯删除与多块替换', () => {
    // 空输入与相同输入
    expect(computeLineDiff('', '')).toEqual({
      leftChanged: new Set(),
      rightChanged: new Set(),
      hunks: [],
      hasDiff: false,
    });
    expect(computeLineDiff('a\nb\nc', 'a\nb\nc')).toEqual({
      leftChanged: new Set(),
      rightChanged: new Set(),
      hunks: [],
      hasDiff: false,
    });

    // 空到非空（右侧纯新增）
    const fromEmpty = computeLineDiff('', 'x\ny');
    expect(fromEmpty.hasDiff).toBe(true);
    expect([...fromEmpty.leftChanged]).toEqual([]);
    expect([...fromEmpty.rightChanged]).toEqual([1, 2]);
    expect(fromEmpty.hunks).toEqual([{ leftStart: 1, leftCount: 0, rightStart: 1, rightCount: 2 }]);

    // 非空到空（右侧纯删除）
    const toEmpty = computeLineDiff('x\ny', '');
    expect(toEmpty.hasDiff).toBe(true);
    expect([...toEmpty.leftChanged]).toEqual([1, 2]);
    expect([...toEmpty.rightChanged]).toEqual([]);
    expect(toEmpty.hunks).toEqual([{ leftStart: 1, leftCount: 2, rightStart: 1, rightCount: 0 }]);

    // 中间插入与删除
    const inserted = computeLineDiff('a\nc', 'a\nb\nc');
    expect([...inserted.leftChanged]).toEqual([]);
    expect([...inserted.rightChanged]).toEqual([2]);
    expect(inserted.hunks).toEqual([{ leftStart: 2, leftCount: 0, rightStart: 2, rightCount: 1 }]);

    const deleted = computeLineDiff('a\nb\nc', 'a\nc');
    expect([...deleted.leftChanged]).toEqual([2]);
    expect([...deleted.rightChanged]).toEqual([]);
    expect(deleted.hunks).toEqual([{ leftStart: 2, leftCount: 1, rightStart: 2, rightCount: 0 }]);

    // 多段分离变更（修改 + 不等长替换）
    const multi = computeLineDiff('a\nold\nc\nremoved', 'a\nnew\nc\nadded1\nadded2');
    expect(multi.hasDiff).toBe(true);
    expect([...multi.leftChanged]).toEqual([2, 4]);
    expect([...multi.rightChanged]).toEqual([2, 4, 5]);
    expect(multi.hunks).toEqual([
      { leftStart: 2, leftCount: 1, rightStart: 2, rightCount: 1 },
      { leftStart: 4, leftCount: 1, rightStart: 4, rightCount: 2 },
    ]);
  });

  it('处理 CRLF 换行差异并在向右整行替换或插入时保留右侧换行风格', () => {
    // 仅换行符不同：行集合为空但 hasDiff 为 true
    const eolOnly = computeLineDiff('a\nb', 'a\r\nb');
    expect(eolOnly.hasDiff).toBe(true);
    expect(eolOnly.leftChanged.size).toBe(0);
    expect(eolOnly.rightChanged.size).toBe(0);
    expect(eolOnly.hunks).toEqual([]);

    // 替换修改行并保留 CRLF
    expect(applyLeftLineToRight('a\nleft2\nc', 'a\r\nright2\r\nc', 2)).toBe('a\r\nleft2\r\nc');

    // 插入右侧缺失行
    expect(applyLeftLineToRight('a\nextra\nb', 'a\nb', 2)).toBe('a\nextra\nb');

    // 写入空右侧文本
    expect(applyLeftLineToRight('only', '', 1)).toBe('only');

    // 越界行号与无差异行号保持原文本不变
    expect(applyLeftLineToRight('a\nold\nc', 'a\nnew\nc', 0)).toBe('a\nnew\nc');
    expect(applyLeftLineToRight('a\nold\nc', 'a\nnew\nc', 4)).toBe('a\nnew\nc');
    expect(applyLeftLineToRight('a\nold\nc', 'a\nnew\nc', 1)).toBe('a\nnew\nc');
  });

  it('支持大文档局部修改与超大差异窗口保底计数分支', () => {
    // 3000 行文档局部修改（前后缀裁剪）
    const lines = Array.from({ length: 3000 }, (_, i) => `const line_${i} = ${i};`);
    const edited = [...lines];
    edited[500] = 'const line_500 = 99999;';
    edited.splice(1800, 0, '// inserted line');
    const big = computeLineDiff(lines.join('\n'), edited.join('\n'));
    expect(big.hasDiff).toBe(true);
    expect(big.leftChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(501)).toBe(true);
    expect(big.rightChanged.has(1801)).toBe(true);

    // 差异窗口 m * n > 250_000（600 x 600）触发保底单 hunk + 频次抵消逻辑
    const leftWide = [
      'header',
      'shared-dup',
      ...Array.from({ length: 600 }, (_, i) => `L_${i}`),
      'footer',
    ];
    const rightWide = [
      'header',
      ...Array.from({ length: 600 }, (_, i) => `R_${i}`),
      'shared-dup',
      'footer',
    ];
    const fallback = computeLineDiff(leftWide.join('\n'), rightWide.join('\n'));
    expect(fallback.hasDiff).toBe(true);
    expect(fallback.hunks).toHaveLength(1);
    expect(fallback.hunks[0]).toEqual({
      leftStart: 2,
      leftCount: 601,
      rightStart: 2,
      rightCount: 601,
    });
    // 两边都存在的 shared-dup 被频次抵消，不标记为差异行
    expect(fallback.leftChanged.has(2)).toBe(false);
    expect(fallback.rightChanged.has(602)).toBe(false);
    expect(fallback.leftChanged.size).toBe(600);
    expect(fallback.rightChanged.size).toBe(600);
  });
});

describe('draft-preview Markdown frontmatter 分离与 CSV/TSV 解析', () => {
  it('解析 LF/CRLF/文末闭合 frontmatter 并拒绝未闭合或非文首分隔线', () => {
    expect(splitMarkdownFrontmatter('---\ntitle: Demo\n---\n# Heading\nBody')).toEqual({
      source: 'title: Demo',
      body: '# Heading\nBody',
    });
    expect(splitMarkdownFrontmatter('---\r\na: 1\r\nb: 2\r\n---\r\nBody')).toEqual({
      source: 'a: 1\r\nb: 2',
      body: 'Body',
    });
    expect(splitMarkdownFrontmatter('---\nk: v\n---')).toEqual({
      source: 'k: v',
      body: '',
    });
    // 正文中的水平分割线不影响首部非贪婪匹配
    expect(splitMarkdownFrontmatter('---\nk: v\n---\npara1\n---\npara2')).toEqual({
      source: 'k: v',
      body: 'para1\n---\npara2',
    });

    expect(splitMarkdownFrontmatter('# Plain')).toBeUndefined();
    expect(splitMarkdownFrontmatter('---\nunclosed: true\n# Body')).toBeUndefined();
    expect(splitMarkdownFrontmatter('\n---\ntitle: NotAtStart\n---\nBody')).toBeUndefined();
  });

  it('解析 CSV/TSV 引号、双引号转义、单元格内换行、CRLF、空单元格与空行', () => {
    expect(parseDelimitedRows('', ',')).toEqual([]);
    expect(parseDelimitedRows('a,"b,c","d""e"\n1,2,3', ',')).toEqual([
      ['a', 'b,c', 'd"e'],
      ['1', '2', '3'],
    ]);
    expect(parseDelimitedRows('k\tv\n"x\ty"\t"z""w"', '\t')).toEqual([
      ['k', 'v'],
      ['x\ty', 'z"w'],
    ]);
    // 引号内换行与 CRLF/CR 混合行尾
    expect(parseDelimitedRows('"line1\nline2",ok\r\nnext,row\rlast,cell', ',')).toEqual([
      ['line1\nline2', 'ok'],
      ['next', 'row'],
      ['last', 'cell'],
    ]);
    // 空单元格、中间空行与末尾换行
    expect(parseDelimitedRows('a,,c\n\n,d\n', ',')).toEqual([['a', '', 'c'], [''], ['', 'd']]);
    // 非单元格首字符的引号按字面保留
    expect(parseDelimitedRows('a"b,c', ',')).toEqual([['a"b', 'c']]);
  });
});

describe('resolveDirtyCloseTarget 与 findTabById 脏 Tab 关闭判定', () => {
  it('准确识别脏文本 Tab 与脏 Diff Tab，放行干净 Tab、未知 Tab 与其他类型 Tab', () => {
    const dirtyAddr = 'dsh-resource://file/session/s1/src/a.ts';
    const cleanAddr = 'dsh-resource://file/session/s1/src/b.ts';
    sidebarDraftStore.ensureDraft(dirtyAddr, 'old');
    sidebarDraftStore.updateDraftText(dirtyAddr, 'new');
    sidebarDraftStore.ensureDraft(cleanAddr, 'same');

    const diff = sidebarDraftStore.prepareDiffForAddress(dirtyAddr);
    expect(diff).toBeDefined();
    if (diff === undefined) return;
    sidebarDraftStore.bindDiffTab(diff.diffId, 't-diff', 'sidebar://diff/1');

    const sidebarRight: SidebarRightLike = {
      mounted: { getSnapshot: () => 's1' },
      tabsIn: () => [
        { id: 't-dirty', kind: 'text', contentId: dirtyAddr, title: 'a.ts' },
        { id: 't-clean', kind: 'text', contentId: cleanAddr, title: 'b.ts' },
        {
          id: 't-diff',
          kind: CONFLICT_DIFF_KIND,
          contentId: 'sidebar://diff/1',
          title: 'a.ts',
        },
        {
          id: 't-diff-unbound',
          kind: CONFLICT_DIFF_KIND,
          contentId: 'sidebar://diff/missing',
          title: 'missing.ts',
        },
        { id: 't-files', kind: 'files', contentId: 'files', title: 'Files' },
      ],
    };

    expect(findTabById(undefined, 't-dirty')).toBeUndefined();
    expect(findTabById({ mounted: { getSnapshot: () => undefined } }, 't-dirty')).toBeUndefined();
    expect(findTabById(sidebarRight, 't-dirty')?.id).toBe('t-dirty');

    expect(resolveDirtyCloseTarget(sidebarRight, 't-dirty')).toEqual({
      tabId: 't-dirty',
      filename: 'a.ts',
      kind: 'text',
      address: dirtyAddr,
    });
    expect(resolveDirtyCloseTarget(sidebarRight, 't-clean')).toBeUndefined();
    expect(resolveDirtyCloseTarget(sidebarRight, 't-files')).toBeUndefined();
    expect(resolveDirtyCloseTarget(sidebarRight, 't-unknown')).toBeUndefined();
    expect(resolveDirtyCloseTarget(sidebarRight, 't-diff-unbound')).toBeUndefined();
    expect(resolveDirtyCloseTarget(sidebarRight, 't-diff')).toBeUndefined();

    sidebarDraftStore.updateDiffRightText(diff.diffId, 'edited-right');
    const diffTarget = resolveDirtyCloseTarget(sidebarRight, 't-diff');
    expect(diffTarget?.kind).toBe('conflict-diff');
    expect(diffTarget?.filename).toBe('a.ts');
    expect(diffTarget?.address).toBe(dirtyAddr);
    expect(diffTarget?.diff?.diffId).toBe(diff.diffId);
  });
});

describe('语言元数据、富预览判定与编辑器错误码映射边界', () => {
  it('覆盖全部语言分包后缀、大小写、Windows 路径、点文件与无后缀边界', () => {
    const mappedCases: ReadonlyArray<readonly [string, string, string | undefined, string]> = [
      ['src/index.ts', 'typescript', 'javascript', 'ts'],
      ['src/mod.mts', 'typescript', 'javascript', 'ts'],
      ['src/mod.cts', 'typescript', 'javascript', 'ts'],
      ['src/App.tsx', 'tsx', 'javascript', 'tsx'],
      ['src/app.js', 'javascript', 'javascript', 'js'],
      ['src/app.mjs', 'javascript', 'javascript', 'js'],
      ['src/app.cjs', 'javascript', 'javascript', 'js'],
      ['src/View.jsx', 'jsx', 'javascript', 'jsx'],
      ['data/config.jsonc', 'json', 'json', 'json'],
      ['logs/events.jsonl', 'json', 'json', 'json'],
      ['docs/guide.mdx', 'markdown', 'markdown', 'markdown'],
      ['C:\\repo\\CONFIG.YML', 'yaml', 'yaml', 'yaml'],
      ['pages/index.xhtml', 'html', 'html', 'html'],
      ['src/APP.VUE', 'vue', 'vue', 'vue'],
      ['styles/theme.scss', 'scss', 'css', 'scss'],
      ['scripts/run.pyi', 'python', 'python', 'python'],
      ['assets/icon.svg', 'svg', 'xml', 'svg'],
      ['db/schema.sql', 'sql', 'sql', 'sql'],
    ];

    for (const [filePath, label, languageKey, variant] of mappedCases) {
      expect(resolveEditorLanguageMeta(filePath)).toEqual({ label, languageKey, variant });
      expect(resolveLanguageLabel(filePath)).toBe(label);
    }

    // 点文件、无扩展名、未知扩展名、空串与尾点边界
    expect(resolveEditorLanguageMeta('.env')).toEqual({
      label: 'text',
      languageKey: undefined,
      variant: 'text',
    });
    expect(resolveEditorLanguageMeta('.eslintrc.json')).toEqual({
      label: 'json',
      languageKey: 'json',
      variant: 'json',
    });
    expect(resolveEditorLanguageMeta('Makefile')).toEqual({
      label: 'text',
      languageKey: undefined,
      variant: 'text',
    });
    expect(resolveEditorLanguageMeta('notes.txt')).toEqual({
      label: 'txt',
      languageKey: undefined,
      variant: 'txt',
    });
    expect(resolveEditorLanguageMeta('')).toEqual({
      label: 'text',
      languageKey: undefined,
      variant: 'text',
    });
    expect(resolveEditorLanguageMeta('trailing.')).toEqual({
      label: 'text',
      languageKey: undefined,
      variant: 'text',
    });
  });

  it('区分富预览后缀、推导默认渲染标签并映射全部文件读写错误码', () => {
    for (const file of [
      'README.md',
      'docs\\guide.MARKDOWN',
      'index.html',
      'page.htm',
      'icon.svg',
      'data.csv',
      'table.tsv',
    ]) {
      expect(hasRichPreview(file)).toBe(true);
    }
    for (const file of ['config.yaml', 'app.ts', 'package.json', '.md', '.env', 'Makefile', '']) {
      expect(hasRichPreview(file)).toBe(false);
    }

    expect(defaultRenderLabelForPath('README.md')).toBe('Markdown');
    expect(defaultRenderLabelForPath('guide.markdown')).toBe('Markdown');
    expect(defaultRenderLabelForPath('index.htm')).toBe('HTML');
    expect(defaultRenderLabelForPath('icon.SVG')).toBe('SVG');
    expect(defaultRenderLabelForPath('data.csv')).toBe('CSV');
    expect(defaultRenderLabelForPath('data.tsv')).toBe('TSV');
    expect(defaultRenderLabelForPath('custom.xml')).toBe('XML');
    expect(defaultRenderLabelForPath('Makefile')).toBe('');

    expect(errorKeyForCode('not-found')).toBe('sidebarFileTools.editor.error.notFound');
    expect(errorKeyForCode('permission-denied')).toBe(
      'sidebarFileTools.editor.error.permissionDenied',
    );
    expect(errorKeyForCode('too-large')).toBe('sidebarFileTools.editor.error.tooLarge');
    expect(errorKeyForCode('not-text')).toBe('sidebarFileTools.editor.error.notText');
    expect(errorKeyForCode('other')).toBe('sidebarFileTools.editor.error.unknown');
    expect(errorKeyForCode(undefined)).toBe('sidebarFileTools.editor.error.unknown');
  });
});
