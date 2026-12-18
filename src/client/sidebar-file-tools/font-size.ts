/**
 * 右侧文本正文字号样式控制器：
 * 将右侧文档预览与编辑器正文统一绑定至 DSH 宿主「正文字号」（`--dsh-content-font-size`），
 * 提供自适应行高并在行停用或卸载时移除样式标签，确保不影响文件树字号。
 */

/** 注入右侧文本正文字号样式的 `<style>` 元素 id。 */
export const FONT_SIZE_STYLE_ID = 'dsh-sft-font-size';

/** 右侧文档区使用的 DSH 正文字号 CSS 变量表达式。 */
export const HOST_FONT_SIZE_VALUE = 'var(--dsh-content-font-size, 14px)';

/** 生成严格限定于右侧文档正文区域的 DSH 正文字号绑定 CSS。 */
export function buildHostFontSizeCss(): string {
  return [
    '[data-textpreview-body],',
    '[data-textpreview-body] [data-textpreview-plain],',
    '[data-textpreview-body] [data-code-preview],',
    '[data-textpreview-body] .cm-editor,',
    '[data-textpreview-body] pre,',
    '[data-textpreview-body] code {',
    `  font-size: ${HOST_FONT_SIZE_VALUE} !important;`,
    '  line-height: 1.6 !important;',
    '}',
  ].join('\n');
}

/** 挂载或移除页面中的 `<style id="dsh-sft-font-size">` 标签。 */
export function applyHostFontSizeStyle(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(FONT_SIZE_STYLE_ID);
  if (!enabled) {
    existing?.remove();
    return;
  }
  const style = existing ?? document.createElement('style');
  style.id = FONT_SIZE_STYLE_ID;
  style.textContent = buildHostFontSizeCss();
  if (existing === null) document.head?.appendChild(style);
}

/**
 * 安装正文字号样式控制器：启动时绑定 DSH `--dsh-content-font-size`，卸载时彻底移除样式标签。
 */
export function installFontSizeController(): () => void {
  applyHostFontSizeStyle(true);
  return () => {
    applyHostFontSizeStyle(false);
  };
}
