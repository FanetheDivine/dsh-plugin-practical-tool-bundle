// 行导航协调纯逻辑单测：行号规范化、越界钳制、导航键解析与 revision 状态机迁移。
import { describe, expect, it } from 'vitest';

import {
  clampLineNumber,
  LineNavigationTracker,
  normalizeNavigationLine,
  resolveNavigationKey,
} from '../src/client/sidebar-file-tools/line-navigation.ts';

describe('line-navigation 纯函数', () => {
  it('规范化导航行号并拒绝空值、非数字、零、负数与非安全整数', () => {
    expect(normalizeNavigationLine(1)).toBe(1);
    expect(normalizeNavigationLine(42)).toBe(42);
    expect(normalizeNavigationLine(10.9)).toBe(10);

    expect(normalizeNavigationLine(undefined)).toBeUndefined();
    expect(normalizeNavigationLine(null)).toBeUndefined();
    expect(normalizeNavigationLine(0)).toBeUndefined();
    expect(normalizeNavigationLine(0.5)).toBeUndefined();
    expect(normalizeNavigationLine(-3)).toBeUndefined();
    expect(normalizeNavigationLine(Number.NaN)).toBeUndefined();
    expect(normalizeNavigationLine(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(normalizeNavigationLine(Number.MAX_SAFE_INTEGER + 1)).toBeUndefined();
    expect(normalizeNavigationLine('10')).toBeUndefined();
    expect(normalizeNavigationLine({ line: 10 })).toBeUndefined();
  });

  it('按文档总行数钳制目标行号至有效范围', () => {
    expect(clampLineNumber(25, 100)).toBe(25);
    expect(clampLineNumber(0, 100)).toBe(1);
    expect(clampLineNumber(-10, 100)).toBe(1);
    expect(clampLineNumber(999, 50)).toBe(50);
    expect(clampLineNumber(12.8, 50)).toBe(12);
    expect(clampLineNumber(5, 0)).toBe(1);
    expect(clampLineNumber(5, -4)).toBe(1);
  });

  it('组合有效 tabId 与 resourceAddress 隔离跨会话同 tabId 及同文件副本标签页，缺省时回退可用标识', () => {
    expect(resolveNavigationKey('tab-1', 'dsh-resource://file/session/s1/a.ts')).toBe(
      'tab:tab-1::dsh-resource://file/session/s1/a.ts',
    );
    expect(resolveNavigationKey('  tab-2  ', '  dsh-resource://file/session/s1/a.ts  ')).toBe(
      'tab:tab-2::dsh-resource://file/session/s1/a.ts',
    );

    // 跨会话同序号 tabId 必须生成不同导航键
    const s1Key = resolveNavigationKey('tab2', 'dsh-resource://file/session/s1/README.md');
    const s2Key = resolveNavigationKey('tab2', 'dsh-resource://file/session/s2/guide.md');
    expect(s1Key).not.toBe(s2Key);

    // 同会话同文件副本标签页必须生成不同导航键
    const dup1 = resolveNavigationKey('tab2', 'dsh-resource://file/session/s1/guide.md');
    const dup2 = resolveNavigationKey('tab3', 'dsh-resource://file/session/s1/guide.md');
    expect(dup1).not.toBe(dup2);

    // 任一字段缺失或空白时的回退行为
    expect(resolveNavigationKey('tab-only', '')).toBe('tab:tab-only');
    expect(resolveNavigationKey('tab-only', '   ')).toBe('tab:tab-only');
    expect(resolveNavigationKey('', 'dsh-resource://file/s/a.ts')).toBe(
      'addr:dsh-resource://file/s/a.ts',
    );
    expect(resolveNavigationKey('   ', 'dsh-resource://file/s/a.ts')).toBe(
      'addr:dsh-resource://file/s/a.ts',
    );
    expect(resolveNavigationKey(undefined, 'dsh-resource://file/s/a.ts')).toBe(
      'addr:dsh-resource://file/s/a.ts',
    );
  });
});

describe('LineNavigationTracker 状态机', () => {
  it('首次打开未加载文件时等待正文与编辑器就绪后再定位，并按 revision 防止重挂重复触发', () => {
    const tracker = new LineNavigationTracker();
    const key = 'tab:doc-1';

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: false,
        draftFailed: false,
        editorReady: false,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'wait' });

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: false,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'wait' });

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: false,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'wait' });

    const ready = tracker.plan({
      key,
      revision: 1,
      rawLine: 60,
      draftLoaded: true,
      draftFailed: false,
      editorReady: true,
      previewDraft: false,
    });
    expect(ready).toEqual({ kind: 'reveal', line: 60, revision: 1 });

    tracker.commit(key, 1, 60);

    // 切换 Tab 重挂后 revision 未变化，跳过重复定位
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });
  });

  it('revision 递增后即使目标行号相同也重新触发定位', () => {
    const tracker = new LineNavigationTracker();
    const key = 'tab:doc-1';

    tracker.commit(key, 1, 60);

    expect(
      tracker.plan({
        key,
        revision: 2,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 60, revision: 2 });

    tracker.commit(key, 2, 60);
    expect(
      tracker.plan({
        key,
        revision: 2,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });
  });

  it('草稿渲染预览态收到带有效行号的新导航时先退出预览且不提前消费 revision', () => {
    const tracker = new LineNavigationTracker();
    const key = 'tab:md-1';

    expect(
      tracker.plan({
        key,
        revision: 3,
        rawLine: 18,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: true,
      }),
    ).toEqual({ kind: 'exit-preview' });

    // 退出预览后下一帧应正常触发定位
    expect(
      tracker.plan({
        key,
        revision: 3,
        rawLine: 18,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 18, revision: 3 });
  });

  it('非法行号或文件加载失败时直接结算导航，防止残留挂起', () => {
    const tracker = new LineNavigationTracker();
    const key = 'tab:err-1';

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 0,
        draftLoaded: false,
        draftFailed: false,
        editorReady: false,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'settle', revision: 1 });
    tracker.commit(key, 1);

    expect(
      tracker.plan({
        key,
        revision: 2,
        rawLine: 30,
        draftLoaded: false,
        draftFailed: true,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'settle', revision: 2 });
    tracker.commit(key, 2);

    expect(
      tracker.plan({
        key,
        revision: 2,
        rawLine: 30,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });
  });

  it('无数字 revision 时按目标行号降级去重并在行号清空或变化时恢复触发', () => {
    const tracker = new LineNavigationTracker();
    const key = 'addr:dsh-resource://file/s/a.ts';

    expect(
      tracker.plan({
        key,
        revision: undefined,
        rawLine: 15,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 15, revision: undefined });
    tracker.commit(key, undefined, 15);

    expect(
      tracker.plan({
        key,
        revision: undefined,
        rawLine: 15,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });

    expect(
      tracker.plan({
        key,
        revision: undefined,
        rawLine: 25,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 25, revision: undefined });
    tracker.commit(key, undefined, 25);

    // 清空行号后允许重新定位回 25
    expect(
      tracker.plan({
        key,
        revision: undefined,
        rawLine: undefined,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'settle', revision: undefined });
    tracker.commit(key, undefined);

    expect(
      tracker.plan({
        key,
        revision: undefined,
        rawLine: 25,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 25, revision: undefined });
  });

  it('多 Tab 键互相隔离且 clear 与 reset 可正确清理状态', () => {
    const tracker = new LineNavigationTracker();
    tracker.commit('tab:a', 5, 10);
    tracker.commit('tab:b', 5, 20);

    tracker.clear('tab:a');
    expect(
      tracker.plan({
        key: 'tab:a',
        revision: 5,
        rawLine: 10,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 10, revision: 5 });

    expect(
      tracker.plan({
        key: 'tab:b',
        revision: 5,
        rawLine: 20,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });

    tracker.reset();
    expect(
      tracker.plan({
        key: 'tab:b',
        revision: 5,
        rawLine: 20,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 20, revision: 5 });
  });

  it('preservePreview 为 true 时在草稿渲染预览态跳过 exit-preview 并仅等待正文就绪', () => {
    const tracker = new LineNavigationTracker();
    const key = 'tab:md-draft';

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 42,
        draftLoaded: false,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'wait' });

    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 42,
        draftLoaded: true,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'reveal', line: 42, revision: 1 });

    tracker.commit(key, 1, 42);
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 42,
        draftLoaded: true,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'noop' });

    // 无 revision 降级路径同样保留草稿渲染预览态
    const noRevKey = 'addr:dsh-resource://file/s/guide.md';
    expect(
      tracker.plan({
        key: noRevKey,
        revision: undefined,
        rawLine: 12,
        draftLoaded: false,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'wait' });

    expect(
      tracker.plan({
        key: noRevKey,
        revision: undefined,
        rawLine: 12,
        draftLoaded: true,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'reveal', line: 12, revision: undefined });

    tracker.commit(noRevKey, undefined, 12);
    expect(
      tracker.plan({
        key: noRevKey,
        revision: undefined,
        rawLine: 12,
        draftLoaded: true,
        draftFailed: false,
        editorReady: false,
        previewDraft: true,
        preservePreview: true,
      }),
    ).toEqual({ kind: 'noop' });

    // preservePreview 为 false 时维持退出预览态行为
    expect(
      tracker.plan({
        key: 'tab:html-1',
        revision: 2,
        rawLine: 8,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: true,
        preservePreview: false,
      }),
    ).toEqual({ kind: 'exit-preview' });
  });

  it('不同会话共享相同 tabId 时，会话 1 提交 revision 1 不会吞掉会话 2 的首次行号导航', () => {
    const tracker = new LineNavigationTracker();
    const s1Key = resolveNavigationKey('tab2', 'dsh-resource://file/session/s1/README.md');
    const s2Key = resolveNavigationKey('tab2', 'dsh-resource://file/session/s2/constitution.md');

    const s1Action = tracker.plan({
      key: s1Key,
      revision: 1,
      rawLine: undefined,
      draftLoaded: true,
      draftFailed: false,
      editorReady: true,
      previewDraft: false,
    });
    expect(s1Action).toEqual({ kind: 'settle', revision: 1 });
    tracker.commit(s1Key, 1);

    const s2Action = tracker.plan({
      key: s2Key,
      revision: 1,
      rawLine: 60,
      draftLoaded: true,
      draftFailed: false,
      editorReady: true,
      previewDraft: false,
    });
    expect(s2Action).toEqual({ kind: 'reveal', line: 60, revision: 1 });
  });

  it('bindSignal 在标签页生命周期中止、换绑新信号或输入已中止信号时清理状态，且 clear/reset 后旧信号不再误删', () => {
    const tracker = new LineNavigationTracker();
    const key = resolveNavigationKey('tab2', 'dsh-resource://file/session/s1/guide.md');

    // undefined 信号安全跳过
    tracker.bindSignal(key, undefined);
    tracker.commit(key, 1, 60);

    // 绑定活跃信号并重复绑定同一实例保持幂等
    const c1 = new AbortController();
    tracker.bindSignal(key, c1.signal);
    tracker.bindSignal(key, c1.signal);
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });

    // 标签页关闭触发 abort 后清理已消费记录，允许同键恢复后重新触发 revision 1
    c1.abort();
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 60, revision: 1 });

    // 新生命周期提交后，若在旧信号中止前直接换绑新信号，同样清空旧状态并解除旧监听
    const c2 = new AbortController();
    tracker.bindSignal(key, c2.signal);
    tracker.commit(key, 1, 60);

    const c3 = new AbortController();
    tracker.bindSignal(key, c3.signal);
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 60, revision: 1 });
    tracker.commit(key, 1, 60);

    // 旧信号 c2 延后中止不应影响 c3 对应的已提交状态
    c2.abort();
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });

    // 传入已中止的 signal 立即清理该键状态
    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    tracker.bindSignal(key, alreadyAborted.signal);
    expect(
      tracker.plan({
        key,
        revision: 1,
        rawLine: 60,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'reveal', line: 60, revision: 1 });

    // clear 与 reset 解除监听，确保已解绑信号后续中止不误删新写入状态
    const c4 = new AbortController();
    tracker.bindSignal(key, c4.signal);
    tracker.commit(key, 2, 70);
    tracker.clear(key);
    tracker.commit(key, 2, 70);
    c4.abort();
    expect(
      tracker.plan({
        key,
        revision: 2,
        rawLine: 70,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });

    const c5 = new AbortController();
    tracker.bindSignal(key, c5.signal);
    tracker.reset();
    tracker.commit(key, 3, 80);
    c5.abort();
    expect(
      tracker.plan({
        key,
        revision: 3,
        rawLine: 80,
        draftLoaded: true,
        draftFailed: false,
        editorReady: true,
        previewDraft: false,
      }),
    ).toEqual({ kind: 'noop' });
  });
});
