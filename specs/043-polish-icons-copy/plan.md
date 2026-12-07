# Implementation Plan: 优化插件图标与用户可见文本

**Branch**: `refactor/043-polish-icons-copy` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/043-polish-icons-copy/spec.md`

**Status**: Waived

## Open Decisions

（无未决项，全部设计与实现决策已随用户授权自主推进。）

## Clarifications

### Session 2026-12-07

- [D-001] Q: 图标设计规范？ -> A: 统一 `36×36` viewBox（与 DSH 官方内置插件 `36×36` 卡片与 `30×30` 行槽位一致），主色沿用 DSH 蓝渐变 `#75B8FF → #3D63EA`、辅助青绿渐变 `#5EEAD4 → #0EA5A8` 与暖色点缀，采用面线结合的清晰几何图形，确保在浅色和深色主题下清晰锐利。
- [D-002] Q: 每行图标隐喻？ -> A:
  - 根包 `icon.svg`：四格工具盒模块（柔和圆角卡片叠加加号/工具组合，体现组合包）
  - `sweeper`：清晰斜向扫帚与星光清扫点
  - `reasoning-reset`：思考气泡与双弧重试箭头
  - `claude-skills`：文档页配青绿星标徽章
  - `restart`：粗壮清晰的双向循环刷新箭头
  - `mobile`：圆角手机机身配醒目触控大按钮
  - `official-features`：上下两个高对比度开关滑块（一开一关）
  - `slim-tool-schema`：精简清单条配裁剪剪刀/减号徽标
  - `job-background-wait`：表盘时钟配暂停双竖条徽标
  - `bash-instead-of-pwsh`：终端圆角面板配 `>_` 提示符与切换角标
  - `lite-preset`：极简闪电/羽翼卡片，体现轻量简洁模式
- [D-003] Q: 侧栏按钮 `BroomIcon`？ -> A: 保留 `16×16` `currentColor` 线框风格，重绘为经典斜向长柄扫帚（笔直手柄、束腰、梯形刷头与清晰刷毛齿线），小尺寸下辨识度高。

## Review Record

- 2026-12-07 | Decision: Waived | Scope: current full document | Open items: none | Risks: 视觉与文案微调可通过 PR review 调整

## Summary

重绘根包与全部 10 个功能行的 SVG 图标（含补齐 `lite-preset` 行图标与元数据）并优化侧栏扫帚图标；系统精简 README、包描述、预设描述、全部中英文 locale 与前端字典，去除所有破折号和括号式解释，并补充自动化校验与真实 DSH 浏览器实测。

## Technical Context

**Language/Version**: TypeScript 6 / Node.js >= 24.9 / React 18 / SVG

**Primary Dependencies**: 无新增依赖；复用现有 `@deepseek-ai/dsh-*` 宿主契约与 vitest / biome / playwright

**Storage**: N/A（静态资源与 JSON 文案）

**Testing**: Vitest（`code` 与 `dist` 双项目）与 Playwright 真实宿主浏览器实测

**Target Platform**: DSH Web 与 Desktop（浅色与深色主题）

**Project Type**: DSH 插件包

**Performance Goals**: 每个 SVG 文件 < 2 KiB（远低于宿主 256 KiB 上限）

**Constraints**: 全部用户可见文本零破折号、零括号；中英文字典键集一致；英文使用 sentence case；不破坏现有路由与行为

**Scale/Scope**: 11 个独立 SVG 文件、1 个侧栏 React 图标、22 个 locale 文件、`README.md`、`package.json`、`cordis.patch.yml`、`src/client/locales.ts`、`docs/i18n.md`、`tests/`、`CHANGELOG.md`

## Constitution Check

- **I. 宿主依赖版本**: 通过。不变更任何 `@deepseek-ai/*` 依赖版本。
- **II. 测试同步**: 通过。同步更新 `tests/metadata.test.ts`、`tests/package-pack.test.ts`、`tests/client-official-features.test.ts`，并新增用户可见文本禁破折号/括号的校验断言，且在真实宿主浏览器执行端到端实测。
- **III. 文档结构**: 通过。`README.md` 仅保留面向用户的简洁功能简介与 npm 徽章；图标与元数据规范同步更新 `docs/i18n.md`；提交前补充 `CHANGELOG.md`。
- **IV. 质量门禁**: 通过。全部变更完成后运行 `pnpm format && pnpm run full-check`。
- **V. 公开引用**: 通过。所有跟踪文件只包含公网 URL 与仓库内路径。

## Project Structure

### Documentation (this feature)

```text
specs/043-polish-icons-copy/
├── spec.md
├── plan.md
├── tasks.md
├── checklists/
│   └── requirements.md
└── real-device-report.md
```

### Source Code (repository root)

```text
icon.svg
README.md
package.json
cordis.patch.yml
CHANGELOG.md
docs/i18n.md
locale/{zh,en}.json
rows/
├── bash-instead-of-pwsh/{icon.svg,locale/{zh,en}.json}
├── claude-skills/{icon.svg,locale/{zh,en}.json}
├── job-background-wait/{icon.svg,locale/{zh,en}.json}
├── lite-preset/{icon.svg,locale/{zh,en}.json}
├── mobile/{icon.svg,locale/{zh,en}.json}
├── official-features/{icon.svg,locale/{zh,en}.json}
├── reasoning-reset/{icon.svg,locale/{zh,en}.json}
├── restart/{icon.svg,locale/{zh,en}.json}
├── slim-tool-schema/{icon.svg,locale/{zh,en}.json}
└── sweeper/{icon.svg,locale/{zh,en}.json}
src/client/
├── locales.ts
└── sweeper.tsx
tests/
├── metadata.test.ts
├── package-pack.test.ts
└── client-official-features.test.ts
```

**Structure Decision**: 延续现有 `rows/<subpath>/{icon.svg,locale/*.json}` 与 `src/client/` 布局，仅为 `lite-preset` 补齐缺失的行资源目录与 `package.json` 导出。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 跳过 Spec Kit 交互式澄清与审查等待（标注 `Waived`） | 用户要求：自行完成实现，改完在浏览器上实测，并自行提交 PR | 阻塞等待用户逐轮确认违背用户显式授权 |
