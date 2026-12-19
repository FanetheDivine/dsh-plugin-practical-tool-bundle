// Claude 技能 provider 测试：在隔离临时目录中验证项目根查找、frontmatter 解析、技能过滤与扫描边界。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { SkillCandidate, SkillProvider, SkillProviderControl } from '@deepseek-ai/dsh-skill';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { apply } from '../src/claude-skills/index.ts';
import {
  type ClaudeSkillProvider,
  discoverRoot,
  findProjectRoot,
  PROJECT_CLAUDE_RANK,
  readSkillText,
  splitFrontmatter,
} from '../src/claude-skills/provider.ts';
import type { Context } from '../src/types.ts';

/** 临时根目录、项目目录与默认技能目录。 */
let base: string;
let project: string;
let skillsRoot: string;

/** 已创建、需要在清理前释放的 provider。 */
const providers: ClaudeSkillProvider[] = [];

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'claude-skills-'));
  project = path.join(base, 'project');
  skillsRoot = path.join(project, '.claude', 'skills');
  mkdirSync(path.join(project, '.git'), { recursive: true });
  mkdirSync(skillsRoot, { recursive: true });
});

afterEach(async () => {
  for (const provider of providers.splice(0)) await provider.dispose();
  rmSync(base, { recursive: true, force: true });
});

/** 写入一个文件，自动创建父目录。 */
function writeFile(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, 'utf8');
}

/** 拼一个带 frontmatter 的技能文件。 */
function skillDoc(frontmatter: string, body = 'body'): string {
  return `---\n${frontmatter}\n---\n${body}\n`;
}

/** 扫描默认技能目录。 */
async function scan(warnings: string[] = []): Promise<SkillCandidate[]> {
  const found = await discoverRoot(
    skillsRoot,
    'claude',
    PROJECT_CLAUDE_RANK,
    { warn: (message) => warnings.push(message) },
    undefined,
  );
  return found.candidates;
}

/** 记录 apply 注册内容的最小宿主桩。 */
function makeHost() {
  const factories: Array<(control: SkillProviderControl) => SkillProvider> = [];
  const listeners: Array<(target?: { displayPath?: string }) => void> = [];
  const disposers: Array<() => unknown> = [];
  return {
    logger: { warn: () => {} },
    skills: {
      registerProvider(create: (control: SkillProviderControl) => SkillProvider) {
        factories.push(create);
        return () => {};
      },
    },
    effect(execute: () => () => Promise<void>) {
      disposers.push(execute());
      return () => {};
    },
    on(_event: string, listener: (target?: { displayPath?: string }) => void) {
      listeners.push(listener);
      return () => {};
    },
    _factories: factories,
    _listeners: listeners,
    _disposers: disposers,
  };
}

describe('findProjectRoot', () => {
  it('返回含 .git 目录的最近祖先，嵌套仓库优先命中内层', () => {
    const nested = path.join(project, 'src', 'deep');
    mkdirSync(nested, { recursive: true });
    expect(findProjectRoot(nested)).toBe(path.resolve(project));

    const innerRepo = path.join(project, 'packages', 'sub');
    const innerDeep = path.join(innerRepo, 'lib');
    mkdirSync(path.join(innerRepo, '.git'), { recursive: true });
    mkdirSync(innerDeep, { recursive: true });
    expect(findProjectRoot(innerDeep)).toBe(path.resolve(innerRepo));
  });

  it('支持 worktree 的 .git 文件与 cwd 自身含 .git', () => {
    expect(findProjectRoot(project)).toBe(path.resolve(project));

    const worktree = path.join(base, 'wt');
    const sub = path.join(worktree, 'src');
    mkdirSync(sub, { recursive: true });
    writeFile(path.join(worktree, '.git'), 'gitdir: ../project/.git/worktrees/wt\n');
    expect(findProjectRoot(sub)).toBe(path.resolve(worktree));
  });

  it('祖先均无 .git 时回落到解析后的 cwd', () => {
    const lonely = path.join(base, 'lonely', 'nested');
    mkdirSync(lonely, { recursive: true });
    expect(findProjectRoot(lonely)).toBe(path.resolve(lonely));
  });
});

