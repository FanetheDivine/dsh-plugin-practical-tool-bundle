/**
 * 右侧文本正文字号客户端服务与样式控制器：
 * 从宿主配置路由读取与保存 `fontSize`，仅向右侧文档预览与编辑器正文注入字号样式，
 * 缺省 `null` 或行停用时彻底移除样式标签，确保不影响文件树字号。
 */
import { SIDEBAR_FILE_TOOLS_CONFIG_PATH } from '../../rows.ts';

/** 注入右侧文本正文字号样式的 `<style>` 元素 id。 */
export const FONT_SIZE_STYLE_ID = 'dsh-sft-font-size';

/** 最小允许字号，单位像素。 */
export const MIN_FONT_SIZE = 10;

/** 最大允许字号，单位像素。 */
export const MAX_FONT_SIZE = 28;

/** 相对页面基路径的字号配置接口地址。 */
const CONFIG_API = SIDEBAR_FILE_TOOLS_CONFIG_PATH.replace(/^\//, '');

/** 字号配置接口返回结构。 */
export interface SidebarFileToolsConfigPayload {
  readonly ok?: boolean;
  readonly available?: boolean;
  readonly writable?: boolean;
  readonly config?: {
    readonly fontSize: number | null;
  };
  readonly error?: string;
  readonly message?: string;
}

/** 字号配置读写客户端接口，便于单测注入桩实现。 */
export interface SidebarFileToolsConfigApi {
  read(): Promise<SidebarFileToolsConfigPayload>;
  save(fontSize: number | null): Promise<SidebarFileToolsConfigPayload>;
  reset(): Promise<SidebarFileToolsConfigPayload>;
}

/** 校验字号是否为 `null` 或 `[10, 28]` 区间整数。 */
export function isValidFontSize(value: unknown): value is number | null {
  if (value === null) return true;
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_FONT_SIZE &&
    value <= MAX_FONT_SIZE
  );
}

/** 解析配置页输入框草稿文本：空字符串代表宿主默认 `null`，非法输入返回 `undefined`。 */
export function parseFontSizeDraft(draft: string): number | null | undefined {
  const trimmed = draft.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  if (!isValidFontSize(parsed)) return undefined;
  return parsed;
}

/** 生成严格限定于右侧文档正文区域的字号覆盖 CSS。 */
export function buildFontSizeCss(fontSize: number): string {
  const px = `${fontSize}px`;
  return [
    `:root { --dsh-sft-font-size: ${px}; }`,
    '[data-textpreview-body],',
    '[data-textpreview-body] [data-textpreview-plain],',
    '[data-textpreview-body] [data-code-preview],',
    '[data-textpreview-body] .cm-editor,',
    '[data-textpreview-body] pre,',
    '[data-textpreview-body] code {',
    `  font-size: ${px} !important;`,
    '}',
  ].join('\n');
}

/** 根据目标字号更新或移除页面中的 `<style id="dsh-sft-font-size">` 标签。 */
export function applyFontSizeStyle(fontSize: number | null): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(FONT_SIZE_STYLE_ID);
  if (fontSize === null || !isValidFontSize(fontSize)) {
    existing?.remove();
    return;
  }
  const style = existing ?? document.createElement('style');
  style.id = FONT_SIZE_STYLE_ID;
  style.textContent = buildFontSizeCss(fontSize);
  if (existing === null) document.head?.appendChild(style);
}

/** 默认的浏览器 HTTP 字号配置客户端。 */
export const defaultSidebarFileToolsConfigApi: SidebarFileToolsConfigApi = {
  async read() {
    const res = await fetch(CONFIG_API, { cache: 'no-store' });
    return (await res.json()) as SidebarFileToolsConfigPayload;
  },
  async save(fontSize) {
    const res = await fetch(CONFIG_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fontSize }),
    });
    return (await res.json()) as SidebarFileToolsConfigPayload;
  },
  async reset() {
    const res = await fetch(CONFIG_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reset: true }),
    });
    return (await res.json()) as SidebarFileToolsConfigPayload;
  },
};

/**
 * 安装字号样式控制器：启动时加载持久化字号并监听窗口聚焦同步，卸载时彻底移除样式标签。
 * @param api - 可选的配置读写实现。
 */
export function installFontSizeController(
  api: SidebarFileToolsConfigApi = defaultSidebarFileToolsConfigApi,
): () => void {
  let active = true;

  const sync = (): void => {
    void api
      .read()
      .then((payload) => {
        if (!active || payload.ok === false) return;
        const size = payload.config?.fontSize;
        applyFontSizeStyle(isValidFontSize(size) ? size : null);
      })
      .catch(() => {
        // 读取失败时保留当前排版
      });
  };

  sync();

  const onVisible = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    sync();
  };

  if (typeof window !== 'undefined') window.addEventListener('focus', sync);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

  return () => {
    active = false;
    if (typeof window !== 'undefined') window.removeEventListener('focus', sync);
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', onVisible);
    applyFontSizeStyle(null);
  };
}
