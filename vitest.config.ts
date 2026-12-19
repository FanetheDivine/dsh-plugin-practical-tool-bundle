import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** 仓库根目录（配置文件所在目录）。 */
const ROOT = path.dirname(fileURLToPath(import.meta.url));

/** 读取 dist 的产物测试，由 build 末尾的 test:dist 执行。 */
const DIST_TESTS = ['tests/package-pack.test.ts'];

export default defineConfig({
  resolve: {
    // 导入 src/client/*.tsx 中的纯函数时隔离宿主平台包的 CSS Module 与未声明传递依赖。
    alias: [
      {
        find: /^@deepseek-ai\/dsh-client-ui-primitives(?:\/client)?$/,
        replacement: path.join(ROOT, 'tests', 'support', 'primitives.ts'),
      },
    ],
  },
  test: {
    environment: 'node',
    clearMocks: true,
    restoreMocks: true,
    // worktrees/ contains full checkouts; exclude them from test discovery.
    exclude: ['worktrees/**', 'node_modules/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'code',
          include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'],
          exclude: [...DIST_TESTS, 'worktrees/**', 'node_modules/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dist',
          include: DIST_TESTS,
        },
      },
    ],
  },
});
