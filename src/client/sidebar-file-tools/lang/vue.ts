/** CodeMirror Vue SFC 按需语言分包入口（`client.lang-vue.js`，复用 HTML/JS/CSS 分包）。 */
import { cssLanguage } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { vue } from '@codemirror/lang-vue';
import type { Extension } from '@codemirror/state';

/** 构造支持 `<template>`、`<script lang="ts|tsx|jsx">` 与 `<style lang="scss|sass|less|postcss">` 的 Vue 扩展。 */
export function createLanguageExtension(): Extension {
  return vue({
    base: html({
      nestedLanguages: [
        {
          tag: 'script',
          attrs: (attrs) => attrs.lang === 'ts' || attrs.lang === 'mts',
          parser: typescriptLanguage.parser,
        },
        {
          tag: 'script',
          attrs: (attrs) => attrs.lang === 'tsx',
          parser: tsxLanguage.parser,
        },
        {
          tag: 'script',
          attrs: (attrs) => attrs.lang === 'jsx',
          parser: jsxLanguage.parser,
        },
        {
          tag: 'style',
          attrs: (attrs) =>
            attrs.lang === 'scss' ||
            attrs.lang === 'sass' ||
            attrs.lang === 'less' ||
            attrs.lang === 'postcss',
          parser: cssLanguage.parser,
        },
      ],
    }),
  });
}
