// 实机测试后端驱动：在隔离 DSH 环境中启动 profile，校验隔离约束、版本对齐与全部 11 行（根行 + 10 功能行）激活。
// 用法：在隔离 profile 目录运行 node run-test.mjs；RDT_KEEPALIVE=1 时结束后保留运行时。
// env：RDT_REPO、RDT_DSH_PKG、DSH_HOME、RDT_WORKSPACE 必填（均由 setup-env.sh 导出）。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.RDT_PROFILE_DIR;
if (!root) throw new Error('RDT_PROFILE_DIR 必填：禁止默认写回仓库脚本目录');
const REPO = process.env.RDT_REPO;
if (!REPO) throw new Error('RDT_REPO 必填：插件仓库绝对路径');
const dshPkg = process.env.RDT_DSH_PKG;
if (!dshPkg)
  throw new Error('RDT_DSH_PKG 必填：必须指向隔离安装的同版本 @deepseek-ai/dsh/package.json');
const dshHome = process.env.DSH_HOME;
if (!dshHome) throw new Error('DSH_HOME 必填：必须指向独立隔离的 DSH_HOME');
const workspace = process.env.RDT_WORKSPACE;
if (!workspace) throw new Error('RDT_WORKSPACE 必填：必须指向独立隔离的测试工作区');

/** 规范化路径用于隔离不变量比较。 */
function normalizeForCompare(target) {
  const normalized = resolve(target).replace(/\\+/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** 判断两个路径是否存在相等或包含关系。 */
function overlaps(a, b) {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

const userDsh = normalizeForCompare(join(homedir(), '.dsh'));
const repoNorm = normalizeForCompare(REPO);
const rootNorm = normalizeForCompare(root);
assert(
  !overlaps(normalizeForCompare(dshHome), userDsh),
  `DSH_HOME (${dshHome}) 严禁与用户目录 (${userDsh}) 重叠`,
);
assert(
  !overlaps(rootNorm, userDsh) && !overlaps(rootNorm, repoNorm),
  `RDT_PROFILE_DIR (${root}) 严禁与用户目录或项目仓库重叠`,
);
assert(
  !overlaps(normalizeForCompare(workspace), repoNorm),
  `RDT_WORKSPACE (${workspace}) 严禁与项目仓库 (${REPO}) 重叠`,
);

const repoPkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
const PLUGIN = repoPkg.name;
const lockedDshVersions = new Set(
  ['dependencies', 'devDependencies', 'optionalDependencies']
    .flatMap((field) => Object.entries(repoPkg[field] ?? {}))
    .filter(([name]) => name.startsWith('@deepseek-ai/dsh-'))
    .map(([, version]) => String(version)),
);
assert.equal(lockedDshVersions.size, 1, '仓库 package.json 中 @deepseek-ai/dsh-* 版本不唯一');
const [expectedDshVersion] = [...lockedDshVersions];
const actualDshVersion = JSON.parse(readFileSync(dshPkg, 'utf8')).version;
assert.equal(
  actualDshVersion,
  expectedDshVersion,
  `隔离宿主版本 (${actualDshVersion}) 与插件锁定版本 (${expectedDshVersion}) 不一致`,
);

// 清理上一轮的结果，避免失败时读取旧文件
for (const f of ['results.json', 'fatal.txt'])
  rmSync(join(root, f), { recursive: true, force: true });

const require = createRequire(dshPkg);
const { createLaunchEnvironmentSnapshot } = await import(
  pathToFileURL(require.resolve('@deepseek-ai/dsh-launch-environment'))
);
const { runProfile } = await loadRunProfile(join(dirname(dshPkg), 'lib'));

/** 加载宿主的 runProfile。 */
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
const results = [];

/** cordis fiber 状态：2 为已激活，3 为 apply 抛错。 */
const FIBER_ACTIVE = 2;

/** 根行与 10 个功能行：loader 行 id 与入口模块名。 */
const ROWS = [
  { key: 'root', id: PLUGIN, name: PLUGIN },
  { key: 'sweeper', id: 'session-sweeper', name: `${PLUGIN}/sweeper` },
  { key: 'reasoningReset', id: 'reasoning-reset', name: `${PLUGIN}/reasoning-reset` },
  { key: 'claudeSkills', id: 'claude-skills', name: `${PLUGIN}/claude-skills` },
  { key: 'restart', id: 'restart-button', name: `${PLUGIN}/restart` },
  { key: 'mobile', id: 'mobile-touch-ui', name: `${PLUGIN}/mobile` },
  { key: 'officialFeatures', id: 'official-features', name: `${PLUGIN}/official-features` },
  { key: 'sidebarFileTools', id: 'sidebar-file-tools', name: `${PLUGIN}/sidebar-file-tools` },
  { key: 'perfOptimization', id: 'perf-optimization', name: `${PLUGIN}/perf-optimization` },
  { key: 'presetLite', id: 'preset-lite', name: `${PLUGIN}/lite-preset` },
  { key: 'agentOptimization', id: 'agent-optimization', name: `${PLUGIN}/agent-optimization` },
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
    isolatedHome: dshHome,
    workspace,
  });

  const findEntry = (id) => {
    const entries = [...app.loader.entries()];
    return entries.find((e) => e.id === id) ?? entries.find((e) => e.id.endsWith(`:${id}`));
  };

  await check('A1 根行与十行在 loader 中启用', async () => {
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
    return active;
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

  await check('A2b 已删除的行不在 loader', async () => {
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
