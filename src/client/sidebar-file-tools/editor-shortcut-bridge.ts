/**
 * 编辑态注释快捷键桥接：维护插件 CodeMirror 正文内容元素到注释切换回调的映射，
 * 供主分包的宿主快捷键集成在桌面端转交按键，避免把 CodeMirror 拉入主分包。
 */

/** 编辑器正文内容元素到注释切换回调的注册表。 */
const toggles = new WeakMap<Element, () => boolean>();

/**
 * 注册编辑器正文的注释切换回调。
 * @param content - CodeMirror 的 `.cm-content` 内容元素。
 * @param toggle - 执行注释切换并返回是否修改文档。
 * @returns 注销函数。
 */
export function registerEditorCommentToggle(
  content: Element | null | undefined,
  toggle: () => boolean,
): () => void {
  if (content === null || content === undefined) return () => undefined;
  toggles.set(content, toggle);
  return () => {
    if (toggles.get(content) === toggle) toggles.delete(content);
  };
}

/** 从事件目标向上解析已注册的插件编辑器正文内容元素。 */
function findEditorContent(target: EventTarget | null): Element | undefined {
  if (target === null || typeof (target as Element).closest !== 'function') {
    return undefined;
  }
  if (typeof Element !== 'undefined' && !(target instanceof Element)) {
    return undefined;
  }
  const content = (target as Element).closest('.cm-content');
  if (content === null || !toggles.has(content)) return undefined;
  return content;
}

/** 判断目标是否位于已注册的插件编辑器正文内容区。 */
export function isPluginEditorContentTarget(target: EventTarget | null): boolean {
  return findEditorContent(target) !== undefined;
}

/**
 * 在目标位于插件编辑器正文时执行注释切换；回调返回 false（只读或无注释语法）同样视为已消费。
 * @param target - 宿主快捷键解析出的焦点目标。
 * @returns 是否命中插件编辑器正文内容区。
 */
export function triggerEditorCommentToggle(target: EventTarget | null): boolean {
  const content = findEditorContent(target);
  if (content === undefined) return false;
  const toggle = toggles.get(content);
  if (toggle !== undefined) toggle();
  return true;
}
