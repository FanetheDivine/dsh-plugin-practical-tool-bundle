// 实机测试后端驱动：在隔离真实宿主中加载已安装的组合包插件与 mock provider，校验全部功能行启用。
// 用法：在隔离 profile 目录运行 node run-test.mjs；RDT_KEEPALIVE=1 时结束后保留运行时。
// env：DSH_HOME、RDT_REPO、RDT_WORKSPACE、RDT_DSH_PKG 必填（由 setup-env.sh --export 导出）。
// 结果写入 results.json，全部通过时退出码为 0。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.RDT_PROFILE_DIR ?? dirname(fileURLToPath(import.meta.url));
const REPO = process.env.RDT_REPO;
const WORKSPACE = process.env.RDT_WORKSPACE;
const DSH_HOME = process.env.DSH_HOME;
const dshPkg = process.env.RDT_DSH_PKG;
if (!REPO) throw new Error('RDT_REPO 必填：插件仓库绝对路径');
if (!WORKSPACE) throw new Error('RDT_WORKSPACE 必填：独立测试工作区路径（禁止指向插件仓库）');
if (!DSH_HOME) throw new Error('DSH_HOME 必填：隔离 DSH_HOME 路径（禁止使用用户 ~/.dsh）');
if (!dshPkg) throw new Error('RDT_DSH_PKG 必填：隔离宿主 package.json 路径');

