// 实机测试浏览器驱动：用 Playwright 打开 GUI，校验状态路由、探针、配置面板、权限切换与既有界面。
// 用法：在仓库内运行 node browser-test.mjs；RDT_GUI_URL 由 gui-up.sh 导出。
// env：RDT_HEADLESS=0 显示浏览器；RDT_SHOTS 截图目录，默认 profile 目录下的 shots。
// 结果写入 browser-results.json，全部通过时退出码为 0。

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const root = process.env.RDT_PROFILE_DIR;
if (!root) throw new Error('RDT_PROFILE_DIR 必填：禁止默认写回仓库脚本目录');
const url = process.env.RDT_GUI_URL;
if (!url) throw new Error('RDT_GUI_URL 必填：先 eval "$(bash gui-up.sh <profile名>)"');
const dshHome = process.env.DSH_HOME;
if (!dshHome) throw new Error('DSH_HOME 必填：必须指向独立隔离的 DSH_HOME');
const workspaceDir = process.env.RDT_WORKSPACE;
if (!workspaceDir) throw new Error('RDT_WORKSPACE 必填：必须指向独立隔离的测试工作区');
const repoDir = process.env.RDT_REPO;
if (!repoDir) throw new Error('RDT_REPO 必填：必须提供插件仓库路径以校验隔离性');

{
  const norm = (p) => {
    const r = resolve(p).replace(/\\+/g, '/').replace(/\/+$/, '');
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const overlaps = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
  const userDsh = norm(join(homedir(), '.dsh'));
  const homeNorm = norm(dshHome);
  const rootNorm = norm(root);
  const ws = norm(workspaceDir);
  const rp = norm(repoDir);
  if (overlaps(homeNorm, userDsh) || overlaps(rootNorm, userDsh)) {
    throw new Error(`拒绝执行：隔离目录 (${dshHome} / ${root}) 严禁与用户目录 (${userDsh}) 重叠`);
  }
  if (overlaps(ws, rp) || overlaps(rootNorm, rp)) {
    throw new Error(`拒绝执行：工作区或 profile 目录严禁与项目仓库 (${repoDir}) 重叠`);
  }
}
const shots = process.env.RDT_SHOTS ?? join(root, 'shots');
mkdirSync(shots, { recursive: true });

/** GUI 的中英文标签，按顺序尝试，取第一个存在的。 */
const LABELS = {
  welcome: ['继续', 'Continue'],
};

const results = [];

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

/** 关闭可能出现的欢迎弹窗。 */
async function dismissWelcome(page) {
  for (const name of LABELS.welcome) {
    const btn = page.getByRole('button', { name, exact: true });
    if (await btn.count()) {
      await btn.first().click();
      await page.waitForTimeout(1200);
      return true;
    }
  }
  return false;
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: process.env.RDT_HEADLESS !== '0',
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 1000 },
  locale: 'zh-CN',
});
const page = await context.newPage();
page.setDefaultTimeout(20000);

/** 页面内的同源请求；返回状态码、内容类型、原文与 JSON。 */
const api = (path, init) =>
  page.evaluate(
    async ({ path, init }) => {
      const response = await fetch(path, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...init,
      });
      const text = await response.text();
      let body = null;
      try {
        body = JSON.parse(text);
      } catch {
        // 非 JSON 回答保留原文
      }
      return {
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        text,
        body,
      };
    },
    { path, init },
  );

/** 探针路由请求；body 为空时 GET，否则 POST JSON。 */
async function probeRequest(body) {
  return api(
    '/api/dsh-practical-tools/agent-optimization/probe',
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
}

/** 读取探针快照；失败时抛出带响应原文的错误。 */
async function readProbe() {
  const answer = await probeRequest();
  if (answer.status !== 200 || answer.body?.ok !== true || answer.body?.probe === undefined) {
    throw new Error(`探针读取失败：HTTP ${answer.status} ${answer.text.slice(0, 200)}`);
  }
  return answer.body.probe;
}

/** 轮询探针直到断言条件成立。 */
async function waitForProbe(predicate, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await readProbe();
    if (predicate(last)) return last;
    await page.waitForTimeout(200);
  }
  throw new Error(`探针条件未满足，最后快照：${JSON.stringify(last)}`);
}

/** 新建空白会话、选择测试工作区并等待输入框可用。 */
async function selectWorkspaceDraft() {
  const newButton = page
    .locator('button[aria-label="新建会话"]')
    .filter({ hasText: '新会话' })
    .first();
  if (await newButton.count()) {
    await newButton.click();
  } else {
    await page.keyboard.press('Control+Alt+N');
  }
  await page.waitForTimeout(1500);
  const placeholder = page.getByText('描述你想要构建的内容');
  if (!(await placeholder.isVisible().catch(() => false))) {
    const trigger = page.getByRole('button', { name: '选择工作区' });
    if (await trigger.count()) {
      await trigger.first().click();
      await page.waitForTimeout(600);
      const item = page.getByRole('menuitem').first();
      if (await item.count()) await item.click();
      await page.waitForTimeout(500);
    }
    if ((await page.locator('[data-composer-input]').count()) > 0) {
      await clearComposer(page);
    }
  }
  await placeholder.waitFor({ state: 'visible', timeout: 15000 });
}

/** 在输入框中发送一条消息并等待 mock provider 完成至少一次请求。 */
async function sendMockPrompt(text) {
  const requestsPath = join(root, 'requests.jsonl');
  const countRequests = () =>
    existsSync(requestsPath)
      ? readFileSync(requestsPath, 'utf8')
          .split('\n')
          .filter((line) => line.trim() !== '').length
      : 0;
  const before = countRequests();
  const beforeReplies = await page.getByText('mock：已收到').count();
  const composer = page.locator('[data-composer-input]');
  const box = await composer.boundingBox();
  if (box === null) throw new Error('输入框不可见');
  await page.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
  await page.keyboard.type(text);
  const send = page.getByRole('button', { name: '发送消息' });
  assert.equal(await send.isEnabled(), true, '发送按钮不可用');
  await send.click();
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (
      countRequests() > before &&
      (await page.getByText('mock：已收到').count()) > beforeReplies
    ) {
      return countRequests();
    }
    await page.waitForTimeout(200);
  }
  throw new Error('等待 mock provider 响应超时');
}

/** 读取 requests.jsonl 中最近一次模型请求的条目数与工具定义列表（每轮请求 1 行，无去重偏差）。 */
function latestMockRequestTools() {
  const requestsPath = join(root, 'requests.jsonl');
  if (!existsSync(requestsPath)) return { count: 0, tools: [] };
  const lines = readFileSync(requestsPath, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '');
  if (lines.length === 0) return { count: 0, tools: [] };
  try {
    const last = JSON.parse(lines[lines.length - 1]);
    const tools = (last.tools ?? []).filter((tool) => typeof tool?.name === 'string');
    return { count: lines.length, tools };
  } catch {
    return { count: lines.length, tools: [] };
  }
}

/** 读取最近一次请求的工具定义列表。 */
function latestRequestTools() {
  return latestMockRequestTools().tools;
}

/** 读取最近一次请求的工具名。 */
function latestRequestToolNames() {
  return latestRequestTools().map((tool) => tool.name);
}

/** 等待最近请求的工具名满足断言条件（minRequestCount 防止读到上一轮结果）。 */
async function waitForRequestTools(predicate, timeout = 15000, minRequestCount = 0) {
  const deadline = Date.now() + timeout;
  let last = [];
  while (Date.now() < deadline) {
    const snap = latestMockRequestTools();
    last = snap.tools.map((tool) => tool.name);
    if (snap.count > minRequestCount && predicate(last)) return last;
    await page.waitForTimeout(200);
  }
  throw new Error(`请求工具列表未满足条件：${JSON.stringify(last)}`);
}

