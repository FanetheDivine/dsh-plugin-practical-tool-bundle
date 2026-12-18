// 插件元数据测试：断言 locale/<语言 id>.json 的结构、键集与打包声明。
// 宿主在插件未激活时读取这些文件，因此校验放在测试里，不进入运行时。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { en as clientEn, zh as clientZh } from '../src/client/locales.ts';

/** 仓库根目录（tests/ 的上一级）。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 元数据目录。 */
const LOCALE_DIR = path.join(ROOT, 'locale');

/** 基线语言：前端字典与元数据都提供这两份。 */
const BASELINE_LOCALES = ['en', 'zh'];

/** 资源文件中禁止出现的字符：零宽空格与 BOM。 */
const FORBIDDEN_CHARS = ['\u200b', '\ufeff'];

/** 读取一份元数据文件，返回解析结果与原文。 */
function readLocale(name: string): { text: string; data: unknown } {
  const text = readFileSync(path.join(LOCALE_DIR, `${name}.json`), 'utf8');
  return { text, data: JSON.parse(text) };
}

/** 把值收窄为字符串键对象。 */
function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('期望对象');
  }
  return value as Record<string, unknown>;
}

describe('插件元数据资源', () => {
  it('目录里只有基线语言的资源文件，文件名即语言 id', () => {
    const files = readdirSync(LOCALE_DIR).filter((name) => name.endsWith('.json'));
    expect(files.sort()).toEqual(BASELINE_LOCALES.map((id) => `${id}.json`));
  });

  it.each(BASELINE_LOCALES)('%s 的 meta 含非空的 title 与 description', (id) => {
    const meta = asRecord(asRecord(readLocale(id).data)['meta']);
    expect(Object.keys(meta).sort()).toEqual(['description', 'title']);
    for (const key of ['title', 'description']) {
      const value = meta[key];
      expect(typeof value).toBe('string');
      expect(String(value).trim()).not.toBe('');
    }
    // 标题单行，避免在插件行被截断
    expect(String(meta['title'])).not.toMatch(/[\r\n]/);
  });

  it('各语言的 meta 键集一致', () => {
    const keysOf = (id: string) =>
      Object.keys(asRecord(asRecord(readLocale(id).data)['meta'])).sort();
    const [first, ...rest] = BASELINE_LOCALES.map(keysOf);
    for (const keys of rest) {
      expect(keys).toEqual(first);
    }
  });

  it('资源不含零宽空格与 BOM', () => {
    for (const id of BASELINE_LOCALES) {
      const { text } = readLocale(id);
      for (const char of FORBIDDEN_CHARS) {
        expect(text.includes(char)).toBe(false);
      }
    }
  });

  it('声明 meta.detail 时指向包内 Markdown 文件', () => {
    for (const id of BASELINE_LOCALES) {
      const meta = asRecord(asRecord(readLocale(id).data)['meta']);
      const detail = meta['detail'];
      if (detail === undefined) continue;
      expect(typeof detail).toBe('string');
      expect(String(detail)).toMatch(/^docs\/.+\.md$/);
      expect(() => readFileSync(path.join(ROOT, String(detail)), 'utf8')).not.toThrow();
    }
  });

  it('package.json 导出并打包全部元数据资源', () => {
    const manifest = asRecord(JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')));
    expect(asRecord(manifest['exports'])['./locale/*.json']).toBe('./locale/*.json');
    expect(manifest['files']).toContain('locale/*.json');
  });
});

/** 功能行的子路径，与 cordis.patch.yml 中 name 的后缀一致。 */
const ROW_SUBPATHS = [
  'sweeper',
  'reasoning-reset',
  'claude-skills',
  'restart',
  'mobile',
  'official-features',
  'slim-tool-schema',
  'bash-instead-of-pwsh',
  'job-background-wait',
  'lite-preset',
  'sidebar-file-tools',
  'perf-optimization',
];

/** 宿主接受的图标大小上限。 */
const ICON_MAX_BYTES = 256 * 1024;

/** 用户可见文案禁止出现的解释性标点：破折号与中英文括号。 */
const FORBIDDEN_COPY_PATTERN = /[()（）—–]|--/;

/** 读取一个功能行的元数据文件。 */
function readRowLocale(
  subpath: string,
  id: string,
): { text: string; meta: Record<string, unknown> } {
  const text = readFileSync(path.join(ROOT, 'rows', subpath, 'locale', `${id}.json`), 'utf8');
  return { text, meta: asRecord(asRecord(JSON.parse(text))['meta']) };
}

describe('功能行元数据资源', () => {
  it('子路径与 cordis.patch.yml 的行一一对应且顺序符合约定', () => {
    const patch = readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8');
    const rows = (
      parse(patch.replace(/!!js /g, '')) as Array<{ insert?: Array<Record<string, unknown>> }>
    ).flatMap((entry) => entry.insert ?? []);
    expect(rows.map((row) => row['id'])).toEqual([
      'dsh-plugin-practical-tool-bundle',
      'official-features',
      'sidebar-file-tools',
      'preset-lite',
      'perf-optimization',
      'claude-skills',
      'restart-button',
      'session-sweeper',
      'reasoning-reset',
      'mobile-touch-ui',
      'slim-tool-schema',
      'job-background-wait',
      'bash-instead-of-pwsh',
    ]);
    const prefix = 'dsh-plugin-practical-tool-bundle/';
    const names = rows
      .map((row) => row['name'])
      .filter((name): name is string => typeof name === 'string' && name.startsWith(prefix))
      .map((name) => name.slice(prefix.length));
    expect(names.sort()).toEqual([...ROW_SUBPATHS].sort());
    expect(readRowLocale('sidebar-file-tools', 'zh').meta['title']).toBe('文件能力增强');
    expect(readRowLocale('official-features', 'zh').meta['title']).toBe('官方插件配置');
  });

  it.each(ROW_SUBPATHS)('%s 的每种基线语言含单行标题与非空描述', (subpath) => {
    const keySets = BASELINE_LOCALES.map((id) => {
      const { text, meta } = readRowLocale(subpath, id);
      expect(Object.keys(meta).sort()).toEqual(['description', 'title']);
      expect(String(meta['title']).trim()).not.toBe('');
      expect(String(meta['title'])).not.toMatch(/[\r\n]/);
      expect(String(meta['description']).trim()).not.toBe('');
      for (const char of FORBIDDEN_CHARS) expect(text.includes(char)).toBe(false);
      return Object.keys(meta).sort();
    });
    for (const keys of keySets) expect(keys).toEqual(keySets[0]);
  });

  it.each(['', ...ROW_SUBPATHS])('图标 %s 是合法的 36×36 SVG 且不超过上限', (subpath) => {
    const file =
      subpath === '' ? path.join(ROOT, 'icon.svg') : path.join(ROOT, 'rows', subpath, 'icon.svg');
    const text = readFileSync(file, 'utf8');
    expect(text.trimStart().startsWith('<svg')).toBe(true);
    expect(text).toContain('viewBox="0 0 36 36"');
    expect(text).toContain('role="img"');
    expect(text).toMatch(/<title>[^<]+<\/title>/);
    expect(statSync(file).size).toBeLessThanOrEqual(ICON_MAX_BYTES);
  });

  it('package.json 为每行导出元数据与图标并打包 rows', () => {
    const manifest = asRecord(JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')));
    const exportsMap = asRecord(manifest['exports']);
    for (const subpath of ROW_SUBPATHS) {
      expect(exportsMap[`./${subpath}/locale/*.json`]).toBe(`./rows/${subpath}/locale/*.json`);
      expect(exportsMap[`./${subpath}/icon`]).toBe(`./rows/${subpath}/icon.svg`);
    }
    expect(manifest['files']).toContain('rows');
  });

  it('全部用户可见文案不含破折号或括号补充解释', () => {
    const manifest = asRecord(JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')));
    expect(String(manifest['description'])).not.toMatch(FORBIDDEN_COPY_PATTERN);

    const patch = readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8');
    const lite = (
      parse(patch.replace(/!!js /g, '')) as Array<{ insert?: Array<Record<string, unknown>> }>
    )
      .flatMap((entry) => entry.insert ?? [])
      .find((row) => row['id'] === 'preset-lite');
    expect(String(asRecord(lite?.['config'])['description'])).not.toMatch(FORBIDDEN_COPY_PATTERN);

    // 去除 Markdown 链接与徽章语法后检查 README 正文
    const readmeBody = readFileSync(path.join(ROOT, 'README.md'), 'utf8')
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    expect(readmeBody).not.toMatch(FORBIDDEN_COPY_PATTERN);

    for (const id of BASELINE_LOCALES) {
      const meta = asRecord(asRecord(readLocale(id).data)['meta']);
      expect(String(meta['title'])).not.toMatch(FORBIDDEN_COPY_PATTERN);
      expect(String(meta['description'])).not.toMatch(FORBIDDEN_COPY_PATTERN);
    }

    for (const subpath of ROW_SUBPATHS) {
      for (const id of BASELINE_LOCALES) {
        const { meta } = readRowLocale(subpath, id);
        expect(String(meta['title'])).not.toMatch(FORBIDDEN_COPY_PATTERN);
        expect(String(meta['description'])).not.toMatch(FORBIDDEN_COPY_PATTERN);
      }
    }

    for (const value of [...Object.values(clientZh), ...Object.values(clientEn)]) {
      expect(value).not.toMatch(FORBIDDEN_COPY_PATTERN);
    }
  });
});