/** 规范化路径用于重叠比较。 */
function normalizePath(target) {
  const normalized = resolve(target).replace(/\\+/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** 判断两个目录是否存在包含或相等关系。 */
function overlaps(a, b) {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

const userDsh = normalizePath(join(homedir(), '.dsh'));
const repoRoots = [normalizePath(REPO)];
if (process.env.RDT_PRIMARY_REPO) {
  const primaryNorm = normalizePath(process.env.RDT_PRIMARY_REPO);
  if (!repoRoots.includes(primaryNorm)) repoRoots.push(primaryNorm);
}
const wsNorm = normalizePath(WORKSPACE);
const homeNorm = normalizePath(DSH_HOME);
if (overlaps(homeNorm, userDsh)) {
  throw new Error(`隔离校验失败：DSH_HOME (${DSH_HOME}) 不得与用户目录 (${userDsh}) 重叠`);
}
for (const rootNorm of repoRoots) {
  if (overlaps(homeNorm, rootNorm)) {
    throw new Error(`隔离校验失败：DSH_HOME (${DSH_HOME}) 严禁与项目仓库 (${rootNorm}) 重叠`);
  }
  if (overlaps(wsNorm, rootNorm)) {
    throw new Error(`隔离校验失败：RDT_WORKSPACE (${WORKSPACE}) 严禁与项目仓库 (${rootNorm}) 重叠`);
  }
}

const repoManifest = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
const PLUGIN = repoManifest.name;
const lockedDshVersions = new Set();
for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  for (const [dep, ver] of Object.entries(repoManifest[field] ?? {})) {
    if (dep.startsWith('@deepseek-ai/dsh-')) lockedDshVersions.add(String(ver));
  }
}
const expectedDshVersion = [...lockedDshVersions][0];
const actualDshVersion = JSON.parse(readFileSync(dshPkg, 'utf8')).version;

// 清理上一轮的结果，避免失败时读取旧文件
for (const f of ['test-sessions', 'requests.jsonl', 'results.json', 'fatal.txt'])
  rmSync(join(root, f), { recursive: true, force: true });

const require = createRequire(dshPkg);
const { createLaunchEnvironmentSnapshot } = await import(
  pathToFileURL(require.resolve('@deepseek-ai/dsh-launch-environment'))
);
const { runProfile } = await loadRunProfile(join(dirname(dshPkg), 'lib'));

/** 加载宿主的 runProfile。新版宿主提供 lib/profile-boot.js，旧版只有带 hash 的 profile-boot-*.js。 */
async function loadRunProfile(libDir) {
  const files = readdirSync(libDir)
    .filter((f) => /^profile-boot.*\.js$/.test(f))
    .sort((a, b) => a.length - b.length);
  for (const f of files) {
    const mod = await import(pathToFileURL(join(libDir, f)));
    if (typeof mod.runProfile === 'function') return mod;
  }
  throw new Error(`${libDir} 中找不到 runProfile`);
}

process.env.DSH_PROFILE = process.env.RDT_PROFILE ?? basename(root);
process.env.DSH_PROFILE_DIR = root;
process.env.DSH_TELEMETRY_DISABLED = '1';
const runtime = await runProfile({
  profile: process.env.DSH_PROFILE,
  environment: createLaunchEnvironmentSnapshot([{ source: 'process', values: process.env }]),
  patchFiles: [],
  args: ['--no-open', '--port', '0'],
});
const app = runtime.ctx;
const adapter = app.get('rdtMock');
const results = [];

/** cordis fiber 状态：2 为已激活。 */
const FIBER_ACTIVE = 2;

/** 根行与全部功能行：loader 行 id 与入口模块名。 */
const ROWS = [
  { key: 'root', id: PLUGIN, name: PLUGIN },
  { key: 'sweeper', id: 'session-sweeper', name: `${PLUGIN}/sweeper` },
  { key: 'reasoningReset', id: 'reasoning-reset', name: `${PLUGIN}/reasoning-reset` },
  { key: 'claudeSkills', id: 'claude-skills', name: `${PLUGIN}/claude-skills` },
  { key: 'restart', id: 'restart-button', name: `${PLUGIN}/restart` },
  { key: 'mobile', id: 'mobile-touch-ui', name: `${PLUGIN}/mobile` },
  { key: 'officialFeatures', id: 'official-features', name: `${PLUGIN}/official-features` },
  { key: 'sidebarFileTools', id: 'sidebar-file-tools', name: `${PLUGIN}/sidebar-file-tools` },
  { key: 'presetLite', id: 'preset-lite', name: `${PLUGIN}/lite-preset` },
  { key: 'agentOptimization', id: 'agent-optimization', name: `${PLUGIN}/agent-optimization` },
  { key: 'perfOptimization', id: 'perf-optimization', name: `${PLUGIN}/perf-optimization` },
];

/** 已删除的行：loader 中不得出现。 */
const REMOVED_ROWS = [
  'lark-super-agent',
  'sa-dispatch',
  'sa-worker',
  'slim-tool-schema',
  'job-background-wait',
  'bash-instead-of-pwsh',
];

/** 运行一条用例并记录结果。 */
async function check(label, fn) {
  try {
    const detail = await fn();
    results.push({ label, status: 'PASS', detail });
    console.log('PASS', label, JSON.stringify(detail ?? {}));
  } catch (e) {
    results.push({ label, status: 'FAIL', error: e?.stack ?? String(e) });
    console.error('FAIL', label, e?.stack ?? e);
  }
}

try {
  results.push({
    label: 'ENV',
    status: 'INFO',
    dshVersion: actualDshVersion,
    node: process.version,
    platform: process.platform,
    profile: process.env.DSH_PROFILE,
  });

  /** 条目 id 带组路径前缀，例如 bundle 行落在 include:<行 id>；先按完整 id 查，再按最后一段匹配。 */
  const findEntry = (id) => {
    const entries = [...app.loader.entries()];
    return entries.find((e) => e.id === id) ?? entries.find((e) => e.id.endsWith(`:${id}`));
  };

  await check('A1 隔离环境、版本对齐、根行与功能行在 loader 中启用', async () => {
    assert.equal(lockedDshVersions.size, 1, 'package.json 中 @deepseek-ai/dsh-* 版本必须唯一');
    assert.equal(actualDshVersion, expectedDshVersion, '隔离宿主版本与插件锁定版本不一致');
    assert(adapter, 'mock provider 未加载');
    const providers = await app.llm.listProviders();
    assert(
      providers.some((p) => p.id === 'mock'),
      'provider 列表缺少 mock',
    );
    const active = {};
    for (const row of ROWS) {
      const entry = findEntry(row.id);
      assert(entry, `loader 中找不到行 ${row.id}`);
      assert.equal(entry.options.name, row.name, `${row.id} 的入口模块名不符`);
      assert.equal(entry.disabled, false, `${row.id} 处于停用状态`);
      assert.equal(
        entry.fiber?.state,
        FIBER_ACTIVE,
        `${row.id} 未激活（fiber.state=${entry.fiber?.state}）`,
      );
      active[row.key] = entry.id;
    }
    return { dshVersion: actualDshVersion, active };
  });
  if (results.at(-1)?.status !== 'PASS') throw new Error('装载失败，中止后续用例');

  await check('A2 已安装产物与仓库 dist 一致', async () => {
    const installed = join(root, 'node_modules', PLUGIN);
    const version = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
    assert.equal(version(installed), version(REPO), '加载的版本与仓库不一致');
    const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 12);
    const sha = hash(join(installed, 'dist', 'index.mjs'));
    assert.equal(sha, hash(join(REPO, 'dist', 'index.mjs')), '加载产物与仓库 dist 不一致');
    return { version: version(installed), sha };
  });

  await check('A3 已删除的行不在 loader', async () => {
    const ids = [...app.loader.entries()].map((e) => e.id);
    const found = ids.filter((id) => REMOVED_ROWS.some((r) => id === r || id.endsWith(`:${r}`)));
    assert.deepEqual(found, [], `loader 中仍有已删除的行：${found.join(', ')}`);
    return { entries: ids.length };
  });

  writeFileSync(join(root, 'results.json'), JSON.stringify(results, null, 2));
  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log('RDT_DONE', JSON.stringify({ pass, fail }));
  if (process.env.RDT_KEEPALIVE === '1') {
    console.log('RDT_KEEPALIVE');
  } else {
    await runtime.shutdown.shutdown(fail ? 1 : 0);
  }
} catch (e) {
  console.error(e);
  writeFileSync(join(root, 'fatal.txt'), e?.stack ?? String(e));
  writeFileSync(join(root, 'results.json'), JSON.stringify(results, null, 2));
  await runtime.shutdown.shutdown(1);
}
