# Changelog

## Unreleased

- 后台任务等待规范：更新 `## Background jobs` 英文提示词（覆盖延迟后台 `sleep`、通知后收集并与 `job_output` 描述去重），同时在原生与 PTC 会话中移除 `job_output` 的 `wait` 与 `timeout_ms` 参数、更新工具描述并在执行前剥离越界等待参数。
- 右侧文件栏增强：修复 `.vue` 单文件组件缺少语法高亮的问题，覆盖 `<template>`、`<script>` 与 `<style>` 区块及冲突 Diff 视图，并补齐模板标签与属性主题配色。

