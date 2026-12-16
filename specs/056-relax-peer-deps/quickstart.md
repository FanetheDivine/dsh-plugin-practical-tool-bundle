# Quickstart: 放宽宿主 peerDependencies 范围并记录版本漂移风险

## 前置条件

- Node.js >= 24.9 与 pnpm 11。
- 可访问 npm 以解析 `@deepseek-ai/dsh@0.3.0-rc.3`。
- Windows 上使用 Git Bash 运行 `.sh` 脚本。

## 单元与构建验证

```sh
pnpm format && pnpm check && pnpm build
```

预期：

- `tests/dependency-versions.test.ts` 全部通过。
- 类型检查、lint、code 测试与 dist 测试全部退出码为 0。

## 清单与兼容性单元验证

```sh
node -e "const p=require('./package.json'); console.log(p.peerDependencies); console.log(p.engines)"
pnpm test:code -- tests/dependency-versions.test.ts
```

预期：

- 5 个 `@deepseek-ai/dsh-*` 的 peer 范围均为 `>=0.3.0-rc.2`。
- `peerDependencies['@deepseek-ai/cordis']` 为 `~4.2.0`，`engines` 不包含 `dsh`。
- 依赖版本测试覆盖开发依赖精确版本、peer 下界与 `minimumReleaseAgeExclude`。

## 真实宿主验证

在仓库根目录使用 Git Bash：

```sh
RDT_DSH_VERSION=0.3.0-rc.3 bash .dsh/skills/real-device-test/scripts/setup-env.sh "$PWD" rdt-rc3
```

按脚本输出导出环境变量后运行后端装载用例：

```sh
export RDT_PROFILE=rdt-rc3 RDT_PROFILE_DIR=<profile 目录> RDT_REPO=<仓库路径>
cd <profile 目录>
node run-test.mjs
```

预期：

- `dsh plugin add` 阶段不再出现 `incompatible-version` 或要求重新安装兼容版本的错误。
- 用例 A1 根行与全部功能行装载成功，A2 已安装 dist 与仓库一致。

可选运行浏览器路由回归：

```sh
eval $(bash .dsh/skills/real-device-test/scripts/gui-up.sh rdt-rc3)
node .dsh/skills/real-device-test/scripts/browser-test.mjs
```

预期：`browser-results.json` 中 A3、B1 至 B7、C1 至 C4 全部通过。

## 文档与宪章验证

- `docs/known-risks.md` 的「宿主版本」节包含 peer 范围、API 不匹配表现与升级后实机验证要求。
- `docs/development.md` 的测试地图更新 `tests/dependency-versions.test.ts` 说明。
- `.specify/memory/constitution.md` 版本为 `2.4.0`，原则 I 区分开发依赖与 peerDependencies。
- `CHANGELOG.md` 包含本次变更条目。
