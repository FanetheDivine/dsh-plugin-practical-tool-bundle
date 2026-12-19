// 本机 Git Bash 探针测试：路径推导、WSL/rubash 排除、版本解析边界与依赖注入下的全优先级探测。
import { describe, expect, it, vi } from 'vitest';

import {
  bashCandidatesFromInstallRoot,
  GIT_BASH_ENV_KEY,
  installRootFromGitExe,
  isExcludedBashPath,
  type ProbeIo,
  probeGitBash,
  validateGitBashVersionOutput,
} from '../src/bash-instead-of-pwsh/probe.ts';

/** 真实 Git for Windows bash --version 样例输出。 */
const GIT_BASH_VERSION =
  'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)\nCopyright (C) 2022 Free Software Foundation, Inc.';

/** rubash 伪装 MSYS 的 --version 输出样例。 */
const RUBASH_VERSION =
  'GNU bash, version 5.3.20(1)-release (x86_64-pc-msys)\nnote: native Windows build without an MSYS runtime; MSYS identifiers are a compatibility persona only';

/** 默认探针 I/O：无任何候选命中。 */
function fakeIo(overrides: Partial<ProbeIo> = {}): ProbeIo {
  return {
    isFile: () => false,
    readRegistryInstallPaths: () => [],
    findGitOnPath: () => [],
    runVersion: () => ({ status: 0, stdout: GIT_BASH_VERSION, stderr: '' }),
    ...overrides,
  };
}