/** 读取后端结果并写入实机测试报告，保留结果与截图索引。 */
function writeReport() {
  const backendPath = join(root, 'results.json');
  let backend = [];
  if (existsSync(backendPath)) {
    try {
      backend = JSON.parse(readFileSync(backendPath, 'utf8'));
    } catch {
      backend = [];
    }
  }
  const env = backend.find((row) => row.label === 'ENV') ?? {};
  const cell = (value) =>
    String(value ?? '')
      .replaceAll('|', '\\|')
      .replaceAll('\n', ' ');
  const table = (rows) => {
    if (rows.length === 0) return ['无。'];
    const lines = ['| 用例 | 结果 | 关键断言 |', '| --- | --- | --- |'];
    for (const row of rows) {
      const detail =
        row.detail !== undefined
          ? JSON.stringify(row.detail)
          : row.error
            ? String(row.error).split('\n')[0]
            : '';
      lines.push(
        `| ${cell(row.label)} | ${cell(row.status)} | \`${cell(detail).slice(0, 300)}\` |`,
      );
    }
    return lines;
  };
  const backendCases = backend.filter((row) => row.status === 'PASS' || row.status === 'FAIL');
  const shotsDir = shots;
  const shotFiles = existsSync(shotsDir)
    ? readdirSync(shotsDir)
        .filter((name) => name.endsWith('.png'))
        .sort()
    : [];
  const lines = [
    '# 实机测试报告',
    '',
    '## 环境',
    `- 宿主版本：${env.dshVersion ?? 'unknown'}`,
    `- profile：${env.profile ?? process.env.RDT_PROFILE ?? root}`,
    `- profile 目录：${root}`,
    `- Node.js：${env.node ?? process.version}`,
    `- 平台：${env.platform ?? process.platform}`,
    `- 浏览器：Playwright Chrome${process.env.RDT_HEADLESS === '0' ? '（有头）' : '（无头）'}`,
    '- GUI 访问地址：从 profile 的 `gui-run.log` 读取',
    '',
    '## 后端与装载',
    ...table(backendCases),
    '',
    '## 浏览器与路由',
    ...table(results),
    '',
    '## 发现的问题',
    ...(results.some((row) => row.status === 'FAIL') || backend.some((row) => row.status === 'FAIL')
      ? ['见上方 FAIL 行与结果 JSON 中的错误栈。']
      : ['无。']),
    '',
    '## 产物',
    `- ${join(root, 'results.json')}`,
    `- ${join(root, 'browser-results.json')}`,
    `- ${join(root, 'report.md')}`,
    `- ${join(root, 'requests.jsonl')}`,
    `- ${join(root, 'gui-run.log')}`,
    ...shotFiles.map((name) => `- ${join(shotsDir, name)}`),
    '',
  ];
  writeFileSync(join(root, 'report.md'), lines.join('\n'));
}

/** 计算颜色里的 alpha；兼容 rgba()、rgb() 与 color(srgb …) 三种写法。 */
function alphaOf(color) {
  const rgb = /rgba?\(([^)]+)\)/.exec(color);
  if (rgb) {
    const parts = rgb[1].split(/[,/\s]+/).filter(Boolean);
    if (parts.length < 4) return 1;
    return parts[3].endsWith('%') ? Number.parseFloat(parts[3]) / 100 : Number(parts[3]);
  }
  const slash = /\/\s*([0-9.]+)(%?)\s*\)/.exec(color);
  return slash ? Number(slash[1]) / (slash[2] === '%' ? 100 : 1) : 1;
}

/** 创建会话并打开右侧文件页，返回时文件树已渲染。 */
async function openFilesPanel(page) {
  if ((await page.locator('[data-sidebar-right-session]').count()) === 0) {
    const trigger = page.getByRole('button', { name: '选择工作区' });
    if ((await trigger.count()) > 0) {
      await trigger.click();
      await page.getByRole('menuitem').filter({ hasNotText: '添加工作区' }).first().click();
      await page.waitForTimeout(1200);
    }
  }
  const expand = page.locator('[data-sidebar-right-expand]');
  if ((await expand.count()) > 0 && (await expand.first().isVisible())) {
    await expand.first().click();
    await page.waitForTimeout(500);
  }
  const guideFiles = page.locator('[data-sidebar-right-guide-entry="files"]');
  if ((await guideFiles.count()) > 0) {
    await guideFiles.first().click();
    await page.waitForTimeout(1000);
  }
  await page
    .locator('li[data-files-entry][data-files-path]')
    .first()
    .waitFor({ state: 'attached', timeout: 15000 });
}

/** 点击输入框右侧空白处聚焦，避免点到引用芯片触发打开文件。 */
async function clickComposer(page) {
  const composer = page.locator('[data-composer-input]');
  const box = await composer.boundingBox();
  if (box === null) throw new Error('输入框不可见');
  await page.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
}

/** 清空输入框草稿。 */
async function clearComposer(page) {
  await clickComposer(page);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(250);
}

/** 读取输入框草稿正文与引用芯片标签。 */
async function composerSnapshot(page) {
  return page.locator('[data-composer-input]').evaluate((el) => ({
    text: el.innerText,
    chips: [...el.querySelectorAll('[data-composer-chip="reference"]')].map(
      (chip) => chip.textContent?.trim() ?? '',
    ),
  }));
}

/** 读取右侧当前选中标签标题。 */
async function activeRightTab(page) {
  return (
    await page
      .locator('[data-sidebar-right-panel] [role="tab"][aria-selected="true"]')
      .first()
      .innerText()
  ).trim();
}

/** 读取文件树行悬停 @ 伪元素的样式边界与热区中心坐标。 */
async function mentionGeometry(row) {
  const rowDiv = row.locator(':scope > div');
  const action = rowDiv.locator(':scope > button, :scope > span').first();
  const geometry = await action.evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    const actionRect = el.getBoundingClientRect();
    const label = el.lastElementChild ?? el;
    const labelRect = label.getBoundingClientRect();
    const width = Number.parseFloat(after.width);
    const height = Number.parseFloat(after.height);
    const style = getComputedStyle(el);
    const gap = Number.parseFloat(style.columnGap || style.gap) || 6;
    const resolvedWidth = Number.isFinite(width) ? width : 0;
    return {
      content: after.content,
      color: after.color,
      width: resolvedWidth,
      height: Number.isFinite(height) ? height : 0,
      x: labelRect.right + gap + (resolvedWidth || 20) / 2,
      y: actionRect.top + actionRect.height / 2,
      labelRight: labelRect.right,
      actionRight: actionRect.right,
    };
  });
  return { rowDiv, action, geometry };
}

/** 悬停文件树行并把指针移到 @ 热区，返回命中状态与颜色。 */
async function hoverMention(row) {
  const { rowDiv, action } = await mentionGeometry(row);
  await rowDiv.hover();
  await page.waitForTimeout(150);
  const { geometry } = await mentionGeometry(row);
  await page.mouse.move(geometry.x - 16, geometry.y, { steps: 4 });
  await page.mouse.move(geometry.x, geometry.y, { steps: 4 });
  await page.waitForTimeout(200);
  return {
    action,
    geometry,
    hoverAttr: await action.getAttribute('data-dsh-sft-mention-hover'),
    color: await action.evaluate((el) => getComputedStyle(el, '::after').color),
  };
}

/** 点击文件树行名称右侧 @ 热区插入引用。 */
async function clickMention(row) {
  const hovered = await hoverMention(row);
  await page.mouse.click(hovered.geometry.x, hovered.geometry.y);
  await page.waitForTimeout(450);
  return hovered;
}

// 截图与用例都会读取这两个按钮；文案来自插件中文字典
const sweepButton = page.locator('button[aria-label="清理会话"]');
const restartButton = page.locator('button[aria-label="重启 DSH"]');