describe('splitFrontmatter', () => {
  it('拆出标准 LF 与 CRLF + UTF-8 BOM 的 frontmatter 与正文，并保留正文中的 --- 分隔线', () => {
    const lf = splitFrontmatter('---\nname: demo\ndescription: hi\n---\nhello\n---\nworld\n');
    expect(lf).toEqual({
      data: { name: 'demo', description: 'hi' },
      body: 'hello\n---\nworld\n',
    });

    const crlfBom = splitFrontmatter(
      '\uFEFF  ---  \r\nname: win-skill\r\ndescription: "含冒号: 与中文"\r\n---\r\n第一行\r\n第二行',
    );
    expect(crlfBom).toEqual({
      data: { name: 'win-skill', description: '含冒号: 与中文' },
      body: '第一行\n第二行',
    });
  });

  it('正确处理空 frontmatter、特殊字符、多行标量与非对象 YAML 根', () => {
    expect(splitFrontmatter('---\n---\n正文')).toEqual({ data: {}, body: '正文' });
    expect(splitFrontmatter('---\n   \n---\n正文')).toEqual({ data: {}, body: '正文' });

    const special = splitFrontmatter(
      '---\ndescription: |\n  line1: "quoted" & [brackets]\n  line2: 中文/日本語\n---\nbody',
    );
    expect('data' in special ? special.data : undefined).toEqual({
      description: 'line1: "quoted" & [brackets]\nline2: 中文/日本語\n',
    });

    // YAML 根是标量或数组时，data 规范化为空对象且保留正文
    expect(splitFrontmatter('---\njust-a-string\n---\nbody')).toEqual({ data: {}, body: 'body' });
    expect(splitFrontmatter('---\n- item1\n- item2\n---\nbody')).toEqual({
      data: {},
      body: 'body',
    });
  });

  it('无 frontmatter 或缺少结束 --- 时原样返回原文', () => {
    expect(splitFrontmatter('# 标题\n正文')).toEqual({ data: {}, body: '# 标题\n正文' });
    expect(splitFrontmatter('')).toEqual({ data: {}, body: '' });
    const unclosed = '---\nname: unclosed\ndescription: oops\nno closing fence';
    expect(splitFrontmatter(unclosed)).toEqual({ data: {}, body: unclosed });
  });

  it('畸形 YAML 返回 error', () => {
    const result = splitFrontmatter('---\nname: [oops\n---\nbody');
    expect('error' in result).toBe(true);
  });
});

