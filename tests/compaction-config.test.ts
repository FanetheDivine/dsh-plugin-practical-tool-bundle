// 压缩参数配置纯逻辑测试：比例与阈值校验、配置规范化边界、服务快照读取与写入状态分支。
import { describe, expect, it } from 'vitest';

import {
  type CompactionLoaderEntryLike,
  type ConfigEditorEntryLike,
  type ConfigEditorLike,
  createCompactionConfigService,
  DEFAULT_COMPACTION_CONFIG,
  DEFAULT_RETAIN_RATIO,
  DEFAULT_THRESHOLD_RATIO,
  isValidRatio,
  parseCompactionThresholds,
  readConfigEditor,
  readThresholdsFromConfig,
} from '../src/compaction-config.ts';
import { ROW_IDS } from '../src/rows.ts';
import type { Context } from '../src/types.ts';

/** 造一条 loader 条目。 */
function makeLoaderEntry(
  overrides: Partial<CompactionLoaderEntryLike> = {},
): CompactionLoaderEntryLike {
  return {
    id: `include:${ROW_IDS.officialFeatures}`,
    disabled: false,
    fiber: { state: 2 },
    ...overrides,
  };
}

/** 造一条可编辑的 configEditor 条目与内存持久化桩。 */
function makeEditor(
  initial: Record<string, unknown> = {},
  options: {
    entries?: readonly ConfigEditorEntryLike[];
    editError?: unknown;
  } = {},
) {
  let stored: Record<string, unknown> = { ...initial };
  const editCalls: Array<Record<string, unknown>> = [];
  const defaultEntry: ConfigEditorEntryLike = {
    id: `include:${ROW_IDS.officialFeatures}`,
    options: {
      id: ROW_IDS.officialFeatures,
      get config() {
        return stored;
      },
    },
  };
  const editor: ConfigEditorLike = {
    entries: () => options.entries ?? [defaultEntry],
    async edit(_entry, change) {
      if (options.editError !== undefined) throw options.editError;
      const next = change({ ...stored }, { compaction: { ...DEFAULT_COMPACTION_CONFIG } });
      editCalls.push(next);
      stored = next;
    },
  };
  return { editor, editCalls, getStored: () => stored };
}