const consoleErrors = [];
/** 故意触发的反向 HTTP 校验（如 400/404/409）会在 Chrome 控制台产生对应状态码日志，此处仅精确消费该次预期日志。 */
const expectedHttpErrorQueue = [];
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const text = message.text();
  const idx = expectedHttpErrorQueue.findIndex(
    (status) =>
      text.includes('Failed to load resource: the server responded with a status of') &&
      text.includes(String(status)),
  );
  if (idx >= 0) {
    expectedHttpErrorQueue.splice(idx, 1);
    return;
  }
  consoleErrors.push(text);
});
page.on('pageerror', (error) => consoleErrors.push(error.message));

/** 发起预期返回非 2xx 状态码的反向测试请求，精确登记预期控制台状态日志。 */
async function apiExpectError(expectedStatus, path, init) {
  expectedHttpErrorQueue.push(expectedStatus);
  return api(path, init);
}

try {
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
  if (resp?.status() !== 200) throw new Error(`打开 GUI 失败：HTTP ${resp?.status()}`);
  await page.waitForTimeout(5000);
  const dismissed = await dismissWelcome(page);
  console.log('GUI 已加载', JSON.stringify({ welcome: dismissed }));

  await check('A3 状态路由报告全部九项功能行激活', async () => {
    const answer = await api('/api/dsh-practical-tools/status');
    assert.equal(answer.status, 200, `状态路由返回 HTTP ${answer.status}`);
    const rows = answer.body?.rows ?? {};
    const KEYS = [
      'sweeper',
      'reasoningReset',
      'claudeSkills',
      'restart',
      'mobile',
      'officialFeatures',
      'agentOptimization',
      'sidebarFileTools',
      'perfOptimization',
    ];
    for (const key of KEYS) {
      assert.equal(rows[key], true, `rows.${key} 应为 true，实际为 ${JSON.stringify(rows[key])}`);
    }
    assert.deepEqual(
      Object.keys(rows).sort(),
      [...KEYS].sort(),
      `状态路由键集不符：${JSON.stringify(Object.keys(rows))}`,
    );
    return { rows };
  });

  await check('A4 探针路由返回协调与功能计数', async () => {
    const answer = await api('/api/dsh-practical-tools/agent-optimization/probe');
    assert.equal(answer.status, 200, `探针路由返回 HTTP ${answer.status}`);
    const body = answer.body ?? {};
    assert.equal(body.ok, true, '探针路由应回答 ok:true');
    assert.equal(body.available, true, '探针路由应回答 available:true');
    const probe = body.probe ?? {};
    assert.equal(typeof probe.activeListeners, 'number', '探针缺少 activeListeners');
    assert(probe.activeListeners >= 2, `探针活跃监听数为 ${probe.activeListeners}`);
    assert.equal(typeof probe.toolsChangeEvents, 'number', '探针缺少 toolsChangeEvents');
    assert.equal(typeof probe.suppressedEvents, 'number', '探针缺少 suppressedEvents');
    assert.equal(typeof probe.batchesFlushed, 'number', '探针缺少 batchesFlushed');
    assert.equal(typeof probe.syncDurationMaxMs, 'number', '探针缺少 syncDurationMaxMs');
    assert.equal(probe.errors, 0, `探针记录错误数 ${probe.errors}`);
    assert.equal(typeof probe.syncs, 'object', '探针缺少 syncs');
    assert.equal(typeof probe.features, 'object', '探针缺少 features');
    return {
      activeListeners: probe.activeListeners,
      toolsChangeEvents: probe.toolsChangeEvents,
      batchesFlushed: probe.batchesFlushed,
      errors: probe.errors,
    };
  });

  await check('C1 侧栏出现清理会话与重启按钮', async () => {
    await sweepButton.waitFor({ state: 'visible', timeout: 30000 });
    await restartButton.waitFor({ state: 'visible', timeout: 30000 });
    assert.equal(await sweepButton.count(), 1, '清理会话按钮数量不为 1');
    assert.equal(await restartButton.count(), 1, '重启按钮数量不为 1');
    await page.screenshot({ path: join(shots, 'c1-sidebar.png'), fullPage: true });
    return { sweeper: true, restart: true };
  });

  await check('C2 两个按钮的悬停样式一致', async () => {
    const idle = await sweepButton.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert(alphaOf(idle) < 0.02, `清理会话按钮静止时背景不透明：${idle}`);

    const hovered = async (locator) => {
      await locator.hover();
      await page.waitForTimeout(200);
      return locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    };
    const sweep = await hovered(sweepButton);
    const restart = await hovered(restartButton);
    const sweepAlpha = alphaOf(sweep);
    const restartAlpha = alphaOf(restart);
    assert(Math.abs(sweepAlpha - 0.12) < 0.03, `清理会话悬停底色 alpha=${sweepAlpha}：${sweep}`);
    assert(Math.abs(restartAlpha - 0.12) < 0.03, `重启悬停底色 alpha=${restartAlpha}：${restart}`);
    assert(
      Math.abs(sweepAlpha - restartAlpha) < 0.01,
      `两个按钮悬停 alpha 不一致：${sweepAlpha} / ${restartAlpha}`,
    );
    await page.screenshot({ path: join(shots, 'c2-hover.png'), fullPage: true });
    return { sweep, restart, alpha: sweepAlpha };
  });

  await check('C3 手机断点加载样式并放大触控控件', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    const mobile = await page.evaluate(() => {
      const html = document.documentElement.getAttribute('data-dsh-mobile-css');
      const rules = [...document.styleSheets]
        .flatMap((sheet) => {
          try {
            return [...sheet.cssRules];
          } catch {
            return [];
          }
        })
        .map((rule) => rule.cssText)
        .join('\n');
      const sizeOf = (label) => {
        const button = document.querySelector(`button[aria-label="${label}"]`);
        if (button === null) return null;
        const style = getComputedStyle(button);
        return {
          minWidth: Number.parseFloat(style.minWidth) || 0,
          minHeight: Number.parseFloat(style.minHeight) || 0,
        };
      };
      return {
        html,
        media: matchMedia('(max-width: 767px)').matches,
        hasTouchRule: /min-height:\s*44px/.test(rules),
        hasDrawerWidth: /328px/.test(rules),
        sweep: sizeOf('清理会话'),
        restart: sizeOf('重启 DSH'),
      };
    });
    assert.equal(
      mobile.html === 'link' || mobile.html === 'style',
      true,
      `html 标记为 ${mobile.html}`,
    );
    assert.equal(mobile.media, true, '390px 宽度未命中手机断点');
    assert.equal(mobile.hasTouchRule, true, '样式表缺少 44px 触控尺寸规则');
    assert.equal(mobile.hasDrawerWidth, true, '样式表缺少 328px 抽屉宽度');
    for (const [label, size] of [
      ['清理会话', mobile.sweep],
      ['重启 DSH', mobile.restart],
    ]) {
      assert(size, `手机断点下找不到${label}按钮`);
      assert(size.minWidth >= 44, `${label} 的最小宽度为 ${size.minWidth}px`);
      assert(size.minHeight >= 44, `${label} 的最小高度为 ${size.minHeight}px`);
    }
    await page.screenshot({ path: join(shots, 'c3-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 1000 });
    return { flag: mobile.html, drawer: 328, touch: 44 };
  });

  await check('C5 悬停文件出现 @ 伪元素并插入引用', async () => {
    await openFilesPanel(page);
    const fileRow = page
      .locator('li[data-files-entry="file"][data-files-path$="README.md"]')
      .first();
    await fileRow.waitFor({ state: 'attached' });
    const idle = await mentionGeometry(fileRow);
    assert.equal(idle.geometry.content, 'none', `未悬停时出现 @ 伪元素：${idle.geometry.content}`);
    assert.equal(idle.geometry.width, 0, `未悬停时 @ 伪元素有宽度：${idle.geometry.width}`);
    const beforeBox = await idle.action.boundingBox();
    const beforeRowBox = await idle.rowDiv.boundingBox();
    await idle.rowDiv.hover();
    await page.waitForTimeout(200);
    const hovered = await mentionGeometry(fileRow);
    assert.equal(
      hovered.geometry.content,
      '"@"',
      `悬停后没有 @ 伪元素：${hovered.geometry.content}`,
    );
    assert(
      hovered.geometry.width >= 18 && hovered.geometry.height >= 18,
      `@ 伪元素尺寸异常：${hovered.geometry.width}x${hovered.geometry.height}`,
    );
    const afterBox = await idle.action.boundingBox();
    assert(
      beforeBox && afterBox && Math.abs(beforeBox.x - afterBox.x) < 0.5,
      '悬停显示 @ 改变了文件行名称布局',
    );
    assert(
      beforeRowBox && hovered.geometry.x < beforeRowBox.x + beforeRowBox.width - 40,
      '@ 伪元素位于文件行最右侧',
    );
    const gapToName = hovered.geometry.x - hovered.geometry.width / 2 - hovered.geometry.labelRight;
    assert(gapToName >= 1 && gapToName <= 12, `@ 伪元素未紧跟名称右侧：间距 ${gapToName}px`);
    const successColor = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--dsw-alias-state-success-primary)';
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    const successRgb = successColor.match(/\d+/g)?.map(Number) ?? [];
    assert(
      successRgb.length >= 3 && successRgb[1] > successRgb[0] && successRgb[1] > successRgb[2],
      `宿主成功色不是绿色：${successColor}`,
    );
    assert.notEqual(hovered.geometry.color, successColor, '仅悬停文件行时 @ 提前变绿');

    const focusedHover = await hoverMention(fileRow);
    assert.equal(focusedHover.hoverAttr, 'true', '指针进入 @ 热区后未标记悬停状态');
    assert.equal(
      focusedHover.color,
      successColor,
      `@ 热区悬停未使用宿主成功色：${focusedHover.color} != ${successColor}`,
    );

    await clearComposer(page);
    await clickComposer(page);
    await page.keyboard.type('keep me please');
    await page.keyboard.press('Control+A');
    await clickMention(fileRow);
    let snapshot = await composerSnapshot(page);
    assert(snapshot.text.includes('keep me please'), `点击 @ 替换了选区：${snapshot.text}`);
    assert.equal(snapshot.chips.length, 1, `首次点击引用数量为 ${snapshot.chips.length}`);
    assert.equal(snapshot.chips[0], 'README.md', `文件引用标签为 ${snapshot.chips[0]}`);
    await clickMention(fileRow);
    snapshot = await composerSnapshot(page);
    assert(snapshot.text.includes('keep me please'), `连续点击替换了选区：${snapshot.text}`);
    assert.equal(snapshot.chips.length, 2, `连续点击引用数量为 ${snapshot.chips.length}`);
    assert.deepEqual(snapshot.chips, ['README.md', 'README.md'], '连续点击未按顺序追加引用');
    const focused = await page.evaluate(
      () => document.activeElement?.hasAttribute('data-composer-input') === true,
    );
    assert.equal(focused, true, '点击 @ 后输入框未重新聚焦');
    assert.equal(await activeRightTab(page), '文件', '点击 @ 打开了文件或切换了标签');
    await page.screenshot({ path: join(shots, 'c5-hover-file.png'), fullPage: true });
    return {
      idle: idle.geometry.content,
      hovered: hovered.geometry.content,
      size: [hovered.geometry.width, hovered.geometry.height],
      gapToName,
      color: [hovered.geometry.color, focusedHover.color],
      chips: snapshot.chips,
    };
  });

  await check('C6 文件夹 @ 引用不改变展开状态', async () => {
    await clearComposer(page);
    const cleared = await composerSnapshot(page);
    assert.equal(cleared.chips.length, 0, '清空后草稿仍有引用芯片');
    const folderRow = page
      .locator('li[data-files-entry="directory"][data-files-path$="src"]')
      .first();
    await folderRow.waitFor({ state: 'attached' });
    const trigger = folderRow.locator(':scope > div > button').first();
    const beforeCount = await page.locator('li[data-files-entry][data-files-path]').count();
    const beforeExpanded = await trigger.getAttribute('aria-expanded');
    const hovered = await hoverMention(folderRow);
    assert.equal(
      hovered.geometry.content,
      '"@"',
      `悬停文件夹行没有 @ 伪元素：${hovered.geometry.content}`,
    );
    await page.mouse.click(hovered.geometry.x, hovered.geometry.y);
    await page.waitForTimeout(450);
    const snapshot = await composerSnapshot(page);
    assert.equal(snapshot.chips.length, 1, `文件夹点击引用数量为 ${snapshot.chips.length}`);
    assert.equal(snapshot.chips[0], 'src/', `文件夹引用标签为 ${snapshot.chips[0]}`);
    assert.equal(
      await page.locator('li[data-files-entry][data-files-path]').count(),
      beforeCount,
      '点击文件夹 @ 改变了文件树展开状态',
    );
    assert.equal(
      await trigger.getAttribute('aria-expanded'),
      beforeExpanded,
      '点击文件夹 @ 改变了 aria-expanded',
    );
    await trigger.click();
    await page.waitForTimeout(500);
    const expandedAfter = await trigger.getAttribute('aria-expanded');
    assert.notEqual(expandedAfter, beforeExpanded, '文件夹主按钮无法展开');
    await trigger.click();
    await page.waitForTimeout(400);
    assert.equal(
      await trigger.getAttribute('aria-expanded'),
      beforeExpanded,
      '文件夹主按钮无法收起',
    );
    await page.screenshot({ path: join(shots, 'c6-hover-folder.png'), fullPage: true });
    return { chip: snapshot.chips[0], beforeExpanded, expandedAfter };
  });

  await check('C7 原生右键添加到对话保留光标与选区', async () => {
    await clearComposer(page);
    await clickComposer(page);
    await page.keyboard.type('keep me please');
    await page.keyboard.press('Control+A');
    const fileRow = page
      .locator('li[data-files-entry="file"][data-files-path$="README.md"]')
      .first();
    await fileRow.locator(':scope > div > button').first().click({ button: 'right' });
    await page.waitForTimeout(450);
    const menu = page.locator('[role="menu"]').last();
    await menu.waitFor({ state: 'visible' });
    const labels = (await menu.getByRole('menuitem').allInnerTexts()).map((text) => text.trim());
    assert(
      labels.includes('在侧边栏打开') && labels.includes('复制文件路径'),
      `右键菜单缺少原生项：${JSON.stringify(labels)}`,
    );
    assert.equal(
      labels.filter((label) => label === '添加到对话').length,
      1,
      `右键菜单「添加到对话」重复或缺失：${JSON.stringify(labels)}`,
    );
    await menu.getByRole('menuitem', { name: '添加到对话', exact: true }).click();
    await page.waitForTimeout(450);
    const snapshot = await composerSnapshot(page);
    assert(snapshot.text.includes('keep me please'), `原生右键替换了选区：${snapshot.text}`);
    assert.equal(snapshot.chips.length, 1, `原生右键引用数量为 ${snapshot.chips.length}`);
    assert.equal(snapshot.chips[0], 'README.md', `原生右键引用标签为 ${snapshot.chips[0]}`);
    const focused = await page.evaluate(
      () => document.activeElement?.hasAttribute('data-composer-input') === true,
    );
    assert.equal(focused, true, '原生右键添加后输入框未聚焦');
    assert.equal(await activeRightTab(page), '文件', '原生右键添加后打开了文件');
    await page.screenshot({ path: join(shots, 'c7-native-menu.png'), fullPage: true });
    return { items: labels.length, chips: snapshot.chips };
  });

  await check('C8 搜索树与预览旁文件树支持悬停 @', async () => {
    await clearComposer(page);
    const searchToggle = page.locator('[data-files-search-toggle]');
    await searchToggle.click();
    const searchInput = page.locator('[data-files-search]');
    await searchInput.waitFor({ state: 'visible' });
    await searchInput.fill('README');
    await page.waitForTimeout(900);
    const resultRow = page
      .locator('li[data-files-entry="file"][data-files-path$="README.md"]')
      .first();
    await resultRow.waitFor({ state: 'attached' });
    const resultHover = await hoverMention(resultRow);
    assert.equal(resultHover.geometry.content, '"@"', '搜索结果行悬停未显示 @ 伪元素');
    await page.mouse.click(resultHover.geometry.x, resultHover.geometry.y);
    await page.waitForTimeout(450);
    let snapshot = await composerSnapshot(page);
    assert.equal(snapshot.chips.length, 1, `搜索树点击引用数量为 ${snapshot.chips.length}`);
    assert.equal(snapshot.chips[0], 'README.md', `搜索树引用标签为 ${snapshot.chips[0]}`);

    await searchInput.fill('');
    await searchToggle.click();
    await page.waitForTimeout(700);
    await page
      .locator('li[data-files-entry="file"][data-files-path$="README.md"] > div > button')
      .first()
      .click();
    await page.waitForTimeout(1000);
    const navToggle = page.locator('[data-files-navigator-toggle]');
    await navToggle.click();
    await page.waitForTimeout(700);
    const navigator = page.locator('[data-files-navigator]');
    await navigator.waitFor({ state: 'visible' });
    const navRow = navigator
      .locator('li[data-files-entry="file"][data-files-path$="README.md"]')
      .first();
    await navRow.waitFor({ state: 'attached' });
    const navHover = await hoverMention(navRow);
    assert.equal(navHover.geometry.content, '"@"', '预览旁文件树悬停未显示 @ 伪元素');
    await page.mouse.click(navHover.geometry.x, navHover.geometry.y);
    await page.waitForTimeout(450);
    snapshot = await composerSnapshot(page);
    assert.equal(snapshot.chips.length, 2, `预览旁文件树引用数量为 ${snapshot.chips.length}`);
    assert.deepEqual(snapshot.chips, ['README.md', 'README.md'], '预览旁文件树引用顺序不符');
    assert.equal(await activeRightTab(page), 'README.md', '点击预览旁 @ 改变了当前标签');
    await page.screenshot({ path: join(shots, 'c8-search-preview.png'), fullPage: true });
    return { chips: snapshot.chips, tab: await activeRightTab(page) };
  });

  await check('C11 性能优化前端分包注入样式表', async () => {
    const styleInfo = await page.evaluate(() => {
      const el = document.getElementById('dsh-perf-optimization-style');
      return el ? { tag: el.tagName, text: el.textContent ?? '' } : null;
    });
    assert(styleInfo, '页面未注入 #dsh-perf-optimization-style 样式表');
    assert.equal(styleInfo.tag, 'STYLE', '性能优化样式元素应为 <style>');
    assert(
      styleInfo.text.includes('transition: none !important'),
      '性能优化样式缺少 transition: none !important 规则',
    );
    return { injected: true, bytes: styleInfo.text.length };
  });

  await check('C12 侧栏文件能力增强编辑、选区与保存闭环', async () => {
    // 关闭预览旁文件树并切回「文件」标签，打开隔离工作区根层 config.json 进入 CodeMirror 编辑与保存
    const filesTab = page.getByRole('tab', { name: '文件' }).first();
    await filesTab.click();
    await page.waitForTimeout(400);
    const configRow = page
      .locator('li[data-files-entry="file"][data-files-path$="config.json"] > div > button')
      .first();
    await configRow.waitFor({ state: 'visible', timeout: 10000 });
    await configRow.click();
    const cmContent = page.locator('[data-dsh-sft-cm-host="true"] .cm-content').first();
    try {
      await cmContent.waitFor({ state: 'visible', timeout: 15000 });
    } catch (err) {
      await page.screenshot({ path: join(shots, 'c12-debug.png'), fullPage: true });
      throw err;
    }
    const configFile = join(workspaceDir, 'config.json');
    const original = readFileSync(configFile, 'utf8');
    try {
      await cmContent.click();
      await page.keyboard.press('Control+End');
      const marker = `\n// rdt-edit-${Date.now()}`;
      await page.keyboard.type(marker);
      await page.waitForTimeout(300);
      await page.keyboard.press('Control+s');
      const deadline = Date.now() + 10000;
      let persisted = '';
      while (Date.now() < deadline) {
        persisted = readFileSync(configFile, 'utf8');
        if (persisted.includes(marker.trim())) break;
        await page.waitForTimeout(200);
      }
      assert(persisted.includes(marker.trim()), 'CodeMirror 编辑后按 Ctrl+S 未写入隔离工作区磁盘');
      await page.screenshot({ path: join(shots, 'c12-editor-save.png'), fullPage: true });
      return { editorMounted: true, saved: true };
    } finally {
      writeFileSync(configFile, original, 'utf8');
    }
  });

  await check('E1 真实会话、探针快照与工具写入压力', async () => {
    // 重新加载页面，关闭前序用例打开的文件栏与搜索态，回到新会话界面。
    const reloaded = await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (reloaded?.status() !== 200)
      throw new Error(`重新打开 GUI 失败：HTTP ${reloaded?.status()}`);
    await page.waitForTimeout(2500);
    await dismissWelcome(page);
    await selectWorkspaceDraft();
    const reset = await probeRequest({ action: 'reset' });
    assert.equal(reset.status, 200, `重置探针返回 HTTP ${reset.status}`);
    assert.equal(reset.body?.ok, true, `重置探针失败：${reset.text.slice(0, 200)}`);
    await sendMockPrompt('prepare session');
    await selectWorkspaceDraft();
    await sendMockPrompt('probe stress session');
    const afterTurn = await waitForProbe(
      (probe) =>
        (probe.features?.slimShadowsRegistered ?? 0) > 0 &&
        (probe.features?.jobShadowsRegistered ?? 0) > 0 &&
        (probe.features?.workdirShadowsRegistered ?? 0) > 0,
      15000,
    );
    const expectedListeners = process.platform === 'win32' ? 4 : 3;
    assert.equal(
      afterTurn.activeListeners,
      expectedListeners,
      `活跃监听数为 ${afterTurn.activeListeners}`,
    );
    assert.equal(afterTurn.errors, 0, `探针错误数 ${afterTurn.errors}`);
    assert(afterTurn.features.slimShadowsRegistered > 0, '精简工具 Schema 未注册影子');
    assert(afterTurn.features.jobShadowsRegistered > 0, '后台任务等待规范未注册影子');
    assert(afterTurn.features.workdirShadowsRegistered > 0, 'changeWorkdir 未注册影子');

    const resetAgain = await probeRequest({ action: 'reset' });
    assert.equal(resetAgain.body?.ok, true, '第二次重置探针失败');
    const stress = await probeRequest({ action: 'stress', iterations: 100 });
    assert.equal(stress.status, 200, `压力动作返回 HTTP ${stress.status}`);
    const body = stress.body ?? {};
    assert.equal(body.ok, true, `压力动作失败：${stress.text.slice(0, 200)}`);
    assert.equal(body.iterations, 100, '压力动作迭代次数不符');
    assert(body.agents >= 1, `压力动作活跃 Agent 数为 ${body.agents}`);
    assert.equal(body.registered, 100 * body.agents, '临时工具注册次数不符');
    assert(body.durationMs < 1000, `压力动作耗时 ${body.durationMs}ms`);
    const probe = body.probe ?? {};
    assert.equal(
      probe.activeListeners,
      expectedListeners,
      `压力后活跃监听数为 ${probe.activeListeners}`,
    );
    assert.equal(probe.batchesScheduled, 1, `批次安排数 ${probe.batchesScheduled}`);
    assert.equal(probe.batchesFlushed, 1, `批次刷新数 ${probe.batchesFlushed}`);
    assert.equal(probe.listenerRuns, expectedListeners, `监听调用数 ${probe.listenerRuns}`);
    assert.equal(
      probe.maxListenersPerBatch,
      expectedListeners,
      `单批最大监听数 ${probe.maxListenersPerBatch}`,
    );
    const expectedSyncs =
      process.platform === 'win32'
        ? {
            slimToolSchema: 1,
            jobBackgroundWait: 1,
            bashInsteadOfPwsh: 1,
            changeWorkdir: 1,
          }
        : {
            slimToolSchema: 1,
            jobBackgroundWait: 1,
            changeWorkdir: 1,
          };
    assert.deepEqual(probe.syncs, expectedSyncs);
    assert(probe.toolsChangeEvents >= 200, `事件计数 ${probe.toolsChangeEvents} 小于 200`);
    assert(probe.suppressedEvents > 0, '压力批次未记录屏蔽事件');
    assert.equal(probe.errors, 0, `压力批次错误数 ${probe.errors}`);
    assert(probe.flushDurationMaxMs < 250, `刷新耗时 ${probe.flushDurationMaxMs}ms`);
    assert(probe.syncDurationMaxMs < 200, `同步耗时 ${probe.syncDurationMaxMs}ms`);
    assert((probe.features?.slimShadowsRegistered ?? 0) > 0, '压力批次未重建精简工具影子');
    assert((probe.features?.jobShadowsRegistered ?? 0) > 0, '压力批次未重建后台任务影子');
    assert((probe.features?.workdirShadowsRegistered ?? 0) > 0, '压力批次未重建 workdir 影子');
    await page.screenshot({ path: join(shots, 'e1-probe-stress.png'), fullPage: true });
    return {
      agents: body.agents,
      events: probe.toolsChangeEvents,
      suppressed: probe.suppressedEvents,
      flushMaxMs: probe.flushDurationMaxMs,
      syncMaxMs: probe.syncDurationMaxMs,
      features: probe.features,
    };
  });

  await check('E2 完全权限挂载并释放 Git Bash 替换', async () => {
    if (process.platform !== 'win32') {
      return { skippedNonWindows: true };
    }
    const baseline = await readProbe();
    const beforeMounts = baseline.features?.bashMounts ?? 0;
    const beforeDecorations = baseline.features?.bashDecorations ?? 0;
    const beforeUnmounts = baseline.features?.bashUnmounts ?? 0;
    const permission = page.getByRole('button', { name: /访问模式，当前：/ });
    await permission.first().click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitem', { name: '完全权限', exact: true }).click();
    const dialog = page.locator('[role="dialog"]').last();
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    await dialog.getByText('我已了解风险，并愿意继续', { exact: true }).click();
    await dialog.getByRole('button', { name: '启用完全权限', exact: true }).click();

    const immediateTools = await (async () => {
      const r0 = latestMockRequestTools().count;
      await sendMockPrompt('full access immediate tool list');
      return waitForRequestTools(
        (names) => names.includes('read') && !names.includes('pwsh'),
        15000,
        r0,
      );
    })();
    const mounted = await waitForProbe(
      (probe) =>
        (probe.features?.bashMounts ?? 0) > beforeMounts &&
        (probe.features?.bashDecorations ?? 0) > beforeDecorations,
      15000,
    );
    assert.equal(
      await page
        .getByRole('button', { name: /访问模式，当前：/ })
        .first()
        .getAttribute('aria-label'),
      '访问模式，当前：完全权限',
      '权限未切换到完全权限',
    );
    assert(!immediateTools.includes('pwsh'), '切到完全权限后的首次请求仍包含 pwsh');

    const r1 = latestMockRequestTools().count;
    await sendMockPrompt('full access settled tool list');
    const fullTools = await waitForRequestTools(
      (names) => names.includes('bash') && !names.includes('pwsh'),
      15000,
      r1,
    );
    const fullToolDefs = latestRequestTools();
    const fullBash = fullToolDefs.find((t) => t.name === 'bash');
    const fullChangeWorkdir = fullToolDefs.find((t) => t.name === 'change_workdir');
    assert(fullChangeWorkdir, '完全权限请求工具列表缺少 change_workdir');
    assert.equal(fullBash?.parameters?.properties?.workdir, undefined, 'bash Schema 仍含 workdir');
    assert(
      !String(fullBash?.description ?? '').includes('pass `workdir`'),
      'bash 描述仍含 pass workdir 引导',
    );
    await page.screenshot({ path: join(shots, 'e2-full-access.png'), fullPage: true });

    await page
      .getByRole('button', { name: /访问模式，当前：/ })
      .first()
      .click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitem', { name: '工作区内修改', exact: true }).click();
    const r2 = latestMockRequestTools().count;
    await sendMockPrompt('workspace write tool list');
    const restrictedTools = await waitForRequestTools(
      (names) => names.includes('pwsh') && !names.includes('bash'),
      15000,
      r2,
    );
    const restrictedToolDefs = latestRequestTools();
    const restrictedPwsh = restrictedToolDefs.find((t) => t.name === 'pwsh');
    const restrictedChangeWorkdir = restrictedToolDefs.find((t) => t.name === 'change_workdir');
    assert(restrictedChangeWorkdir, '工作区内修改请求工具列表缺少 change_workdir');
    assert.equal(
      restrictedPwsh?.parameters?.properties?.workdir,
      undefined,
      'pwsh Schema 仍含 workdir',
    );
    assert(
      !String(restrictedPwsh?.description ?? '').includes('pass `workdir`'),
      'pwsh 描述仍含 pass workdir 引导',
    );
    const released = await waitForProbe(
      (probe) => (probe.features?.bashUnmounts ?? 0) > beforeUnmounts,
      15000,
    );
    assert.equal(
      await page
        .getByRole('button', { name: /访问模式，当前：/ })
        .first()
        .getAttribute('aria-label'),
      '访问模式，当前：工作区内修改',
      '权限未切回工作区内修改',
    );
    await page.screenshot({ path: join(shots, 'e2-workspace-write.png'), fullPage: true });
    return {
      mounts: mounted.features.bashMounts,
      decorations: mounted.features.bashDecorations,
      unmounts: released.features.bashUnmounts,
      immediateShells: immediateTools.filter((name) => name === 'pwsh' || name === 'bash'),
      fullShells: fullTools.filter((name) => name === 'pwsh' || name === 'bash'),
      restrictedShells: restrictedTools.filter((name) => name === 'pwsh' || name === 'bash'),
    };
  });

  await check('E3 配置面板渲染并实时开关能力', async () => {
    await page.getByRole('button', { name: '插件', exact: true }).click();
    const bundle = page.getByRole('button', { name: '查看 DSH 实用工具组合包' });
    await bundle.waitFor({ state: 'visible', timeout: 20000 });
    await bundle.click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: '配置 Agent优化' }).click();
    const panel = page.locator('[data-agent-optimization-config="true"]');
    await panel.waitFor({ state: 'visible', timeout: 20000 });
    const switches = page.locator('[data-agent-optimization-config="true"] [role="switch"]');
    assert.equal(await switches.count(), 4, '配置面板开关数量不是 4');
    for (const label of [
      '精简工具 Schema',
      '后台任务等待规范',
      'pwsh 替换为 bash',
      '工作区目录切换工具',
    ]) {
      const control = page.getByRole('switch', { name: label });
      assert.equal(await control.count(), 1, `缺少开关 ${label}`);
      assert.equal(await control.getAttribute('aria-checked'), 'true', `开关 ${label} 默认未开启`);
    }
    assert.equal(
      await page.locator('[data-agent-optimization-config="true"] input').count(),
      1,
      '配置面板缺少 Git Bash 路径输入框',
    );
    const before = await readProbe();
    const baselineReleased = before.features?.slimShadowsReleased ?? 0;
    const baselineRegistered = before.features?.slimShadowsRegistered ?? 0;
    const configPath = join(root, 'cordis.patch.yml');
    await page.getByRole('switch', { name: '精简工具 Schema' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await panel
      .getByText('已保存并生效。', { exact: true })
      .waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(
      await page.getByRole('switch', { name: '精简工具 Schema' }).getAttribute('aria-checked'),
      'false',
      '关闭后精简工具 Schema 开关仍为开启',
    );
    const off = await waitForProbe(
      (probe) =>
        probe.activeListeners === before.activeListeners - 1 &&
        (probe.features?.slimShadowsReleased ?? 0) > baselineReleased,
      15000,
    );
    assert(existsSync(configPath), `profile 补丁文件不存在：${configPath}`);
    assert.match(
      readFileSync(configPath, 'utf8'),
      /slimToolSchema:\s*false/,
      '关闭配置未持久化到 profile 补丁',
    );
    await page.screenshot({ path: join(shots, 'e3-config-off.png'), fullPage: true });

    await page.getByRole('switch', { name: '精简工具 Schema' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await panel
      .getByText('已保存并生效。', { exact: true })
      .waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(
      await page.getByRole('switch', { name: '精简工具 Schema' }).getAttribute('aria-checked'),
      'true',
      '重新开启后精简工具 Schema 开关仍为关闭',
    );
    const restored = await waitForProbe(
      (probe) =>
        probe.activeListeners === before.activeListeners &&
        (probe.features?.slimShadowsRegistered ?? 0) > baselineRegistered,
      15000,
    );
    assert(existsSync(configPath), `profile 补丁文件不存在：${configPath}`);
    assert.doesNotMatch(
      readFileSync(configPath, 'utf8'),
      /slimToolSchema:\s*false/,
      '重新开启后 profile 仍保留关闭值',
    );
    await page.screenshot({ path: join(shots, 'e3-config-on.png'), fullPage: true });
    return {
      listenersOff: off.activeListeners,
      listenersRestored: restored.activeListeners,
      released: restored.features.slimShadowsReleased,
      registered: restored.features.slimShadowsRegistered,
    };
  });

  await check('B1 清理会话路由拒绝空请求体', async () => {
    const answer = await apiExpectError(400, '/api/dsh-practical-tools/sweep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(answer.status, 400, `空请求体应返回 400，实际 ${answer.status}`);
    assert.equal(answer.body?.ok, false, '空请求体应回答 ok:false');
    return { status: answer.status };
  });

  await check('B2 清理会话路由返回计数', async () => {
    const answer = await api('/api/dsh-practical-tools/sweep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [], keepIds: [] }),
    });
    assert.equal(answer.status, 200, `清理路由返回 HTTP ${answer.status}`);
    assert.equal(answer.body?.ok, true, '清理路由应回答 ok:true');
    for (const key of ['archived', 'deleted', 'skipped', 'deferred', 'failed'])
      assert.equal(typeof answer.body?.[key], 'number', `清理结果缺少 ${key}`);
    return {
      archived: answer.body.archived,
      deleted: answer.body.deleted,
      skipped: answer.body.skipped,
    };
  });

  await check('B3 重启 info 路由返回进程信息', async () => {
    const answer = await api('/api/dsh-practical-tools/restart/info');
    assert.equal(answer.status, 200, `重启 info 返回 HTTP ${answer.status}`);
    assert.equal(typeof answer.body?.pid, 'number', '重启 info 缺少 pid');
    assert.equal(typeof answer.body?.startedAt, 'number', '重启 info 缺少 startedAt');
    assert.match(String(answer.body?.runtime), /^(web|desktop)$/, '重启 info 的 runtime 不合法');
    return { pid: answer.body.pid, runtime: answer.body.runtime };
  });

  await check('B4 手机样式表路由返回 328 宽度', async () => {
    const answer = await api('/api/dsh-practical-tools/mobile.css');
    assert.equal(answer.status, 200, `手机样式表返回 HTTP ${answer.status}`);
    assert.match(answer.contentType, /text\/css/, `内容类型为 ${answer.contentType}`);
    assert(!answer.text.includes('__DRAWER_WIDTH__'), '样式表仍含未替换的宽度占位符');
    assert(answer.text.includes('328px'), '样式表缺少 328px 抽屉宽度');
    assert(answer.text.includes('max-width: 767px'), '样式表缺少手机断点');
    return { bytes: answer.text.length };
  });

  await check('B5 已删除的调度状态路由返回 404', async () => {
    const answer = await apiExpectError(404, '/api/dsh-practical-tools/lark-super-agent/status');
    assert.equal(answer.status, 404, `调度状态路由返回 HTTP ${answer.status}`);
    return { status: answer.status };
  });

  await check('B6 官方功能路由读写与参数校验', async () => {
    const answer = await api('/api/dsh-practical-tools/official-features');
    assert.equal(answer.status, 200, `官方功能路由返回 HTTP ${answer.status}`);
    assert.equal(answer.body?.ok, true, '官方功能路由应回答 ok:true');
    assert.equal(typeof answer.body?.writable, 'boolean', '官方功能路由缺少 writable');
    assert(Array.isArray(answer.body?.features), '官方功能路由缺少 features 列表');
    assert.equal(answer.body.features.length, 6, '官方功能明细数量不为 6');

    const badPost = await apiExpectError(400, '/api/dsh-practical-tools/official-features', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'invalid-id', enabled: true }),
    });
    assert.equal(badPost.status, 400, `非法功能切换应返回 400，实际 ${badPost.status}`);
    assert.equal(badPost.body?.error, 'invalid-request', '非法功能切换应返回 invalid-request');
    return {
      writable: answer.body.writable,
      features: answer.body.features.length,
      invalidStatus: badPost.status,
    };
  });

  await check('B7 压缩参数配置路由读写与参数校验', async () => {
    const answer = await api('/api/dsh-practical-tools/compaction-config');
    assert.equal(answer.status, 200, `压缩参数配置路由返回 HTTP ${answer.status}`);
    assert.equal(answer.body?.ok, true, '压缩参数配置路由应回答 ok:true');
    assert.equal(answer.body?.available, true, '压缩参数配置路由应报告 available:true');
    assert.equal(typeof answer.body?.config?.thresholdRatio, 'number', '缺少 thresholdRatio');
    assert.equal(typeof answer.body?.config?.retainRatio, 'number', '缺少 retainRatio');

    const badPost = await apiExpectError(400, '/api/dsh-practical-tools/compaction-config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ thresholdRatio: 0.2, retainRatio: 0.8 }),
    });
    assert.equal(badPost.status, 400, `非法压缩参数应返回 400，实际 ${badPost.status}`);

    const orig = answer.body.config;
    if (answer.body.writable === true) {
      const updated = await api('/api/dsh-practical-tools/compaction-config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ thresholdRatio: 0.5, retainRatio: 0.1 }),
      });
      assert.equal(updated.status, 200, `保存压缩参数返回 HTTP ${updated.status}`);
      assert.equal(updated.body?.ok, true, '保存压缩参数应回答 ok:true');
      const restored = await api('/api/dsh-practical-tools/compaction-config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          thresholdRatio: orig.thresholdRatio,
          retainRatio: orig.retainRatio,
        }),
      });
      assert.equal(restored.status, 200, `恢复压缩参数返回 HTTP ${restored.status}`);
    }
    return {
      available: answer.body.available,
      writable: answer.body.writable,
      thresholdRatio: orig.thresholdRatio,
      retainRatio: orig.retainRatio,
      invalidStatus: badPost.status,
    };
  });

  await check('B8 已移除的 Worktree 配置路由返回 404 且官方配置页仅含两区块', async () => {
    const answer = await apiExpectError(404, '/api/dsh-practical-tools/worktree-config');
    assert.equal(answer.status, 404, `worktree-config 路由应返回 404，实际 ${answer.status}`);
    // B8 执行前当前停留在Agent优化子页，点面包屑返回插件包明细页再进入官方插件配置。
    const back = page.getByRole('button', { name: 'DSH 实用工具组合包' }).first();
    if (await back.isVisible().catch(() => false)) {
      await back.click();
    } else {
      await page.getByRole('button', { name: '插件', exact: true }).click();
      const bundle = page.getByRole('button', { name: '查看 DSH 实用工具组合包' });
      await bundle.waitFor({ state: 'visible', timeout: 20000 });
      await bundle.click();
    }
    const officialBtn = page.getByRole('button', { name: '配置 官方插件配置' });
    await officialBtn.waitFor({ state: 'visible', timeout: 20000 });
    await officialBtn.click();
    const officialPage = page.locator('[data-official-plugin-config-page="true"]');
    await officialPage.waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(
      await page.locator('[data-compaction-config-panel="true"]').count(),
      1,
      '官方插件配置页缺少上下文压缩配置区块',
    );
    assert.equal(
      await page.locator('[data-official-features-panel="true"]').count(),
      1,
      '官方插件配置页缺少关闭的插件配置区块',
    );
    assert.equal(
      await page.locator('[data-worktree-config-panel]').count(),
      0,
      '官方插件配置页仍存在 Worktree 配置区块',
    );
    await page.screenshot({ path: join(shots, 'b8-official-config.png'), fullPage: true });
    return { worktreeStatus: answer.status, sections: 2 };
  });

  await check('B9 侧栏文件能力增强读写与 /ops/* 路由闭环', async () => {
    assert(workspaceDir, 'RDT_WORKSPACE 未设置，无法验证隔离工作区文件操作路由');
    const stamp = Date.now();
    const createdRel = `rdt-ops-probe-${stamp}.txt`;
    const renamedName = `rdt-ops-renamed-${stamp}.txt`;
    let cleanupPath;
    try {
      const createRes = await api('/api/dsh-practical-tools/sidebar-file-tools/ops/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ parentPath: workspaceDir, relativePath: createdRel, kind: 'file' }),
      });
      assert.equal(createRes.status, 200, `ops/create 返回 HTTP ${createRes.status}`);
      assert.equal(createRes.body?.ok, true, 'ops/create 应返回 ok:true');
      const createdPath = createRes.body.createdPath;
      cleanupPath = createdPath;

      const read1 = await api(
        `/api/dsh-practical-tools/sidebar-file-tools/file?path=${encodeURIComponent(createdPath)}`,
      );
      assert.equal(read1.status, 200, `file GET 返回 HTTP ${read1.status}`);
      assert.equal(read1.body?.ok, true, 'file GET 应返回 ok:true');

      const writeRes = await api('/api/dsh-practical-tools/sidebar-file-tools/file', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          path: createdPath,
          content: 'hello isolated dsh\nsecond line\n',
          expectedVersion: read1.body.version,
        }),
      });
      assert.equal(writeRes.status, 200, `file POST 返回 HTTP ${writeRes.status}`);
      assert.equal(writeRes.body?.ok, true, 'file POST 应返回 ok:true');

      const staleRes = await apiExpectError(
        409,
        '/api/dsh-practical-tools/sidebar-file-tools/file',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            path: createdPath,
            content: 'stale write',
            expectedVersion: 'stale-version-token',
          }),
        },
      );
      assert.equal(staleRes.status, 409, `过期版本写入应返回 409，实际 ${staleRes.status}`);

      const read2 = await api(
        `/api/dsh-practical-tools/sidebar-file-tools/file?path=${encodeURIComponent(createdPath)}`,
      );
      assert.equal(read2.body?.text, 'hello isolated dsh\nsecond line\n', '写入内容未落盘');

      const renameRes = await api('/api/dsh-practical-tools/sidebar-file-tools/ops/rename', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: createdPath, newName: renamedName }),
      });
      assert.equal(renameRes.status, 200, `ops/rename 返回 HTTP ${renameRes.status}`);
      const renamedPath = renameRes.body?.newPath;
      assert(renamedPath?.endsWith(renamedName), `重命名路径异常：${renamedPath}`);
      cleanupPath = renamedPath;

      const listRes = await api(
        `/api/dsh-practical-tools/sidebar-file-tools/ops/list?path=${encodeURIComponent(workspaceDir)}`,
      );
      assert.equal(listRes.status, 200, `ops/list 返回 HTTP ${listRes.status}`);
      assert(
        (listRes.body?.entries ?? []).some((item) => item.name === renamedName),
        'ops/list 未包含重命名后的文件',
      );

      const resolveRes = await api('/api/dsh-practical-tools/sidebar-file-tools/ops/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ input: renamedPath, baseDir: workspaceDir }),
      });
      assert.equal(resolveRes.status, 200, `ops/resolve 返回 HTTP ${resolveRes.status}`);
      assert.equal(resolveRes.body?.ok, true, 'ops/resolve 应返回 ok:true');
      assert.equal(resolveRes.body?.kind, 'file', 'ops/resolve 应识别目标为文件');

      const deleteRes = await api('/api/dsh-practical-tools/sidebar-file-tools/ops/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: renamedPath }),
      });
      assert.equal(deleteRes.status, 200, `ops/delete 返回 HTTP ${deleteRes.status}`);
      assert.equal(deleteRes.body?.ok, true, 'ops/delete 应返回 ok:true');
      cleanupPath = undefined;
      return { createdPath, renamedPath, conflictStatus: staleRes.status };
    } finally {
      if (cleanupPath) {
        await api('/api/dsh-practical-tools/sidebar-file-tools/ops/delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: cleanupPath }),
        }).catch(() => {});
      }
    }
  });

  await check('C9 重启按钮确认对话框打开与取消交互', async () => {
    await restartButton.click();
    const dialog = page.locator('[role="dialog"], [role="alertdialog"]').last();
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    const cancelBtn = dialog.getByRole('button', { name: /取消|Cancel/i }).first();
    await cancelBtn.waitFor({ state: 'visible', timeout: 5000 });
    await cancelBtn.click();
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
    return { opened: true, canceled: true };
  });

  await check('C10 清理会话按钮弹层打开、二次确认态与 Escape 关闭交互', async () => {
    await sweepButton.click();
    const menu = page.getByRole('menu', { name: /清理会话|Sweep/i }).first();
    await menu.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await sweepButton.getAttribute('aria-expanded'),
      'true',
      '打开清理弹层后按钮 aria-expanded 应为 true',
    );
    const actionBtn = menu.getByRole('menuitem').first();
    await actionBtn.waitFor({ state: 'visible', timeout: 5000 });
    let armedText = null;
    if (await actionBtn.isEnabled()) {
      await actionBtn.click();
      await page.waitForTimeout(150);
      armedText = (await actionBtn.innerText()).trim();
      assert.match(armedText, /再点一次确认|Click again/i, `二次确认文案不符：${armedText}`);
    }
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(
      await sweepButton.getAttribute('aria-expanded'),
      'false',
      '按 Escape 关闭弹层后按钮 aria-expanded 应恢复 false',
    );
    return { opened: true, armedText, closedByEscape: true };
  });

  await check('C4 全流程控制台无 error', async () => {
    assert.deepEqual(
      consoleErrors,
      [],
      `控制台有 ${consoleErrors.length} 条 error：${consoleErrors[0] ?? ''}`,
    );
    return { errors: 0 };
  });
} catch (e) {
  console.error(e);
  results.push({ label: 'FATAL', status: 'FAIL', error: e?.stack ?? String(e) });
} finally {
  writeFileSync(join(root, 'browser-results.json'), JSON.stringify(results, null, 2));
  writeReport();
  await context.close();
  await browser.close();
}

const fail = results.filter((r) => r.status === 'FAIL').length;
console.log('RDT_BROWSER_DONE', JSON.stringify({ pass: results.length - fail, fail }));
process.exit(fail ? 1 : 0);