describe('discoverRoot 与 readSkillText 技能过滤与扫描边界', () => {
  it('解析目录包与扁平 md（大小写不敏感），忽略隐藏项与非 md 文件', async () => {
    writeFile(path.join(skillsRoot, 'alpha', 'SKILL.md'), skillDoc('description: 目录包'));
    writeFile(path.join(skillsRoot, 'flat.md'), skillDoc('description: 扁平'));
    writeFile(path.join(skillsRoot, 'upper.MD'), skillDoc('description: 大写后缀'));
    writeFile(path.join(skillsRoot, '.hidden', 'SKILL.md'), skillDoc('description: 隐藏目录'));
    writeFile(path.join(skillsRoot, '.secret.md'), skillDoc('description: 隐藏文件'));
    writeFile(path.join(skillsRoot, 'notes.txt'), skillDoc('description: 非 md'));
    mkdirSync(path.join(skillsRoot, 'empty-dir'), { recursive: true });

    const candidates = await scan();
    expect(candidates.map((candidate) => candidate.name).sort()).toEqual([
      'alpha',
      'flat',
      'upper',
    ]);
    for (const candidate of candidates) {
      expect(candidate.provider).toBe('claude');
      expect(candidate.rank).toBe(PROJECT_CLAUDE_RANK);
      expect(candidate.source).toBe('project-claude');
    }
  });

  it('过滤缺 description、空白 description、非法 name 与畸形 frontmatter 并记录告警', async () => {
    writeFile(path.join(skillsRoot, 'nodesc', 'SKILL.md'), skillDoc('name: nodesc'));
    writeFile(path.join(skillsRoot, 'blankdesc', 'SKILL.md'), skillDoc('description: "   "'));
    writeFile(path.join(skillsRoot, 'numdesc', 'SKILL.md'), skillDoc('description: 123'));
    writeFile(path.join(skillsRoot, 'Bad Name', 'SKILL.md'), skillDoc('description: 非法目录名'));
    writeFile(
      path.join(skillsRoot, 'bad-declared', 'SKILL.md'),
      skillDoc('name: Bad Name\ndescription: 非法声明名'),
    );
    writeFile(path.join(skillsRoot, 'broken', 'SKILL.md'), '---\nname: [oops\n---\nbody');

    const warnings: string[] = [];
    expect(await scan(warnings)).toEqual([]);
    expect(warnings).toHaveLength(6);
  });

  it('frontmatter name 覆盖目录名，空白 name 回落目录名，并解析 whenToUse/when_to_use 与 metadata', async () => {
    writeFile(
      path.join(skillsRoot, 'dir-name', 'SKILL.md'),
      skillDoc(
        'name: "  real-name  "\ndescription: " 覆盖 "\nwhenToUse: 首选路由\nwhen_to_use: 备选路由\nmetadata:\n  owner: team-a',
      ),
    );
    writeFile(
      path.join(skillsRoot, 'fallback-name', 'SKILL.md'),
      skillDoc('name: "   "\ndescription: 备选\nwhen_to_use: 蛇形路由\nmetadata: not-an-object'),
    );
    writeFile(
      path.join(skillsRoot, 'blank-when', 'SKILL.md'),
      skillDoc('description: 空白路由\nwhenToUse: "   "'),
    );

    const byName = new Map((await scan()).map((candidate) => [candidate.name, candidate]));
    expect(byName.get('real-name')).toMatchObject({
      name: 'real-name',
      description: '覆盖',
      whenToUse: '首选路由',
      metadata: { owner: 'team-a' },
    });
    expect(byName.get('fallback-name')).toMatchObject({
      name: 'fallback-name',
      description: '备选',
      whenToUse: '蛇形路由',
    });
    expect(byName.get('fallback-name')?.metadata).toBeUndefined();
    expect(byName.get('blank-when')?.whenToUse).toBeUndefined();
  });

  it('解析 disable-model-invocation 与 user-invocable 的多形态布尔写法与默认值回落', async () => {
    writeFile(
      path.join(skillsRoot, 'bool-off', 'SKILL.md'),
      skillDoc('description: 布尔\ndisable-model-invocation: true\nuser-invocable: false'),
    );
    writeFile(
      path.join(skillsRoot, 'str-yes-no', 'SKILL.md'),
      skillDoc('description: 字符串\ndisable-model-invocation: " YES "\nuser-invocable: "off"'),
    );
    writeFile(
      path.join(skillsRoot, 'num-flags', 'SKILL.md'),
      skillDoc('description: 数字\ndisable-model-invocation: 1\nuser-invocable: 0'),
    );
    writeFile(
      path.join(skillsRoot, 'invalid-flags', 'SKILL.md'),
      skillDoc('description: 非法回落\ndisable-model-invocation: maybe\nuser-invocable: nope'),
    );

    const byName = new Map((await scan()).map((candidate) => [candidate.name, candidate]));
    expect(byName.get('bool-off')?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: false,
    });
    expect(byName.get('str-yes-no')?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: false,
    });
    expect(byName.get('num-flags')?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: false,
    });
    expect(byName.get('invalid-flags')?.invocation).toEqual({
      modelInvocable: true,
      userInvocable: true,
    });
  });

  it('精确执行 256KB 字节上限边界（含多字节 UTF-8），缺失目录与文件根返回空且 complete 为 true', async () => {
    const header = skillDoc('description: 边界', '');
    const exactBytes = 256 * 1024;
    const headerBytes = Buffer.byteLength(header, 'utf8');

    const atLimitFile = path.join(skillsRoot, 'at-limit', 'SKILL.md');
    writeFile(atLimitFile, header + 'a'.repeat(exactBytes - headerBytes));
    const overLimitFile = path.join(skillsRoot, 'over-limit', 'SKILL.md');
    writeFile(overLimitFile, header + 'a'.repeat(exactBytes - headerBytes + 1));
    // 字符数远小于 256K，但按 UTF-8 字节数（每个汉字 3 字节）超过 256KB
    const multibyteOverFile = path.join(skillsRoot, 'utf8-over', 'SKILL.md');
    writeFile(
      multibyteOverFile,
      header + '汉'.repeat(Math.ceil((exactBytes - headerBytes) / 3) + 1),
    );

    expect(await readSkillText(atLimitFile)).toBeDefined();
    expect(await readSkillText(overLimitFile)).toBeUndefined();
    expect(await readSkillText(multibyteOverFile)).toBeUndefined();
    expect((await scan()).map((item) => item.name)).toEqual(['at-limit']);

    const missing = await discoverRoot(
      path.join(project, 'does-not-exist'),
      'claude',
      PROJECT_CLAUDE_RANK,
      undefined,
      undefined,
    );
    expect(missing).toEqual({ candidates: [], complete: true });

    const notDir = path.join(project, 'regular-file');
    writeFile(notDir, 'hello');
    const enotdir = await discoverRoot(notDir, 'claude', PROJECT_CLAUDE_RANK, undefined, undefined);
    expect(enotdir).toEqual({ candidates: [], complete: true });
  });

  it('并发读取多技能文件时保持全部有效结果与异常隔离，并响应 AbortSignal', async () => {
    const expected: string[] = [];
    for (let index = 1; index <= 12; index += 1) {
      const id = `skill-${String(index).padStart(2, '0')}`;
      expected.push(id);
      writeFile(path.join(skillsRoot, id, 'SKILL.md'), skillDoc(`description: 技能 ${id}`));
    }
    mkdirSync(path.join(skillsRoot, 'empty-dir'), { recursive: true });
    writeFile(path.join(skillsRoot, 'broken-skill', 'SKILL.md'), '---\nname: [oops\n---\nbody');

    const found = await discoverRoot(
      skillsRoot,
      'claude',
      PROJECT_CLAUDE_RANK,
      undefined,
      undefined,
    );
    expect(found.complete).toBe(true);
    expect(found.candidates.map((item) => item.name).sort()).toEqual(expected);

    const aborted = new AbortController();
    aborted.abort();
    const cancelled = await discoverRoot(
      skillsRoot,
      'claude',
      PROJECT_CLAUDE_RANK,
      undefined,
      aborted.signal,
    );
    expect(cancelled).toEqual({ candidates: [], complete: false });
    expect(
      await readSkillText(path.join(skillsRoot, 'skill-01', 'SKILL.md'), aborted.signal),
    ).toBeUndefined();
  });
});

