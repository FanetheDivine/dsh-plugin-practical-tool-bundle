// profile cordis.patch.yml 读写测试：在隔离临时目录验证禁用解析、注释保留、空文件、非法 YAML、条件行保护与重复 id 边界。
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  clearProfileDisableOverride,
  readProfileDisabledIds,
} from '../src/official-features/patch.ts';

const dirs: string[] = [];

/** 在临时目录创建一个 cordis.patch.yml 文件。 */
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
  it('重复 id 按最后一次布尔 disabled 生效，忽略 insert、空 id、非布尔与 !!js 条件', () => {
    const file = makeTempPatch(`\uFEFF# comment
- id: harness-dev-context
  disabled: true
- id: mcp-resources
  disabled: true
- id: mcp-resources
  disabled: false
- id: ui-plan
  disabled: false
- id: ui-plan
  disabled: true
- id: ui-plan
  config:
    keep: 1
- id: custom
  disabled: !!js "process.platform === 'win32'"
- id: ""
  disabled: true
- plain-scalar-item
- insert:
    - id: extra-row
      name: foo
      disabled: true
`);
    expect([...readProfileDisabledIds(file)].sort()).toEqual(['harness-dev-context', 'ui-plan']);
  });

  it('缺失路径、空文件、纯注释、非序列根与非法 YAML 均安全返回空集合', () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), 'official-patch-missing-'));
    dirs.push(emptyDir);
    expect([...readProfileDisabledIds(undefined)]).toEqual([]);
    expect([...readProfileDisabledIds(path.join(emptyDir, 'does-not-exist-patch.yml'))]).toEqual(
      [],
    );
    expect([...readProfileDisabledIds(makeTempPatch(''))]).toEqual([]);
    expect([...readProfileDisabledIds(makeTempPatch('# only comment\n'))]).toEqual([]);
    expect([...readProfileDisabledIds(makeTempPatch('id: ui-plan\ndisabled: true\n'))]).toEqual([]);
    expect([...readProfileDisabledIds(makeTempPatch('- id: [broken\n  disabled: true\n'))]).toEqual(
      [],
    );
  });
});

describe('clearProfileDisableOverride', () => {
  it('删除纯 id+disabled 覆写条目并保留注释与其他条目，绝不写入 disabled: false', async () => {
    const file = makeTempPatch(`# header
# before removed
- id: workspace-dependencies
  disabled: true
# before sibling
- id: harness-dev-context
  disabled: true
`);
    const changed = await clearProfileDisableOverride(file, 'workspace-dependencies');
    expect(changed).toBe(true);
    const next = readFileSync(file, 'utf8');
    expect(next).toContain('# header');
    expect(next).toContain('# before removed');
    expect(next).toContain('# before sibling');
    expect(next).toContain('harness-dev-context');
    expect(next).not.toContain('workspace-dependencies');
    expect(next).not.toContain('disabled: false');
  });

  it('删除唯一或末尾纯开关条目时仍保留其前置注释', async () => {
    const onlyFile = makeTempPatch(`# sole comment
- id: workspace-dependencies
  disabled: true
`);
    expect(await clearProfileDisableOverride(onlyFile, 'workspace-dependencies')).toBe(true);
    const onlyNext = readFileSync(onlyFile, 'utf8');
    expect(onlyNext).toContain('# sole comment');
    expect(onlyNext).not.toContain('workspace-dependencies');

    const tailFile = makeTempPatch(`- id: harness-dev-context
  disabled: true
# tail comment
- id: workspace-dependencies
  disabled: true
`);
    expect(await clearProfileDisableOverride(tailFile, 'workspace-dependencies')).toBe(true);
    const tailNext = readFileSync(tailFile, 'utf8');
    expect(tailNext).toContain('# tail comment');
    expect(tailNext).toContain('harness-dev-context');
    expect(tailNext).not.toContain('workspace-dependencies');
  });

  it('条目含额外字段或 YAML 锚点时仅删除 disabled 键，保留 config 与锚点且不改 insert', async () => {
    const file = makeTempPatch(`- id: workspace-dependencies
  disabled: true
  config:
    source: /opt/runtime
- &wd-anchor
  id: workspace-dependencies
  disabled: true
- insert:
    - id: workspace-dependencies
      disabled: true
`);
    const changed = await clearProfileDisableOverride(file, 'workspace-dependencies');
    expect(changed).toBe(true);
    const next = readFileSync(file, 'utf8');
    expect(next).toContain('source: /opt/runtime');
    expect(next).toContain('&wd-anchor');
    expect(next).toContain('insert:');
    expect(next).not.toContain('disabled: false');
    // 顶层重复覆写全部清除，只剩 insert 内受保护的 disabled: true
    expect([...readProfileDisabledIds(file)]).toEqual([]);
    expect(next.match(/disabled:/g)).toHaveLength(1);
  });

  it('重复 id 的多条覆写一次全部清除，二次调用返回 false', async () => {
    const file = makeTempPatch(`- id: workspace-dependencies
  disabled: true
- id: harness-dev-context
  disabled: true
- id: workspace-dependencies
  disabled: false
`);
    expect(await clearProfileDisableOverride(file, 'workspace-dependencies')).toBe(true);
    const next = readFileSync(file, 'utf8');
    expect(next).not.toContain('workspace-dependencies');
    expect(next).toContain('harness-dev-context');
    expect(await clearProfileDisableOverride(file, 'workspace-dependencies')).toBe(false);
  });

  it('文件缺失、无匹配行或匹配行不含 disabled 时返回 false 且不改写文件', async () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), 'official-patch-clear-'));
    dirs.push(emptyDir);
    expect(
      await clearProfileDisableOverride(
        path.join(emptyDir, 'missing-clear-patch.yml'),
        'workspace-dependencies',
      ),
    ).toBe(false);

    const original = `- id: harness-dev-context\n  disabled: true\n- id: workspace-dependencies\n  config:\n    mode: auto\n`;
    const file = makeTempPatch(original);
    expect(await clearProfileDisableOverride(file, 'workspace-dependencies')).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('空文件、非序列 YAML 与非法 YAML 语法时明确抛错', async () => {
    await expect(
      clearProfileDisableOverride(makeTempPatch(''), 'workspace-dependencies'),
    ).rejects.toThrow(/Profile patch must be a YAML sequence/);

    await expect(
      clearProfileDisableOverride(
        makeTempPatch('id: workspace-dependencies\ndisabled: true\n'),
        'workspace-dependencies',
      ),
    ).rejects.toThrow(/Profile patch must be a YAML sequence/);

    await expect(
      clearProfileDisableOverride(
        makeTempPatch('- id: [broken\n  disabled: true\n'),
        'workspace-dependencies',
      ),
    ).rejects.toThrow();
  });
});
