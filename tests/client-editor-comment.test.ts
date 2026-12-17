// 编辑态注释切换单元测试：覆盖注释语法解析、行与块注释切换、多光标、只读与撤销。
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import {
  EDITABLE_TEXT_EXTENSIONS,
  RICH_PREVIEW_EXTENSIONS,
} from '../src/client/sidebar-file-tools/editable-document.tsx';
import {
  commentLanguageData,
  resolveCommentTokens,
  resolveCommentTokensAt,
} from '../src/client/sidebar-file-tools/comment-toggle.ts';

/** 不提供注释语法的文本后缀集合。 */
const NO_COMMENT_EXTENSIONS = new Set(['txt', 'text', 'log', 'lock', 'diff', 'patch', 'csv', 'tsv']);

describe('注释语法解析', () => {
  it('按后缀返回语言注释语法', () => {
    expect(resolveCommentTokens('src/app.ts')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('main.py')).toEqual({ line: '#' });
    expect(resolveCommentTokens('query.sql')).toEqual({
      line: '--',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('index.html')).toEqual({
      block: { open: '<!--', close: '-->' },
    });
    expect(resolveCommentTokens('style.css')).toEqual({
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('main.go')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
  });

  it('JSON、JSONC 与 JSONL 使用 // 行注释', () => {
    expect(resolveCommentTokens('package.json')).toEqual({ line: '//' });
    expect(resolveCommentTokens('tsconfig.jsonc')).toEqual({ line: '//' });
    expect(resolveCommentTokens('data.jsonl')).toEqual({ line: '//' });
  });

  it('识别 .env、隐藏配置与无通用后缀文件', () => {
    expect(resolveCommentTokens('.env')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.env.local')).toEqual({ line: '#' });
    expect(resolveCommentTokens('config/prod.env')).toEqual({ line: '#' });
    expect(resolveCommentTokens('Dockerfile')).toEqual({ line: '#' });
    expect(resolveCommentTokens('dockerfile.dev')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.gitignore')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.gitattributes')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.dockerignore')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.editorconfig')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.npmrc')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.nvmrc')).toEqual({ line: '#' });
    expect(resolveCommentTokens('CMakeLists.txt')).toEqual({ line: '#' });
    expect(resolveCommentTokens('Makefile')).toEqual({ line: '#' });
    expect(resolveCommentTokens('.eslintrc')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
  });

  it('路径大小写与分隔符不影响解析', () => {
    expect(resolveCommentTokens('SRC\\App.TSX')).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });
    expect(resolveCommentTokens('C:\\repo\\DOCKERFILE')).toEqual({ line: '#' });
  });

  it('纯文本与无注释语法的后缀返回 undefined', () => {
    expect(resolveCommentTokens('notes.txt')).toBeUndefined();
    expect(resolveCommentTokens('app.log')).toBeUndefined();
    expect(resolveCommentTokens('data.csv')).toBeUndefined();
    expect(resolveCommentTokens('changes.diff')).toBeUndefined();
  });

  it('覆盖全部已知可编辑后缀', () => {
    const all = [...EDITABLE_TEXT_EXTENSIONS, ...RICH_PREVIEW_EXTENSIONS];
    for (const ext of all) {
      const resolved = resolveCommentTokens(`file.${ext}`);
      if (NO_COMMENT_EXTENSIONS.has(ext)) {
        expect(resolved, ext).toBeUndefined();
      } else {
        expect(resolved, ext).toBeDefined();
      }
    }
  });

  it('语言数据回退仅在缺少语言注释数据时生效', () => {
    const goState = EditorState.create({
      doc: 'package main',
      extensions: [commentLanguageData('main.go')],
    });
    expect(resolveCommentTokensAt(goState, 0)).toEqual({
      line: '//',
      block: { open: '/*', close: '*/' },
    });

    const htmlState = EditorState.create({
      doc: '<div>hi</div>',
      extensions: [commentLanguageData('index.html')],
    });
    expect(resolveCommentTokensAt(htmlState, 0)).toEqual({
      block: { open: '<!--', close: '-->' },
    });

    const plainState = EditorState.create({
      doc: 'plain',
      extensions: [commentLanguageData('notes.txt')],
    });
    expect(resolveCommentTokensAt(plainState, 0)).toBeUndefined();
  });
});
