# Changelog

## [2.0.15] - 2026-12-16

## Unreleased

- 后台任务等待规范：更新 `## Background jobs` 英文提示词（覆盖延迟后台 `sleep`、通知后收集并与 `job_output` 描述去重），同时在原生与 PTC 会话中移除 `job_output` 的 `wait` 与 `timeout_ms` 参数、更新工具描述并在执行前剥离越界等待参数。
- 功能行与配置页：将行顺序调整为主包、文件能力增强、官方插件配置、简洁模式在前；合并上下文压缩与官方功能开关为「官方插件配置」并新增 `@deepseek-ai/dsh-experimental-worktree` 的 `directory` 配置，默认值设为 `worktrees`；移除全部恢复默认按钮及文件能力增强配置页的重复说明与字号步进按钮，并采用 DSH 原生前端组件重构两页界面。
- 右侧文件栏增强：修复 `.vue` 单文件组件缺少语法高亮的问题，覆盖 `<template>`、`<script>` 与 `<style>` 区块及冲突 Diff 视图，并补齐模板标签与属性主题配色。
