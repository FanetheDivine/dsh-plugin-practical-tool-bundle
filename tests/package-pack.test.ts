// 包内容回归测试：npm pack --dry-run 校验 tarball 进出包边界、package.json exports 与 cordis.patch.yml 行资产一致性。
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';

import { assertFreshDist, expectedBuildProducts } from './support/dist-freshness.ts';
import { packedFilePaths } from './support/pack-report.ts';

/** 仓库根目录（tests/ 的上一级）。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 包名，用于从 cordis.patch.yml 提取本包声明的功能行子路径。 */
const PACKAGE_NAME = 'dsh-plugin-practical-tool-bundle';

/** 禁止进入发布 tarball 的仓库内部目录前缀。 */
const FORBIDDEN_PREFIXES = ['src/', 'tests/', 'scripts/', 'specs/', '.specify/', '.dsh/'] as const;

/** 从 cordis.patch.yml 的顶层 insert 列表提取所有功能行子路径名。 */
function declaredRowSubpaths(): string[] {
  const doc = parseDocument(readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8'));
  const json = doc.toJSON() as Array<{ insert?: Array<{ name?: string }> }>;
  const subpaths: string[] = [];
  for (const op of json) {
    for (const row of op.insert ?? []) {
      if (typeof row.name !== 'string') continue;
      if (row.name.startsWith(`${PACKAGE_NAME}/`)) {
        subpaths.push(row.name.slice(PACKAGE_NAME.length + 1));
      }
    }
  }
  return subpaths;
}

/** 列出 package.json exports 中指向静态文件的非通配相对路径。 */
function declaredStaticExportPaths(): string[] {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    exports?: Record<string, unknown>;
  };
  const out = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      const normalized = value.replace(/^\.\//, '');
      if (!normalized.includes('*')) out.add(normalized);
      return;
    }
    if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value as Record<string, unknown>)) visit(child);
    }
  };
  visit(pkg.exports);
  return [...out];
}

/** 必须进包的全部文件（全量构建产物、exports 目标、静态资产与 cordis.patch.yml 声明的行元数据）。 */
function requiredPackedFiles(): string[] {
  const set = new Set<string>([
    ...expectedBuildProducts(ROOT),
    ...declaredStaticExportPaths(),
    'assets/launcher.cjs',
    'assets/mobile.css',
    'icon.svg',
    'cordis.patch.yml',
    'README.md',
    'locale/en.json',
    'locale/zh.json',
  ]);
  for (const subpath of declaredRowSubpaths()) {
    set.add(`rows/${subpath}/locale/en.json`);
    set.add(`rows/${subpath}/locale/zh.json`);
    set.add(`rows/${subpath}/icon.svg`);
  }
  return [...set].sort();
}

/** 执行 npm pack --dry-run --json，返回 tarball 内文件路径集合。 */
function readPackedPaths(): Set<string> {
  assertFreshDist(ROOT);
  const res =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm pack --dry-run --json'], {
          cwd: ROOT,
          encoding: 'utf8',
          maxBuffer: 20 * 1024 * 1024,
        })
      : spawnSync('npm', ['pack', '--dry-run', '--json'], {
          cwd: ROOT,
          encoding: 'utf8',
          maxBuffer: 20 * 1024 * 1024,
        });
  if (res.status !== 0) {
    throw new Error(`npm pack --dry-run 失败：${String(res.stderr ?? res.stdout ?? '未知错误')}`);
  }
  const report: unknown = JSON.parse(String(res.stdout ?? '[]'));
  return new Set(packedFilePaths(report));
}

describe('npm 包内容（npm pack --dry-run）', () => {
  it('tarball 含全部构建产物、exports 目标、assets、图标与行元数据，不含内部开发目录', () => {
    const packed = readPackedPaths();
    const missing = requiredPackedFiles().filter((file) => !packed.has(file));
    expect(missing).toEqual([]);

    const forbidden = [...packed].filter((file) =>
      FORBIDDEN_PREFIXES.some((prefix) => file.startsWith(prefix)),
    );
    expect(forbidden).toEqual([]);
  }, 30_000);
});
