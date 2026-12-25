// 「小工具」配置纯函数与边界测试：草稿构造、默认值补齐与差异写入计算。
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WIDGETS_DRAFT,
  widgetsConfigOps,
  widgetsDraftFromConfig,
} from '../src/client/widgets.tsx';

describe('小工具配置草稿与差异写入', () => {
  it('从宿主值生成草稿并按默认开启补齐缺省值与非法值', () => {
    expect(widgetsDraftFromConfig(undefined)).toEqual(DEFAULT_WIDGETS_DRAFT);
    expect(widgetsDraftFromConfig({})).toEqual(DEFAULT_WIDGETS_DRAFT);
    expect(widgetsDraftFromConfig({ restart: false, sweeper: 'invalid' })).toEqual({
      restart: false,
      sweeper: true,
    });
  });

  it('只提交差异字段，无变更时返回空列表', () => {
    const baseline = widgetsDraftFromConfig({ restart: true, sweeper: true });
    expect(widgetsConfigOps(baseline, baseline)).toEqual([]);
    expect(widgetsConfigOps({ restart: false, sweeper: true }, baseline)).toEqual([
      { op: 'set', path: ['restart'], value: false },
    ]);
    expect(widgetsConfigOps({ restart: false, sweeper: false }, baseline)).toEqual([
      { op: 'set', path: ['restart'], value: false },
      { op: 'set', path: ['sweeper'], value: false },
    ]);
  });
});
