# Data Model: 编辑态快捷键切换注释

## 注释语法 `CommentTokens`

```ts
interface CommentTokens {
  readonly line?: string;
  readonly block?: { readonly open: string; readonly close: string };
}
```

- `line`: 行注释标记，如 `//`、`#`、`--`。
- `block`: 块注释起止标记，如 `{ open: '/*', close: '*/' }`、`{ open: '<!--', close: '-->' }`。
- 两者均缺失表示该文件类型不支持切换注释。

## 解析规则

按以下顺序解析，命中即返回：

1. 规范化路径为 `/` 分隔并转小写，取文件名。
2. 校验隐藏配置与无通用后缀文件名覆盖表。
3. 校验后缀表。
4. 未命中返回 `undefined`。

### 文件名覆盖

| 文件名模式 | 注释语法 |
| --- | --- |
| `.env`、`.env.*`、`*.env` | 行注释 `#` |
| `Dockerfile`、`Dockerfile.*` | 行注释 `#` |
| `Makefile` | 行注释 `#` |
| `CMakeLists.txt` | 行注释 `#` |
| `.gitignore`、`.gitattributes`、`.dockerignore`、`.editorconfig`、`.npmrc`、`.nvmrc` | 行注释 `#` |
| `.eslintrc`、`.prettierrc`、`.babelrc` | 行注释 `//`，块注释 `/* */` |

### 后缀映射

| 后缀 | 行注释 | 块注释 |
| --- | --- | --- |
| `ts` `tsx` `mts` `cts` `js` `jsx` `mjs` `cjs` `java` `kt` `kts` `scala` `c` `h` `cpp` `cc` `cxx` `hpp` `cs` `go` `rs` `swift` `m` `mm` `dart` `php` `proto` `sol` `wgsl` `glsl` `hlsl` `gradle` `groovy` `vue` | `//` | `/* */` |
| `json` `jsonc` `jsonl` `prisma` `zig` | `//` | 无 |
| `yaml` `yml` `py` `pyw` `pyi` `sh` `bash` `zsh` `fish` `toml` `ini` `conf` `cfg` `env` `properties` `rb` `r` `ex` `exs` `graphql` `gql` `tf` `tfvars` `hcl` `cmake` `dockerfile` `gitignore` `gitattributes` `dockerignore` `editorconfig` `npmrc` `nvmrc` | `#` | 无 |
| `eslintrc` `prettierrc` `babelrc` | `//` | `/* */` |
| `ps1` `psm1` | `#` | `<# #>` |
| `jl` | `#` | `#= =#` |
| `nix` | `#` | `/* */` |
| `sql` | `--` | `/* */` |
| `lua` | `--` | `--[[ ]]` |
| `hs` | `--` | `{- -}` |
| `bat` `cmd` | `::` | 无 |
| `clj` | `;` | 无 |
| `tex` `bib` `erl` | `%` | 无 |
| `vim` | `"` | 无 |
| `rst` | `..` | 无 |
| `css` `scss` `sass` `less` | 无 | `/* */` |
| `html` `htm` `xhtml` `xml` `svg` `xsd` `xsl` `plist` `md` `markdown` `mdx` `svelte` `astro` | 无 | `<!-- -->` |
| `ml` | 无 | `(* *)` |
| `txt` `text` `log` `lock` `diff` `patch` `csv` `tsv` | 无 | 无 |

语言扩展已在 `languageDataAt('commentTokens')` 提供数据时优先使用语言扩展数据；例如 JSX 元素区域使用 `{/* */}`，Vue 模板与脚本区域使用各自语法。路径回退表仅在当前位置没有语言注释数据时生效。

## 编辑选区与行目标

```ts
interface LineTarget {
  readonly lineFrom: number;
  readonly indent: number;
  readonly text: string;
  readonly empty: boolean;
  readonly commented: boolean;
}
```

- 空选区对应光标所在行。
- 非空选区从起始行覆盖到结束行；终点位于某行行首时，该行不计入范围，改为计入前一行。
- 多选区分别计算；与其他选区共享行的范围合并后按一个范围决定切换方向。
- 空行 `indent === text.length`，不参与添加与移除注释，也不决定切换方向。
- `commented` 为行首缩进之后紧邻行注释标记。
- 行注释插入位置为 `lineFrom + indent`，插入内容为 `token + ' '`。
- 取消注释移除 `lineFrom + indent` 到标记末尾，并额外移除紧随的一个空格。

## 块注释目标

- 空选区目标为当前行首个非空白字符到行尾；空行目标为零长度位置。
- 非空选区目标为实际选中文本的起止位置。
- 标记检测沿用 CodeMirror 规则：在目标两侧及内部检查 `open`、`close` 与相邻空白边距，命中则移除标记与边距。
- 未命中时在目标起始插入 `open + ' '`，在目标结束插入 `' ' + close`。
- 每个选区独立判断，已有完整包裹的选区移除标记，未包裹的选区添加标记。

## 切换计划与不变式

```ts
interface CommentTogglePlan {
  readonly changes: readonly ChangeSpec[];
  readonly selection: EditorSelection;
}
```

- 切换方向按选区独立判断：全部非空行已注释时取消注释，否则为全部非空行添加注释；全空选区不产生变更。
- 一次按键只派发一个事务，选区和改动一起映射，支持一次撤销恢复。
- 只读状态、无注释语法或未命中任何变更时返回 `null`，不派发事务。
- 事务不带外部同步标记，现有更新监听器会触发未保存状态更新。