describe('路径推导与排除规则', () => {
  it('bashCandidatesFromInstallRoot 优先生成 bin\\bash.exe 再回退 usr\\bin\\bash.exe，并处理尾部斜杠与空值', () => {
    expect(bashCandidatesFromInstallRoot('C:\\Program Files\\Git\\')).toEqual([
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
    ]);
    expect(bashCandidatesFromInstallRoot('  D:/Tools/Git///  ')).toEqual([
      'D:\\Tools\\Git\\bin\\bash.exe',
      'D:\\Tools\\Git\\usr\\bin\\bash.exe',
    ]);
    expect(bashCandidatesFromInstallRoot('')).toEqual([]);
    expect(bashCandidatesFromInstallRoot('   ')).toEqual([]);
    expect(bashCandidatesFromInstallRoot('///\\\\')).toEqual([]);
  });

  it('installRootFromGitExe 识别标准目录布局、大小写与正斜杠，忽略未知路径与空串', () => {
    expect(installRootFromGitExe('C:\\Program Files\\Git\\cmd\\git.exe')).toBe(
      'C:\\Program Files\\Git',
    );
    expect(installRootFromGitExe('D:\\Tools\\Git\\mingw64\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Tools\\Git\\mingw32\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Tools\\Git\\usr\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Tools\\Git\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('  E:/Git/MINGW64/BIN/GIT.EXE  ')).toBe('E:\\Git');

    expect(installRootFromGitExe('D:\\Random\\git.exe')).toBeUndefined();
    expect(installRootFromGitExe('')).toBeUndefined();
    expect(installRootFromGitExe('   ')).toBeUndefined();
  });

  it('isExcludedBashPath 排除 WSL 与 dsh-bash-native shim（不区分大小写与斜杠方向）', () => {
    expect(isExcludedBashPath('C:\\Windows\\System32\\bash.exe')).toBe(true);
    expect(isExcludedBashPath('c:/windows/system32/bash.exe')).toBe(true);
    expect(isExcludedBashPath('C:\\Windows\\SysWOW64\\bash.exe')).toBe(true);
    expect(
      isExcludedBashPath('C:\\Users\\demo\\AppData\\Local\\Microsoft\\WindowsApps\\bash.exe'),
    ).toBe(true);
    expect(
      isExcludedBashPath('C:\\Users\\demo\\AppData\\Local\\dsh-bash-native\\shim\\abc\\bash.exe'),
    ).toBe(true);

    expect(isExcludedBashPath('C:\\Program Files\\Git\\bin\\bash.exe')).toBe(false);
    expect(isExcludedBashPath('D:\\Git\\usr\\bin\\bash.exe')).toBe(false);
  });

  it('validateGitBashVersionOutput 接受 MSYS/MinGW/Cygwin GNU bash，拒绝 rubash、非 MSYS、旧/异常格式与空输出', () => {
    expect(validateGitBashVersionOutput(GIT_BASH_VERSION, '')).toEqual({
      ok: true,
      version: 'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)',
    });
    expect(
      validateGitBashVersionOutput(
        '\r\n  GNU bash, version 4.4.23(1)-release (x86_64-pc-mingw64)\r\n',
        '',
      ),
    ).toEqual({
      ok: true,
      version: 'GNU bash, version 4.4.23(1)-release (x86_64-pc-mingw64)',
    });
    expect(
      validateGitBashVersionOutput('', 'GNU bash, version 5.1.16(1)-release (x86_64-pc-cygwin)'),
    ).toEqual({
      ok: true,
      version: 'GNU bash, version 5.1.16(1)-release (x86_64-pc-cygwin)',
    });

    // rubash 特征在 stdout 或 stderr 中均被拒绝
    const rubashStdout = validateGitBashVersionOutput(RUBASH_VERSION, '');
    expect(rubashStdout.ok).toBe(false);
    if (!rubashStdout.ok) expect(rubashStdout.reason).toContain('rubash');

    const rubashStderr = validateGitBashVersionOutput(GIT_BASH_VERSION, 'provided by rubash 0.1');
    expect(rubashStderr.ok).toBe(false);
    if (!rubashStderr.ok) expect(rubashStderr.reason).toContain('rubash');

    // 非 MSYS GNU bash（如 Linux/WSL 或 macOS 旧版 3.2）被拒绝
    for (const nonMsys of [
      'GNU bash, version 5.2.15(1)-release (x86_64-pc-linux-gnu)',
      'GNU bash, version 3.2.57(1)-release (x86_64-apple-darwin21)',
    ]) {
      const verdict = validateGitBashVersionOutput(nonMsys, '');
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.reason).toContain('not an MSYS/Git Bash build');
    }

    // 非 GNU bash 或损坏横幅被拒绝
    for (const invalid of ['BusyBox v1.36.1 (msys)', 'PowerShell 7.4.0', 'bash 5.2 (msys)']) {
      const verdict = validateGitBashVersionOutput(invalid, '');
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.reason).toContain('unexpected bash --version output');
    }

    // 空或仅空白输出被拒绝
    for (const empty of ['', '   \r\n\t  ']) {
      const verdict = validateGitBashVersionOutput(empty, '');
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.reason).toContain('no output');
    }
  });
});