describe('isValidRatio', () => {
  it('接受落在 (0, 1] 的有限正数', () => {
    expect(isValidRatio(Number.MIN_VALUE)).toBe(true);
    expect(isValidRatio(0.05)).toBe(true);
    expect(isValidRatio(0.4)).toBe(true);
    expect(isValidRatio(1)).toBe(true);
  });

  it('拒绝 0、负数、超界、NaN、Infinity 与非数字', () => {
    expect(isValidRatio(0)).toBe(false);
    expect(isValidRatio(-0)).toBe(false);
    expect(isValidRatio(-0.01)).toBe(false);
    expect(isValidRatio(1.0001)).toBe(false);
    expect(isValidRatio(Number.NaN)).toBe(false);
    expect(isValidRatio(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidRatio(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isValidRatio('0.4')).toBe(false);
    expect(isValidRatio(null)).toBe(false);
    expect(isValidRatio(undefined)).toBe(false);
    expect(isValidRatio(true)).toBe(false);
    expect(isValidRatio({})).toBe(false);
  });
});

describe('parseCompactionThresholds', () => {
  it('提取合法阈值对并忽略额外未知字段', () => {
    expect(
      parseCompactionThresholds({ thresholdRatio: 0.6, retainRatio: 0.1, extra: 'ignored' }),
    ).toEqual({
      thresholdRatio: 0.6,
      retainRatio: 0.1,
    });
    expect(parseCompactionThresholds({ thresholdRatio: 1, retainRatio: 0.999 })).toEqual({
      thresholdRatio: 1,
      retainRatio: 0.999,
    });
  });

  it('拒绝 retainRatio >= thresholdRatio、越界、缺字段、非数字与非对象', () => {
    // 相等或倒挂
    expect(parseCompactionThresholds({ thresholdRatio: 0.4, retainRatio: 0.4 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: 0.2, retainRatio: 0.3 })).toBeUndefined();
    // 负数、0、超界、NaN、Infinity
    expect(parseCompactionThresholds({ thresholdRatio: 0, retainRatio: 0.05 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: -0.5, retainRatio: 0.05 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: 1.2, retainRatio: 0.1 })).toBeUndefined();
    expect(
      parseCompactionThresholds({ thresholdRatio: 0.5, retainRatio: Number.NaN }),
    ).toBeUndefined();
    expect(
      parseCompactionThresholds({ thresholdRatio: Number.POSITIVE_INFINITY, retainRatio: 0.1 }),
    ).toBeUndefined();
    // 非数字与缺字段
    expect(parseCompactionThresholds({ thresholdRatio: '0.6', retainRatio: 0.1 })).toBeUndefined();
    expect(parseCompactionThresholds({ thresholdRatio: 0.6 })).toBeUndefined();
    expect(parseCompactionThresholds({ retainRatio: 0.1 })).toBeUndefined();
    expect(parseCompactionThresholds({})).toBeUndefined();
    // 非对象
    expect(parseCompactionThresholds(null)).toBeUndefined();
    expect(parseCompactionThresholds(undefined)).toBeUndefined();
    expect(parseCompactionThresholds([0.6, 0.1])).toBeUndefined();
  });
});

describe('readThresholdsFromConfig', () => {
  it('优先从嵌套 compaction 读取，其次从扁平配置读取', () => {
    expect(
      readThresholdsFromConfig({
        compaction: { thresholdRatio: 0.5, retainRatio: 0.08 },
        thresholdRatio: 0.9,
        retainRatio: 0.2,
      }),
    ).toEqual({
      thresholdRatio: 0.5,
      retainRatio: 0.08,
    });

    expect(readThresholdsFromConfig({ thresholdRatio: 0.6, retainRatio: 0.1 })).toEqual({
      thresholdRatio: 0.6,
      retainRatio: 0.1,
    });

    // compaction 非对象时回落读取顶层扁平字段
    expect(
      readThresholdsFromConfig({ compaction: null, thresholdRatio: 0.7, retainRatio: 0.12 }),
    ).toEqual({
      thresholdRatio: 0.7,
      retainRatio: 0.12,
    });
  });

  it('单字段缺失或非法时逐项回落默认值，若合并后 retainRatio >= thresholdRatio 则整组回落默认', () => {
    expect(readThresholdsFromConfig({ thresholdRatio: 0.75 })).toEqual({
      thresholdRatio: 0.75,
      retainRatio: DEFAULT_RETAIN_RATIO,
    });
    expect(readThresholdsFromConfig({ retainRatio: 0.15 })).toEqual({
      thresholdRatio: DEFAULT_THRESHOLD_RATIO,
      retainRatio: 0.15,
    });
    expect(readThresholdsFromConfig({ thresholdRatio: Number.NaN, retainRatio: 0.1 })).toEqual({
      thresholdRatio: DEFAULT_THRESHOLD_RATIO,
      retainRatio: 0.1,
    });

    // thresholdRatio 合法但 <= 默认 retainRatio(0.05) -> 整组回落默认
    expect(readThresholdsFromConfig({ thresholdRatio: 0.05 })).toEqual(DEFAULT_COMPACTION_CONFIG);
    // retainRatio 合法但 >= 默认 thresholdRatio(0.4) -> 整组回落默认
    expect(readThresholdsFromConfig({ retainRatio: 0.4 })).toEqual(DEFAULT_COMPACTION_CONFIG);
    // 两者均在 (0, 1] 但倒挂 -> 整组回落默认
    expect(readThresholdsFromConfig({ thresholdRatio: 0.2, retainRatio: 0.3 })).toEqual(
      DEFAULT_COMPACTION_CONFIG,
    );
  });

  it('非对象或空配置返回默认值新副本', () => {
    for (const input of [undefined, null, {}, [], '0.4', 42]) {
      const result = readThresholdsFromConfig(input);
      expect(result).toEqual(DEFAULT_COMPACTION_CONFIG);
      expect(result).not.toBe(DEFAULT_COMPACTION_CONFIG);
    }
  });
});

describe('readConfigEditor', () => {
  it('服务存在且含 edit 函数时返回，否则返回 undefined', () => {
    const { editor } = makeEditor();
    const fakeCtx = (value: unknown) => ({ get: () => value }) as unknown as Context;

    expect(readConfigEditor(fakeCtx(editor))).toBe(editor);
    expect(readConfigEditor(fakeCtx(undefined))).toBeUndefined();
    expect(readConfigEditor(fakeCtx({ entries: () => [] }))).toBeUndefined();
  });
});

describe('createCompactionConfigService 快照与更新边界', () => {
  it('快照按 loader > editor > initialConfig > defaults 优先级读取，且精确匹配优先于组前缀', () => {
    const { editor } = makeEditor({ compaction: { thresholdRatio: 0.7, retainRatio: 0.1 } });
    const service = createCompactionConfigService({
      loader: () => ({
        entries: () => [
          makeLoaderEntry({
            id: `include:${ROW_IDS.officialFeatures}`,
            options: { config: { compaction: { thresholdRatio: 0.8, retainRatio: 0.2 } } },
          }),
          makeLoaderEntry({
            id: ROW_IDS.officialFeatures,
            fiber: { state: 1 },
            options: { config: { compaction: { thresholdRatio: 0.65, retainRatio: 0.15 } } },
          }),
        ],
      }),
      configEditor: () => editor,
      initialConfig: { compaction: { thresholdRatio: 0.9, retainRatio: 0.3 } },
    });

    expect(service.snapshot()).toEqual({
      available: true,
      writable: true,
      config: { thresholdRatio: 0.65, retainRatio: 0.15 },
      defaults: DEFAULT_COMPACTION_CONFIG,
    });

    // loader 缺失条目时可用且回落读取 editor 配置；均无时读取 initialConfig
    const fallbackEditor = createCompactionConfigService({
      loader: () => ({ entries: () => [] }),
      configEditor: () => editor,
      initialConfig: { compaction: { thresholdRatio: 0.9, retainRatio: 0.3 } },
    });
    expect(fallbackEditor.snapshot()).toEqual({
      available: true,
      writable: true,
      config: { thresholdRatio: 0.7, retainRatio: 0.1 },
      defaults: DEFAULT_COMPACTION_CONFIG,
    });

    const fallbackInitial = createCompactionConfigService({
      loader: () => undefined,
      configEditor: () => undefined,
      initialConfig: { compaction: { thresholdRatio: 0.55, retainRatio: 0.1 } },
    });
    expect(fallbackInitial.snapshot()).toEqual({
      available: true,
      writable: false,
      config: { thresholdRatio: 0.55, retainRatio: 0.1 },
      defaults: DEFAULT_COMPACTION_CONFIG,
    });
  });

  it('行停用、fiber 非运行态、缺少 configEditor 或缺少可编辑条目时正确反映可用/可写并拒绝更新', async () => {
    const { editor, editCalls } = makeEditor();

    const disabledService = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry({ disabled: true })] }),
      configEditor: () => editor,
    });
    expect(disabledService.snapshot()).toMatchObject({ available: false, writable: false });
    expect(await disabledService.update({ thresholdRatio: 0.6, retainRatio: 0.1 })).toMatchObject({
      ok: false,
      error: 'unavailable',
    });

    const pendingService = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry({ fiber: { state: 0 } })] }),
      configEditor: () => editor,
    });
    expect(pendingService.snapshot()).toMatchObject({ available: false, writable: false });
    expect(await pendingService.update({ thresholdRatio: 0.6, retainRatio: 0.1 })).toMatchObject({
      ok: false,
      error: 'unavailable',
    });

    const noEditorService = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry()] }),
      configEditor: () => undefined,
    });
    expect(noEditorService.snapshot()).toMatchObject({ available: true, writable: false });
    expect(await noEditorService.update({ thresholdRatio: 0.6, retainRatio: 0.1 })).toMatchObject({
      ok: false,
      error: 'unavailable',
    });

    const noEntryEditor = makeEditor({}, { entries: [] });
    const noEntryService = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry()] }),
      configEditor: () => noEntryEditor.editor,
    });
    expect(noEntryService.snapshot()).toMatchObject({ available: true, writable: false });
    expect(await noEntryService.update({ thresholdRatio: 0.6, retainRatio: 0.1 })).toMatchObject({
      ok: false,
      error: 'unavailable',
    });

    expect(editCalls).toHaveLength(0);
  });

  it('更新保留同级配置与 compaction 其他字段、更新后快照立即生效；非法输入与写失败不污染状态', async () => {
    const { editor, editCalls, getStored } = makeEditor({
      compaction: { thresholdRatio: 0.4, retainRatio: 0.05, customFlag: true },
      sibling: { keep: 'yes' },
    });
    const service = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry()] }),
      configEditor: () => editor,
    });

    // 非法输入返回 invalid-request 且不写
    expect(await service.update({ thresholdRatio: 0.3, retainRatio: 0.5 })).toEqual({
      ok: false,
      error: 'invalid-request',
    });
    expect(editCalls).toHaveLength(0);

    // 合法写入合并保留同级与子字段
    expect(await service.update({ thresholdRatio: 0.55, retainRatio: 0.1 })).toEqual({ ok: true });
    expect(getStored()).toEqual({
      compaction: { thresholdRatio: 0.55, retainRatio: 0.1, customFlag: true },
      sibling: { keep: 'yes' },
    });
    expect(service.snapshot().config).toEqual({ thresholdRatio: 0.55, retainRatio: 0.1 });

    // configEditor 抛错返回 apply-failed 且不覆盖快照
    const failing = makeEditor(
      { compaction: { thresholdRatio: 0.4, retainRatio: 0.05 } },
      { editError: new Error('overridden') },
    );
    const failService = createCompactionConfigService({
      loader: () => ({ entries: () => [makeLoaderEntry()] }),
      configEditor: () => failing.editor,
    });
    expect(await failService.update({ thresholdRatio: 0.6, retainRatio: 0.1 })).toEqual({
      ok: false,
      error: 'apply-failed',
      message: 'overridden',
    });
    expect(failService.snapshot().config).toEqual({ thresholdRatio: 0.4, retainRatio: 0.05 });
  });
});
