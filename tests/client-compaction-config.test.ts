// 「上下文压缩配置」纯函数与边界测试：阈值校验与错误码映射。
import { describe, expect, it } from 'vitest';

import { compactionErrorKey, parseDraftThresholds } from '../src/client/compaction-config.tsx';

describe('输入校验与错误映射', () => {
  it('解析合法草稿并拒绝越界、非数字或倒挂输入', () => {
    expect(parseDraftThresholds('0.4', '0.05')).toEqual({
      thresholdRatio: 0.4,
      retainRatio: 0.05,
    });
    expect(parseDraftThresholds('1', '0.2')).toEqual({ thresholdRatio: 1, retainRatio: 0.2 });
    expect(parseDraftThresholds(' 0.75 ', ' 0.1 ')).toEqual({
      thresholdRatio: 0.75,
      retainRatio: 0.1,
    });
    expect(parseDraftThresholds('', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '')).toBeNull();
    expect(parseDraftThresholds('abc', '0.05')).toBeNull();
    expect(parseDraftThresholds('0', '0.05')).toBeNull();
    expect(parseDraftThresholds('-0.1', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.4', '0')).toBeNull();
    expect(parseDraftThresholds('1.2', '0.05')).toBeNull();
    expect(parseDraftThresholds('0.3', '0.3')).toBeNull();
    expect(parseDraftThresholds('0.3', '0.5')).toBeNull();
  });

  it('按错误码映射提示键', () => {
    expect(compactionErrorKey('invalid-request')).toBe('compactionConfig.error.invalid');
    expect(compactionErrorKey('unavailable')).toBe('compactionConfig.error.unavailable');
    expect(compactionErrorKey('apply-failed')).toBe('compactionConfig.error.apply');
    expect(compactionErrorKey('other')).toBe('compactionConfig.error.unknown');
    expect(compactionErrorKey(undefined)).toBe('compactionConfig.error.unknown');
  });
});
