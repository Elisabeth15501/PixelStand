/* app/render.js — Canvas 2D 绘制（UMD；只做绘制，无业务判断、无取数、不读时钟；Day 2）
 *
 * 契约：render(ctx, sceneModel, options) 仅根据 SceneModel 绘制到 ctx（逻辑分辨率 320×180）。
 *   - 不读 BoardModel / 状态对象 / 原始 DTO；不做业务判断
 *   - 所有传给 ctx 的数值参数保证有限（非有限数回退 0），文字由调用方/场景提供，不在画布内拼业务文案
 *   - 可测性：接受 stub ctx（记录调用），便于 T12 断言坐标为有限数
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandRender = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 6 套机器人配色（由 SceneModel 的 colorIndex 决定，索引稳定）
  var BOT_COLORS = [
    { body: '#6f5cff', head: '#9b8cff', trim: '#4a39c9', eye: '#0a0e1c' },
    { body: '#2fb8a6', head: '#6fe0d0', trim: '#1d7f73', eye: '#06110f' },
    { body: '#d9774b', head: '#f2a377', trim: '#9c4f2c', eye: '#160b06' },
    { body: '#c9536b', head: '#ef8199', trim: '#8c3145', eye: '#170509' },
    { body: '#4f8fd9', head: '#7fb6f2', trim: '#2f5f9c', eye: '#050c16' },
    { body: '#b7a23a', head: '#e0cc6a', trim: '#7d6d1f', eye: '#121003' }
  ];

  function n(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback === undefined ? 0 : fallback;
  }

  function rect(ctx, x, y, w, h, fill, alpha) {
    var a = typeof alpha === 'number' && isFinite(alpha) ? alpha : 1;
    if (a !== 1) ctx.globalAlpha = a;
    ctx.fillStyle = fill;
    ctx.fillRect(n(x), n(y), n(w), n(h));
    if (a !== 1) ctx.globalAlpha = 1;
  }

  function stroke(ctx, x, y, w, h, color, alpha) {
    var a = typeof alpha === 'number' && isFinite(alpha) ? alpha : 1;
    if (a !== 1) ctx.globalAlpha = a;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(n(x), n(y), n(w), n(h));
    if (a !== 1) ctx.globalAlpha = 1;
  }

  function text(ctx, label, pal) {
    var size = Math.max(4, n(label.size, 6));
    ctx.font = (label.bold ? 'bold ' : '') + size + 'px "Microsoft YaHei", "PingFang SC", monospace';
    ctx.textAlign = label.align === 'left' ? 'left' : label.align === 'right' ? 'right' : 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = label.color || pal.ink || '#ffffff';
    ctx.fillText(String(label.text === undefined || label.text === null ? '' : label.text), n(label.x), n(label.y));
  }

  function drawRobot(ctx, actor, pal, champion) {
    var x = n(actor.x);
    var y = n(actor.y);
    var col = BOT_COLORS[Math.abs(n(actor.colorIndex, 0)) % BOT_COLORS.length];
    var dim = actor.flags && actor.flags.dim === true;

    var prevAlpha = ctx.globalAlpha;
    if (dim) ctx.globalAlpha = 0.45;

    // 聚光灯光束（冠军）
    if (champion) {
      rect(ctx, x - 6, 0, 30, y, pal.gold, 0.05);
      rect(ctx, x - 1, 0, 20, y, pal.gold, 0.05);
    }

    // 影子
    ctx.globalAlpha = dim ? 0.25 : 0.4;
    rect(ctx, x + 2, y + 20, 14, 2, '#000000', 1);
    ctx.globalAlpha = dim ? 0.45 : 1;

    // 腿 / 臂 / 身体 / 头
    rect(ctx, x + 4, y + 16, 3, 5, col.trim, 1);
    rect(ctx, x + 11, y + 16, 3, 5, col.trim, 1);
    rect(ctx, x, y + 10, 2, 5, col.trim, 1);
    rect(ctx, x + 16, y + 10, 2, 5, col.trim, 1);
    rect(ctx, x + 2, y + 9, 14, 8, col.body, 1);
    rect(ctx, x + 3, y + 10, 12, 1, col.head, 1);
    // 头
    rect(ctx, x + 3, y + 2, 12, 7, col.head, 1);
    // 天线
    rect(ctx, x + 8, y - 1, 2, 3, col.trim, 1);
    rect(ctx, x + 7, y - 3, 4, 2, champion ? pal.gold : col.body, 1);
    // 面罩 + 眼睛
    rect(ctx, x + 5, y + 4, 8, 3, col.eye, 1);
    rect(ctx, x + 6, y + 5, 2, 1, '#eaf2ff', 1);
    rect(ctx, x + 10, y + 5, 2, 1, '#eaf2ff', 1);
    // 胸口指示灯
    rect(ctx, x + 8, y + 12, 2, 2, pal.gold, champion ? 1 : 0.5);

    if (dim) ctx.globalAlpha = prevAlpha;
  }

  function drawCrown(ctx, actor, pal) {
    var x = n(actor.x);
    var y = n(actor.y);
    // 王冠底座
    rect(ctx, x - 1, y - 8, 20, 3, pal.gold, 1);
    rect(ctx, x - 1, y - 6, 20, 1, '#b98a1e', 1);
    // 三个尖
    rect(ctx, x - 1, y - 12, 3, 4, pal.gold, 1);
    rect(ctx, x + 7, y - 13, 4, 5, pal.gold, 1);
    rect(ctx, x + 16, y - 12, 3, 4, pal.gold, 1);
    rect(ctx, x + 8, y - 14, 2, 1, '#fff3b0', 1);
    // 宝石
    rect(ctx, x + 5, y - 8, 2, 2, '#ff5c7a', 1);
    rect(ctx, x + 12, y - 8, 2, 2, '#5ce1ff', 1);
  }

  function drawBanTape(ctx, actor, pal) {
    var x = n(actor.x);
    var y = n(actor.y);
    // 红色封条横跨机器人（封禁：banned 优先于 champion）
    rect(ctx, x - 2, y + 9, 22, 6, pal.banRed, 0.9);
    rect(ctx, x - 2, y + 9, 22, 1, pal.banDark, 1);
    rect(ctx, x - 2, y + 14, 22, 1, pal.banDark, 1);
    rect(ctx, x + 2, y + 11, 3, 2, pal.banDark, 0.9);
    rect(ctx, x + 8, y + 11, 3, 2, pal.banDark, 0.9);
    rect(ctx, x + 14, y + 11, 3, 2, pal.banDark, 0.9);
  }

  function drawSeal(ctx, actor, pal) {
    var x = n(actor.x);
    var y = n(actor.y);
    // 封存罩（release_state === "HIDDEN"）：青色边框 + 锁 + 两条封条线
    stroke(ctx, x - 3, y - 5, 24, 30, pal.sealCyan, 0.85);
    rect(ctx, x - 3, y - 5, 24, 1, pal.sealCyan, 0.35);
    rect(ctx, x - 3, y - 5, 1, 30, pal.sealCyan, 0.35);
    rect(ctx, x + 20, y - 5, 1, 30, pal.sealCyan, 0.35);
    // 挂锁
    rect(ctx, x + 5, y - 10, 8, 6, pal.sealCyan, 0.95);
    rect(ctx, x + 7, y - 8, 4, 2, pal.sky, 1);
    rect(ctx, x + 8, y - 8, 2, 4, pal.sealCyan, 1);
    // 封条线
    rect(ctx, x - 3, y + 6, 24, 1, pal.sealCyan, 0.75);
    rect(ctx, x - 3, y + 17, 24, 1, pal.sealCyan, 0.75);
  }

  /**
   * @param {CanvasRenderingContext2D|object} ctx
   * @param {object} scene SceneModel
   * @param {{clear?: boolean}} [options]
   * @returns {{rects:number, labels:number, actors:number}}
   */
  function render(ctx, scene, options) {
    if (!ctx) throw new Error('render: ctx is required');
    if (!scene || typeof scene !== 'object') throw new Error('render: scene is required');
    var opts = options || {};
    var pal = (scene.backdrop && scene.backdrop.colors) || {};
    var counts = { rects: 0, labels: 0, actors: 0 };

    if (opts.clear !== false) {
      ctx.clearRect(0, 0, n(scene.width, 320), n(scene.height, 180));
    }

    // 1) 背景图元
    var prims = (scene.backdrop && scene.backdrop.primitives) || [];
    for (var i = 0; i < prims.length; i++) {
      var p = prims[i];
      rect(ctx, p.x, p.y, p.w, p.h, p.fill, p.alpha);
      counts.rects++;
    }

    // 2) 台子上的机器人（先画非冠军，再画冠军在最上层）
    var actors = Array.isArray(scene.actors) ? scene.actors : [];
    var ordered = [];
    for (var a = 0; a < actors.length; a++) if (!actors[a].isChampion) ordered.push(actors[a]);
    for (var b = 0; b < actors.length; b++) if (actors[b].isChampion) ordered.push(actors[b]);

    for (var k = 0; k < ordered.length; k++) {
      drawRobot(ctx, ordered[k], pal, ordered[k].isChampion === true);
      counts.actors++;
    }
    // 3) 叠加层：封条 / 王冠 / 封存罩
    for (var m = 0; m < ordered.length; m++) {
      var actor = ordered[m];
      var flags = actor.flags || {};
      if (flags.banTape) drawBanTape(ctx, actor, pal);
      if (flags.crown) drawCrown(ctx, actor, pal);
      if (flags.seal) drawSeal(ctx, actor, pal);
    }

    // 4) 迷雾（phase=qualifying 且该舞台具备 phase 能力时由 scene 给出；不适用时为 0 条）
    var fog = scene.fog || {};
    if (fog.active && Array.isArray(fog.rects)) {
      for (var f = 0; f < fog.rects.length; f++) {
        var fr = fog.rects[f];
        rect(ctx, fr.x, fr.y, fr.w, fr.h, fr.fill, fr.alpha);
        counts.rects++;
      }
    }

    // 5) 文字标签
    var labels = Array.isArray(scene.labels) ? scene.labels : [];
    for (var t = 0; t < labels.length; t++) {
      text(ctx, labels[t], pal);
      counts.labels++;
    }

    return counts;
  }

  /**
   * Canvas 后备缓冲尺寸：按 CSS 像素宽 × devicePixelRatio 放大，至少 2× 逻辑分辨率（320×180）。
   * 这样 6–9 逻辑像素的小字号中文在屏幕上是按高分辨率栅格化后再显示，不再由 320×180 低清位图硬放大。
   * 纯函数，便于单测。
   * @param {number} cssWidth  canvas 的 CSS 像素宽度
   * @param {number} [dpr]    devicePixelRatio（默认 1）
   * @returns {{width:number, height:number, scaleX:number, scaleY:number}}
   */
  function canvasSize(cssWidth, dpr) {
    var w = typeof cssWidth === 'number' && isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 640;
    var r = typeof dpr === 'number' && isFinite(dpr) && dpr > 0 ? dpr : 1;
    var scale = Math.max(2, (w * r) / 320);
    var width = Math.max(640, Math.round(320 * scale));
    var height = Math.round((width * 180) / 320);
    return { width: width, height: height, scaleX: width / 320, scaleY: height / 180 };
  }

  return {
    render: render,
    canvasSize: canvasSize,
    BOT_COLORS: BOT_COLORS
  };
});
