/**
 * 「右侧文件栏增强」共享轻量门面：
 * 集中导出跨分包共享的单例状态存储、引用跳转存储、统一保存入口、文件操作 API 与轻工具函数，
 * 确保 `sidebar-file-tools` 主分包、编辑器分包、配置面板与目录浏览器分包引用同一份实例。
 */
export * from '../../rows.ts';
export * from '../locales.ts';
export * from './draft-store.ts';
export * from './editor-shortcut-bridge.ts';
export * from './file-clipboard.ts';
export * from './file-ops-api.ts';
export * from './font-size.ts';
export * from './language-meta.ts';
export * from './sft-styles.ts';
export * from './tab-sync.ts';
export * from './tab-title-and-close.tsx';
export * from './text-quote-format.ts';
export * from './text-quote-jump.ts';
