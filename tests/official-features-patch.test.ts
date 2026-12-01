// profile cordis.patch.yml 读写辅助测试：解析显式禁用行，以及安全清除条件行覆写（不写 disabled: false）。
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  clearProfileDisableOverride,
  readProfileDisabledIds,
} from '../src/official-features/patch.ts';

const dirs: string[] = [];

function makeTempPatch(content: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'official-patch-'));
  dirs.push(dir);
  const file = path.join(dir, 'cordis.patch.yml');
  writeFileSync(file, content, 'utf8');
  return file;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('readProfileDisabledIds', () => {
  it('按最后一次匹配读取显式 disabled: true 的行 id，忽略 insert 与 disabled: false', () => {
    const file = makeTempPatch(`# comment
- id: harness-dev-context
  disabled: true
- id: mcp-resources
  disabled: true
- id: mcp-resources
  disabled: false
- id: custom
  disabled: !!js "process.platform === 'win32'"
- insert:
    - id: extra-row
      name: foo
      disabled: true
`);
    expect([...readProfileDisabledIds(file)]).toEqual(['harness-dev-context']);
  });

  it('文件缺失或路径为 undefined 时返回空集合', () => {
    expect([...readProfileDisabledIds(undefined)]).toEqual([]);
    expect([...readProfileDisabledIds(path.join(tmpdir(), 'does-not-exist-patch.yml'))]).toEqual(
      [],
    );
  });
});

describe('clearProfileDisableOverride', () => {
  it('删除纯 id+disabled 覆写条目并保留其他行与注释，不写 disabled: false', async () => {
    const file = makeTempPatch(`# header
- id: harness-dev-context
  disabled: true
- id: workspace-dependencies
  disabled: true
`);
    const changed = await clearProfileDisableOverride(file, 'workspace-dependencies');
    expect(changed).toBe(true);
    const next = readFileSync(file, 'utf8');
    expect(next).toContain('harness-dev-context');
    expect(next).not.toContain('workspace-dependencies');
    expect(next).not.toContain('disabled: false');
  });

  it('条目含额外字段时只删除 disabled 键，保留 config', async () => {
    const file = makeTempPatch(`- id: workspace-dependencies
  disabled: true
  config:
    source: /opt/runtime
`);
    const changed = await clearProfileDisableOverride(file, 'workspace-dependencies');
    expect(changed).toBe(true);
    const next = readFileSync(file, 'utf8');
    expect(next).toContain('workspace-dependencies');
    expect(next).toContain('source: /opt/runtime');
    expect(next).not.toContain('disabled');
  });

  it('没有匹配覆写时返回 false 且不改写文件', async () => {
    const original = `- id: harness-dev-context\n  disabled: true\n`;
    const file = makeTempPatch(original);
    expect(await clearProfileDisableOverride(file, 'workspace-dependencies')).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe(original);
  });
});
