// 宿主依赖版本测试：断言 package.json 的 @deepseek-ai/dsh-* 依赖版本一致，
// 且每个直接依赖及锁文件中列出的 dsh 条目均以同版本列入 pnpm-workspace.yaml 的 minimumReleaseAgeExclude。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

/** 仓库根目录（tests/ 的上一级）。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** dsh 子包的包名前缀。 */
const DSH_PREFIX = '@deepseek-ai/dsh-';

/** DeepSeek 作用域前缀（含 cordis / cosmokit / schemastery 等传递 peer 依赖）。 */
const DEEPSEEK_PREFIX = '@deepseek-ai/';

/** 确切版本号：不含 ~、^、范围与通配符。 */
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** 收集 package.json 各依赖字段中的 dsh 子包及其版本。 */
function readDshDependencies(): Map<string, string> {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  const deps = new Map<string, string>();
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    const record = (pkg[field] ?? {}) as Record<string, string>;
    for (const [name, version] of Object.entries(record)) {
      if (name.startsWith(DSH_PREFIX)) deps.set(name, version);
    }
  }
  return deps;
}

/** 读取 pnpm-workspace.yaml 中 minimumReleaseAgeExclude 列表的条目。 */
function readMinimumReleaseAgeExclude(): string[] {
  const lines = readFileSync(path.join(ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => /^minimumReleaseAgeExclude:\s*$/.test(line));
  if (start < 0) return [];
  const entries: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const item = /^\s+-\s+['"]?([^'"\s]+)['"]?\s*$/.exec(line);
    if (item) {
      entries.push(item[1]);
      continue;
    }
    if (line.trim() !== '' && !/^\s/.test(line)) break;
  }
  return entries;
}

/** 读取 pnpm-lock.yaml 中已解析的 `@deepseek-ai/*` 包（`<包名>@<版本>`）。 */
function readLockedDeepseekPackages(): Set<string> {
  const lock = parseYaml(readFileSync(path.join(ROOT, 'pnpm-lock.yaml'), 'utf8')) as {
    packages?: Record<string, unknown>;
  };
  const entries = new Set<string>();
  for (const key of Object.keys(lock.packages ?? {})) {
    if (key.startsWith(DEEPSEEK_PREFIX)) entries.add(key);
  }
  return entries;
}

describe('宿主依赖版本', () => {
  const deps = readDshDependencies();
  const excludes = readMinimumReleaseAgeExclude();
  const locked = readLockedDeepseekPackages();

  it('全部 dsh 子包锁定为同一个确切版本', () => {
    expect(deps.size).toBeGreaterThan(0);
    const versions = new Set(deps.values());
    expect([...versions]).toHaveLength(1);
    for (const version of versions) expect(version).toMatch(EXACT_VERSION);
  });

  it('每个 dsh 子包以同版本列入 minimumReleaseAgeExclude', () => {
    const missing = [...deps]
      .map(([name, version]) => `${name}@${version}`)
      .filter((entry) => !excludes.includes(entry));
    expect(missing).toEqual([]);
  });

  it('minimumReleaseAgeExclude 中的 @deepseek-ai/* 条目均存在于依赖或锁文件中且 dsh 条目版本一致', () => {
    const [targetVersion] = [...new Set(deps.values())];
    const allowed = new Set([
      ...[...deps].map(([name, version]) => `${name}@${version}`),
      ...locked,
    ]);
    const stale = excludes.filter((entry) => {
      if (!entry.startsWith(DEEPSEEK_PREFIX)) return false;
      if (!allowed.has(entry)) return true;
      return (
        entry.startsWith(DSH_PREFIX) &&
        targetVersion !== undefined &&
        !entry.endsWith(`@${targetVersion}`)
      );
    });
    expect(stale).toEqual([]);
  });
});