describe('ClaudeSkillProvider 与行接线', () => {
  it('list/get 返回候选与裁剪正文，处理无效 locator、文件消失与失效回调过滤', async () => {
    const skillFile = path.join(skillsRoot, 'demo', 'SKILL.md');
    writeFile(skillFile, skillDoc('description: 演示', '\n  正文内容  \n'));

    const host = makeHost();
    apply(host as unknown as Context);

    const factory = host._factories[0];
    if (factory === undefined) throw new Error('未注册 provider');

    let invalidations = 0;
    const control: SkillProviderControl = {
      signal: new AbortController().signal,
      invalidate: () => {
        invalidations += 1;
      },
    };
    const provider = factory(control) as ClaudeSkillProvider;
    providers.push(provider);

    const listed = await provider.list({ cwd: project });
    if (!Array.isArray(listed)) throw new Error('期望候选数组');
    expect(listed).toHaveLength(1);
    const candidate = listed[0];
    if (candidate === undefined) throw new Error('缺少候选');

    const definition = await provider.get(candidate, { cwd: project });
    expect(definition).toMatchObject({
      name: 'demo',
      provider: 'claude',
      content: '正文内容',
    });

    // 无效 locator 与已删除文件返回 undefined
    expect(await provider.get({ ...candidate, locator: {} })).toBeUndefined();
    rmSync(skillFile);
    expect(await provider.get(candidate)).toBeUndefined();

    // 命中被监听根目录触发失效，目录外或空路径不触发
    host._listeners[0]?.({ displayPath: skillFile });
    expect(invalidations).toBe(1);
    host._listeners[0]?.({ displayPath: path.join(base, 'outside', 'SKILL.md') });
    host._listeners[0]?.({ displayPath: '' });
    expect(invalidations).toBe(1);

    for (const dispose of host._disposers) await dispose();
    // 卸载后不再触发失效
    host._listeners[0]?.({ displayPath: skillFile });
    expect(invalidations).toBe(1);
  });
});