describe('probeGitBash 优先级与错误处理（纯依赖注入）', () => {
  it('非 Windows 平台直接返回不可用且不调用任何 IO 探针', () => {
    const isFile = vi.fn(() => true);
    const readRegistryInstallPaths = vi.fn(() => ['C:\\Program Files\\Git']);
    const findGitOnPath = vi.fn(() => ['C:\\Program Files\\Git\\cmd\\git.exe']);
    const runVersion = vi.fn(() => ({ status: 0, stdout: GIT_BASH_VERSION, stderr: '' }));

    for (const platform of ['linux', 'darwin'] as const) {
      const result = probeGitBash(
        { isFile, readRegistryInstallPaths, findGitOnPath, runVersion },
        platform,
        { bashPath: 'C:\\Program Files\\Git\\bin\\bash.exe' },
      );
      expect(result.ready).toBe(false);
      expect(result.reason).toContain(platform);
    }

    expect(isFile).not.toHaveBeenCalled();
    expect(readRegistryInstallPaths).not.toHaveBeenCalled();
    expect(findGitOnPath).not.toHaveBeenCalled();
    expect(runVersion).not.toHaveBeenCalled();
  });

  it('显式配置 bashPath 优先于环境变量与自动发现，去空白生效，无效时不回退', () => {
    const custom = 'D:\\CustomGit\\bin\\bash.exe';
    const ok = probeGitBash(
      fakeIo({
        isFile: (p) => p === custom,
        readRegistryInstallPaths: () => ['C:\\Program Files\\Git'],
      }),
      'win32',
      { bashPath: `  ${custom}  `, env: { [GIT_BASH_ENV_KEY]: 'E:\\Other\\bin\\bash.exe' } },
    );
    expect(ok).toEqual({
      ready: true,
      bashPath: custom,
      source: 'config',
      version: 'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)',
    });

    // 显式路径缺失、被排除、启动异常或版本无效均直接失败，不回退到可用的注册表路径
    const fallbackIo = (overrides: Partial<ProbeIo> = {}) =>
      fakeIo({
        isFile: (p) => p === 'C:\\Program Files\\Git\\bin\\bash.exe',
        readRegistryInstallPaths: () => ['C:\\Program Files\\Git'],
        ...overrides,
      });

    const missing = probeGitBash(fallbackIo(), 'win32', { bashPath: 'D:\\Missing\\bash.exe' });
    expect(missing).toMatchObject({
      ready: false,
      source: 'config',
      bashPath: 'D:\\Missing\\bash.exe',
    });
    expect(missing.reason).toContain('does not exist');

    const excluded = probeGitBash(fallbackIo({ isFile: () => true }), 'win32', {
      bashPath: 'C:\\Windows\\System32\\bash.exe',
    });
    expect(excluded).toMatchObject({ ready: false, source: 'config' });
    expect(excluded.reason).toContain('excluded');

    const spawnErr = probeGitBash(
      fallbackIo({
        isFile: () => true,
        runVersion: () => ({ status: null, stdout: '', stderr: '', error: 'EACCES' }),
      }),
      'win32',
      { bashPath: custom },
    );
    expect(spawnErr).toMatchObject({ ready: false, source: 'config', bashPath: custom });
    expect(spawnErr.reason).toContain('EACCES');

    // 纯空白配置视为未设置，继续走环境变量
    const fromEnv = 'E:\\EnvGit\\bin\\bash.exe';
    const blankConfig = probeGitBash(fakeIo({ isFile: (p) => p === fromEnv }), 'win32', {
      bashPath: '   ',
      env: { [GIT_BASH_ENV_KEY]: fromEnv },
    });
    expect(blankConfig).toMatchObject({ ready: true, source: 'env', bashPath: fromEnv });
  });

  it('环境变量 DSH_GIT_BASH_PATH 大小写不敏感、优先于自动发现且无效时不回退', () => {
    const fromEnv = 'D:\\EnvGit\\bin\\bash.exe';
    const ok = probeGitBash(
      fakeIo({
        isFile: (p) => p === fromEnv || p === 'C:\\Program Files\\Git\\bin\\bash.exe',
        readRegistryInstallPaths: () => ['C:\\Program Files\\Git'],
      }),
      'win32',
      { env: { dsh_git_bash_path: `  ${fromEnv}  ` } },
    );
    expect(ok).toMatchObject({ ready: true, source: 'env', bashPath: fromEnv });

    const wsl = probeGitBash(fakeIo({ isFile: () => true }), 'win32', {
      env: { [GIT_BASH_ENV_KEY]: 'C:\\Windows\\System32\\bash.exe' },
    });
    expect(wsl).toMatchObject({ ready: false, source: 'env' });
    expect(wsl.reason).toContain('excluded');

    // 纯空白环境变量回退到自动发现
    const regBash = 'D:\\RegGit\\bin\\bash.exe';
    const blankEnv = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\RegGit'],
        isFile: (p) => p === regBash,
      }),
      'win32',
      { env: { [GIT_BASH_ENV_KEY]: '  ' } },
    );
    expect(blankEnv).toMatchObject({ ready: true, source: 'registry', bashPath: regBash });
  });

  it('自动发现按 注册表 -> PATH git.exe -> 常见目录（含 ProgramFiles/x86/LocalAppData/Scoop）顺序解析', () => {
    const regBash = 'D:\\RegGit\\bin\\bash.exe';
    const fromReg = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\RegGit'],
        findGitOnPath: () => ['E:\\PathGit\\cmd\\git.exe'],
        isFile: (p) => p === regBash || p === 'E:\\PathGit\\bin\\bash.exe',
      }),
      'win32',
      { env: { ProgramFiles: 'C:\\Program Files' } },
    );
    expect(fromReg).toMatchObject({ ready: true, source: 'registry', bashPath: regBash });

    const pathBash = 'E:\\PathGit\\bin\\bash.exe';
    const fromPath = probeGitBash(
      fakeIo({
        findGitOnPath: () => ['F:\\Unknown\\git.exe', 'E:\\PathGit\\mingw64\\bin\\git.exe'],
        isFile: (p) => p === pathBash,
      }),
      'win32',
      { env: {} },
    );
    expect(fromPath).toMatchObject({ ready: true, source: 'path-git', bashPath: pathBash });

    // 常见目录：LocalAppData 与 Scoop 路径均可命中
    const localAppBash = 'C:\\Users\\u\\AppData\\Local\\Programs\\Git\\bin\\bash.exe';
    const fromLocalApp = probeGitBash(fakeIo({ isFile: (p) => p === localAppBash }), 'win32', {
      env: { localappdata: 'C:\\Users\\u\\AppData\\Local' },
    });
    expect(fromLocalApp).toMatchObject({
      ready: true,
      source: 'common-path',
      bashPath: localAppBash,
    });

    const scoopBash = 'C:\\Users\\u\\scoop\\apps\\git\\current\\usr\\bin\\bash.exe';
    const fromScoop = probeGitBash(fakeIo({ isFile: (p) => p === scoopBash }), 'win32', {
      env: { USERPROFILE: 'C:\\Users\\u' },
    });
    expect(fromScoop).toMatchObject({ ready: true, source: 'common-path', bashPath: scoopBash });
  });

  it('跨来源重复路径去重且仅执行一次 --version，跳过校验失败候选并继续尝试后续候选', () => {
    const first = 'D:\\Git\\bin\\bash.exe';
    const second = 'D:\\Git\\usr\\bin\\bash.exe';
    const runVersion = vi.fn((p: string) =>
      p.toLowerCase() === first.toLowerCase()
        ? { status: 0, stdout: RUBASH_VERSION, stderr: '' }
        : { status: 0, stdout: GIT_BASH_VERSION, stderr: '' },
    );

    const result = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\Git', 'd:/git/'],
        findGitOnPath: () => ['D:\\Git\\cmd\\git.exe'],
        isFile: (p) =>
          p.toLowerCase() === first.toLowerCase() || p.toLowerCase() === second.toLowerCase(),
        runVersion,
      }),
      'win32',
      { env: {} },
    );

    expect(result).toMatchObject({ ready: true, source: 'registry', bashPath: second });
    // 去重后 first 只被测一次，second 被测一次即命中
    expect(runVersion).toHaveBeenCalledTimes(2);
  });

  it('全部候选缺失或均被拒绝（启动失败/非零退出/rubash）时返回清晰错误原因', () => {
    const missing = probeGitBash(fakeIo(), 'win32', { env: {} });
    expect(missing.ready).toBe(false);
    expect(missing.reason).toContain('Git for Windows');

    const badExit = 'D:\\Git\\bin\\bash.exe';
    const spawnFail = 'D:\\Git\\usr\\bin\\bash.exe';
    const rejected = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\Git'],
        isFile: (p) => p === badExit || p === spawnFail,
        runVersion: (p) =>
          p === badExit
            ? { status: 1, stdout: '', stderr: 'broken' }
            : { status: null, stdout: '', stderr: '', error: 'ENOENT' },
      }),
      'win32',
      { env: {} },
    );
    expect(rejected.ready).toBe(false);
    expect(rejected.reason).toContain('rejected');
    expect(rejected.reason).toContain('status 1');
    expect(rejected.reason).toContain('ENOENT');
  });
});
