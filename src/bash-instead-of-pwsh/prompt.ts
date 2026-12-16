/**
 * 替换行的系统提示词去重：在替换生效的会话里把宿主 `tool:bash` 的退出码说明段文本置空，
 * 保留 `tool:pwsh` 段原文；纯函数，便于单元测试。
 */

/** 宿主 bash 工具注册的提示段名。 */
export const BASH_PROMPT_SECTION = 'tool:bash';

/** 装配结果中的一段，只列去重读取与保留的字段。 */
export interface PromptSectionLike {
  readonly name: string;
  readonly text: string;
  readonly [key: string]: unknown;
}

/** 瀑布下游返回的提示词装配结果。 */
export interface PromptPresentationLike {
  readonly sections: readonly PromptSectionLike[];
  readonly [key: string]: unknown;
}

/**
 * 把 `tool:bash` 段文本置空，撤回重复的退出码说明；其余段落和字段保持原样。
 * @param assembly - 下游返回的装配结果。
 * @returns 命中 `tool:bash` 时返回新对象，否则原样返回。
 */
export function suppressBashExitGuidance(assembly: PromptPresentationLike): PromptPresentationLike {
  let changed = false;
  const sections = assembly.sections.map((section) => {
    if (section.name !== BASH_PROMPT_SECTION) return section;
    changed = true;
    return { ...section, text: '' };
  });
  return changed ? { ...assembly, sections } : assembly;
}
