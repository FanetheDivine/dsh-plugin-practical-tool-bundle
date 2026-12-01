// 官方功能状态测试：覆盖六项直接引入 DSH 宿主行的状态推导、条件停用行识别与 disabledRows 汇总。
import { describe, expect, it } from 'vitest';

import { FEATURE_IDS, FEATURES, featureOf } from '../src/official-features/catalog.ts';
import { readFeaturesSnapshot } from '../src/official-features/state.ts';
import type { FakeLoaderEntry } from './helpers.ts';
import { makeLoader } from './helpers.ts';

/** 正在运行的宿主行。 */
function activeRow(id: string): FakeLoaderEntry {
  return { id, disabled: false, fiber: { state: 2 } };
}

/** 已停用的宿主行。 */
function offRow(id: string): FakeLoaderEntry {
  return { id, disabled: true };
}

describe('official-features catalog 与状态快照', () => {
  it('清单固定为六项安全宿主行功能，不含 goal 与 task', () => {
    expect([...FEATURE_IDS]).toEqual([
      'schedule',
      'plan',
      'present',
      'harnessDevContext',
      'mcpResources',
      'workspaceDependencies',
    ]);
    expect(featureOf('goal')).toBeUndefined();
    expect(featureOf('task')).toBeUndefined();
    expect(FEATURES).toHaveLength(6);
  });

  it('任一受管宿主行运行即为开，全部停用为关并计入 disabledRows', () => {
    const loader = makeLoader([
      offRow('include:schedule'),
      activeRow('include:ui-schedule'),
      offRow('include:ui-plan'),
      activeRow('include:deliverable-file-references'),
      offRow('include:harness-dev-context'),
      activeRow('include:mcp-resources'),
      offRow('include:workspace-dependencies'),
    ]);
    const snap = readFeaturesSnapshot(loader, new Set(['ui-plan', 'harness-dev-context']));
    const byId = new Map(snap.features.map((f) => [f.id, f]));

    expect(byId.get('schedule')?.on).toBe(true);
    expect(byId.get('schedule')?.rows).toEqual([
      { id: 'schedule', status: 'disabled', profileDisabled: false },
      { id: 'ui-schedule', status: 'active', profileDisabled: false },
    ]);
    expect(byId.get('plan')?.on).toBe(false);
    expect(byId.get('plan')?.rows).toEqual([
      { id: 'ui-plan', status: 'disabled', profileDisabled: true },
    ]);
    expect(byId.get('harnessDevContext')?.on).toBe(false);
    // workspace-dependencies 未在 profile 显式禁用且是条件行 → conditional-off，不计入 disabledRows，unavailable 为 true
    expect(byId.get('workspaceDependencies')).toEqual({
      id: 'workspaceDependencies',
      on: false,
      unavailable: true,
      rows: [{ id: 'workspace-dependencies', status: 'conditional-off', profileDisabled: false }],
    });
    expect(snap.disabledRows).toEqual(['schedule', 'ui-plan', 'harness-dev-context']);
  });

  it('条件行若被用户显式写入 profile 禁用，则标记为 disabled 并允许恢复', () => {
    const loader = makeLoader([offRow('include:workspace-dependencies')]);
    const snap = readFeaturesSnapshot(loader, new Set(['workspace-dependencies']));
    const wd = snap.features.find((f) => f.id === 'workspaceDependencies');
    expect(wd).toEqual({
      id: 'workspaceDependencies',
      on: false,
      unavailable: false,
      rows: [{ id: 'workspace-dependencies', status: 'disabled', profileDisabled: true }],
    });
    expect(snap.disabledRows).toEqual(['workspace-dependencies']);
  });

  it('fiber 未进入 ACTIVE/LOADING 的行不算运行中，缺失行记为 missing', () => {
    const loader = makeLoader([{ id: 'include:ui-plan', disabled: false, fiber: { state: 0 } }]);
    const snap = readFeaturesSnapshot(loader);
    expect(snap.features.find((f) => f.id === 'plan')?.on).toBe(false);
    expect(snap.features.find((f) => f.id === 'present')).toEqual({
      id: 'present',
      on: false,
      unavailable: true,
      rows: [{ id: 'deliverable-file-references', status: 'missing', profileDisabled: false }],
    });
  });
});
