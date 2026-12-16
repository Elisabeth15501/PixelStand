/* app/main.js — 浏览器胶水层（Day 0 骨架）
 * 现状：只更新首屏占位文案，不加载数据、不绘制画面。
 * 计划（Day 1–3）：绑定 DOM 与输入事件 -> api.js 取快照 -> adapter.js 归一化
 *   -> scene.js 生成 SceneModel -> render.js 绘制 Canvas / HUD；轮询与状态由 state.js 调度。
 * 约束：外部字符串只用 textContent 写入 DOM；禁止 innerHTML 拼接数据。
 */
(function () {
  'use strict';

  var statusEl = document.querySelector('[data-role="boot-status"]');
  if (statusEl) {
    statusEl.textContent =
      '骨架已就绪：目录、脚本入口与 legacy 基线校验已建立；数据层（fixtures / adapter）与画面待 Day 1–2 接入。';
  }
})();
