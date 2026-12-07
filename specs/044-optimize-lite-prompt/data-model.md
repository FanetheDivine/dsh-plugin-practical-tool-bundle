# Data Model: 优化简洁模式系统提示词

## 1. 行为提示词段落定义（`src/codex-behavior/prompts.ts`）

| 导出常量 | Section Name | Order | 英文标题 | 词数 | 覆盖组别 |
| --- | --- | ---: | --- | ---: | --- |
| `SCOPE_AND_CHANGES` | `codex:scope-changes` | `100` | `## Scope and changes` | 154 | U1 范围与遵从、U2 最小改动与反镀金、U8 代码安全 |
| `ACTIONS_AND_RISK` | `codex:actions-risk` | `110` | `## Actions and risk` | 144 | U3 风险与授权、U8 外部数据不可信与注入告警 |
| `EXECUTION_AND_DECISIONS` | `codex:execution-decisions` | `120` | `## Execution and decisions` | 154 | U5 完成度与不停顿、U6 决策与提问纪律、两次失败止损 |
| `VERIFICATION_AND_HONESTY` | `codex:verification-honesty` | `130` | `## Verification and honesty` | 102 | U4 诚实与验证、本回合真实命令输出与退出码 |
| `COMMUNICATION` | `codex:communication` | `140` | `## Communication` | 94 | U7 纠错与表达、简洁更新与收尾三要点 |

总计：5 段，648 英文词，4,205 字符。

## 2. 注册表结构（`src/codex-behavior/index.ts`）

```ts
interface PromptSection {
  readonly name: string;
  readonly order: number;
  readonly text: string;
}
```

- `SECTIONS: readonly PromptSection[]` 按 `order` 升序包含上述 5 个段落。
- `apply(ctx)` 遍历 `SECTIONS`，逐段通过 `ctx.effect(() => host.systemPrompt.section(section), \`codex-behavior.${section.name}\`)` 注册。
- fiber 释放时依次执行 5 个释放回调，全部段落从系统提示词移除。

## 3. 校验约束

- `name` 全部以 `codex:` 开头且互不重复。
- `order` 严格递增（`100 < 110 < 120 < 130 < 140`），处于身份句之后、工具规则段之前。
- 任意段落文本：
  - 不包含 `{{` 动态插值；
  - 不包含模型名或品牌名（`mock-model`、`GPT-5`、`DeepSeek`、`Claude`、`Qoder`、`ZCode`）；
  - 总英文词数不超过 `700`。
