/* app/scene.js — 纯函数：BoardModel -> SceneModel（UMD，确定性，Day 2）
 *
 * 输入：BoardModel（board.js 输出；不读状态对象 / 原始 DTO）
 * 输出：SceneModel —— 320×180 逻辑像素场景的纯数据描述：
 *   { kind, width, height, palette,
 *     backdrop: { colors, primitives[] },
 *     actors[], labels[], fog: { active, rects[] }, meta }
 *
 * 规则：
 *   - 同一 BoardModel 必得深度相等的 SceneModel（无时钟、无未播种随机；颜色/站位由 id 的确定性哈希决定）
 *   - Arena 舞台：冠军上台（聚光灯 + 王冠）或空台（冠军不在本页）；
 *     有 rank 的前 12 名坐进左右各 3 列 × 2 排的席位；未定稿（rank=null）不占席位，计入 pendingCount
 *   - 不适用语义不画：capabilities.phase=false 无雾；封条/封存旗标只来自 BoardModel 的徽章
 *   - 只产场景图元与文字标签；不写 DOM、不读时钟
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandScene = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WIDTH = 320;
  var HEIGHT = 180;
  var ACTOR_W = 18;
  var ACTOR_H = 22;
  var MAX_SLOTS = 12;

  var PALETTES = {
    dusk: {
      sky: '#0a0e1c',
      skyBand: '#0e1630',
      ground: '#111a2e',
      stage: '#16213a',
      stageEdge: '#334a78',
      podium: '#1e2c4d',
      podiumEdge: '#42598f',
      accent: '#7c5cff',
      gold: '#ffd35c',
      ink: '#dbe6ff',
      dim: '#7d8db3',
      warn: '#ffb86b',
      star: '#cbd6ff',
      banRed: '#e0484f',
      banDark: '#7c1f26',
      sealCyan: '#7fe3ff',
      fog: '#c7d7ff'
    },
    violet: {
      sky: '#0d0a1c',
      skyBand: '#150f2d',
      ground: '#161231',
      stage: '#1f1943',
      stageEdge: '#4a3b8f',
      podium: '#2a2058',
      podiumEdge: '#6c58c9',
      accent: '#b06cff',
      gold: '#ffd35c',
      ink: '#e4dcff',
      dim: '#8b80b3',
      warn: '#ffb86b',
      star: '#d6c8ff',
      banRed: '#e0484f',
      banDark: '#7c1f26',
      sealCyan: '#7fe3ff',
      fog: '#c7d7ff'
    }
  };

  // 12 个挑战者席位：左右各 3 列 × 2 排（交错落座，位置固定）
  var SLOT_POSITIONS = [
    { x: 20, y: 110 }, { x: 206, y: 110 },
    { x: 20, y: 146 }, { x: 206, y: 146 },
    { x: 58, y: 110 }, { x: 244, y: 110 },
    { x: 58, y: 146 }, { x: 244, y: 146 },
    { x: 96, y: 110 }, { x: 282, y: 110 },
    { x: 96, y: 146 }, { x: 282, y: 146 }
  ];

  var PODIUM_CHAMPION = { x: 151, y: 96 };

  function fnv1a(str) {
    var h = 2166136261 >>> 0;
    var s = String(str === null || str === undefined ? '' : str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function hasBadge(row, id) {
    var arr = row && Array.isArray(row.badges) ? row.badges : [];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] && arr[i].id === id) return true;
    }
    return false;
  }

  function buildBackdrop(pal) {
    var primitives = [];
    // 天空 + 顶部色带
    primitives.push({ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: pal.sky, alpha: 1 });
    primitives.push({ type: 'rect', x: 0, y: 0, w: WIDTH, h: 96, fill: pal.skyBand, alpha: 1 });
    // 星点（确定性公式，不用随机数）
    for (var i = 0; i < 28; i++) {
      var sx = (i * 37 + 11) % WIDTH;
      var sy = (i * 53 + 7) % 92;
      primitives.push({ type: 'rect', x: sx, y: sy, w: 1, h: 1, fill: pal.star, alpha: 0.22 + (i % 3) * 0.14 });
    }
    // 看台地面
    primitives.push({ type: 'rect', x: 0, y: 112, w: WIDTH, h: HEIGHT - 112, fill: pal.ground, alpha: 1 });
    primitives.push({ type: 'rect', x: 0, y: 112, w: WIDTH, h: 2, fill: pal.stageEdge, alpha: 0.9 });
    // 地板砖缝
    for (var k = 0; k < 5; k++) {
      primitives.push({ type: 'rect', x: 0, y: 124 + k * 11, w: WIDTH, h: 1, fill: pal.stage, alpha: 0.9 });
    }
    // 两侧护栏立柱
    primitives.push({ type: 'rect', x: 6, y: 92, w: 3, h: 30, fill: pal.stageEdge, alpha: 0.85 });
    primitives.push({ type: 'rect', x: WIDTH - 9, y: 92, w: 3, h: 30, fill: pal.stageEdge, alpha: 0.85 });
    primitives.push({ type: 'rect', x: 3, y: 90, w: 9, h: 2, fill: pal.podiumEdge, alpha: 0.9 });
    primitives.push({ type: 'rect', x: WIDTH - 12, y: 90, w: 9, h: 2, fill: pal.podiumEdge, alpha: 0.9 });
    // 冠军领奖台（三级台阶，从下到上画）
    primitives.push({ type: 'rect', x: 132, y: 132, w: 56, h: 8, fill: pal.podium, alpha: 1 });
    primitives.push({ type: 'rect', x: 132, y: 132, w: 56, h: 1, fill: pal.podiumEdge, alpha: 1 });
    primitives.push({ type: 'rect', x: 140, y: 124, w: 40, h: 8, fill: pal.podium, alpha: 1 });
    primitives.push({ type: 'rect', x: 140, y: 124, w: 40, h: 1, fill: pal.podiumEdge, alpha: 1 });
    primitives.push({ type: 'rect', x: 146, y: 118, w: 28, h: 6, fill: pal.podiumEdge, alpha: 0.95 });
    return {
      colors: pal,
      primitives: primitives
    };
  }

  function buildFog(pal) {
    var rects = [];
    for (var i = 0; i < 10; i++) {
      rects.push({
        type: 'rect',
        x: ((i * 41 + (i % 2) * 17) % 300) - 10,
        y: 116 + (i % 4) * 13,
        w: 64 + (i % 3) * 24,
        h: 14,
        fill: pal.fog,
        alpha: 0.06 + (i % 3) * 0.025
      });
    }
    return rects;
  }

  /**
   * @param {object} board BoardModel
   * @returns {object} SceneModel
   */
  function buildScene(board) {
    var b = board && typeof board === 'object' ? board : {};
    var cap = b.capabilities && typeof b.capabilities === 'object' ? b.capabilities : {};
    var frame = b.frame && typeof b.frame === 'object' ? b.frame : {};
    var rows = Array.isArray(b.rows) ? b.rows : [];
    var spotlight = b.spotlight && typeof b.spotlight === 'object' ? b.spotlight : { type: 'vacant', agentId: null };
    var sourceId = b.sourceId || 'sn15';
    var paletteName = sourceId === 'sn118' ? 'violet' : 'dusk';
    var pal = PALETTES[paletteName];

    var actors = [];
    var labels = [];

    var championId = spotlight.type === 'champion' && spotlight.agentId ? spotlight.agentId : null;
    var championRow = null;
    if (championId) {
      for (var c = 0; c < rows.length; c++) {
        if (rows[c].id === championId) {
          championRow = rows[c];
          break;
        }
      }
    }

    // 冠军上台（聚光灯 + 王冠）；封条 / 封存仍按 BoardModel 的官方徽章如实标注
    if (championRow) {
      actors.push({
        id: championRow.id,
        name: championRow.name,
        x: PODIUM_CHAMPION.x,
        y: PODIUM_CHAMPION.y,
        w: ACTOR_W,
        h: ACTOR_H,
        rank: championRow.rank,
        rankText: championRow.rankText || '—',
        role: championRow.role,
        colorIndex: fnv1a(championRow.id) % 6,
        isChampion: true,
        flags: {
          crown: true,
          banTape: cap.ban !== false && hasBadge(championRow, 'banned'),
          seal: cap.seal !== false && championRow.isSealed === true,
          dim: false
        }
      });
      labels.push({
        id: 'champion-name',
        text: '★ ' + String(championRow.name) + ' ' + String(championRow.rankText || ''),
        x: 160,
        y: 86,
        align: 'center',
        size: 7,
        color: pal.gold,
        bold: true
      });
    } else {
      // 空台：不画机器人，只给文字（冠军不在本页 / 未给出）
      labels.push({
        id: 'vacant-title',
        text: String(spotlight.title || '冠军不在本页'),
        x: 160,
        y: 100,
        align: 'center',
        size: 7,
        color: pal.warn,
        bold: true
      });
      labels.push({
        id: 'vacant-note',
        text: '不按 rank 1 推断',
        x: 160,
        y: 109,
        align: 'center',
        size: 6,
        color: pal.dim,
        bold: false
      });
    }

    // 挑战者席位：有 rank 的行按升序（board.rows 已确定性排序），避开冠军、跳过未定稿
    var slotIndex = 0;
    var shown = 0;
    var pendingCount = 0;
    var rankedOnPage = 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var isPending = row.isPending === true || row.rank === null;
      if (isPending) {
        pendingCount++;
        continue;
      }
      rankedOnPage++;
      if (championId && row.id === championId) continue;
      if (slotIndex >= MAX_SLOTS) continue;
      var pos = SLOT_POSITIONS[slotIndex];
      slotIndex++;
      shown++;
      actors.push({
        id: row.id,
        name: row.name,
        x: pos.x,
        y: pos.y,
        w: ACTOR_W,
        h: ACTOR_H,
        rank: row.rank,
        rankText: row.rankText || '—',
        role: row.role,
        colorIndex: fnv1a(row.id) % 6,
        isChampion: false,
        flags: {
          crown: false,
          banTape: cap.ban !== false && hasBadge(row, 'banned'),
          seal: cap.seal !== false && row.isSealed === true,
          dim: hasBadge(row, 'discarded')
        }
      });
      labels.push({
        id: 'rank-' + row.rank + '-' + row.id,
        text: row.rankText || '—',
        x: pos.x + ACTOR_W / 2,
        y: pos.y + ACTOR_H + 6,
        align: 'center',
        size: 6,
        color: pal.ink,
        bold: false
      });
    }

    // 雾：仅当该舞台有 phase 能力且处于 qualifying（不适用语义不画）
    var fogActive = cap.phase === true && frame.phase === 'qualifying';
    var fogRects = fogActive ? buildFog(pal) : [];

    var banCount = 0;
    var sealCount = 0;
    for (var a = 0; a < actors.length; a++) {
      if (actors[a].flags.banTape) banCount++;
      if (actors[a].flags.seal) sealCount++;
    }

    return {
      kind: 'arena',
      width: WIDTH,
      height: HEIGHT,
      palette: paletteName,
      backdrop: buildBackdrop(pal),
      actors: actors,
      labels: labels,
      fog: { active: fogActive, rects: fogRects },
      meta: {
        sourceId: sourceId,
        phase: frame.phase || 'unknown',
        championOnPodium: championRow !== null,
        championId: championId,
        slotsUsed: shown,
        emptySlots: MAX_SLOTS - shown,
        rankedOnPage: rankedOnPage,
        pendingCount: pendingCount,
        banCount: banCount,
        sealCount: sealCount,
        actorCount: actors.length
      }
    };
  }

  return {
    buildScene: buildScene,
    SLOT_POSITIONS: SLOT_POSITIONS,
    PALETTES: PALETTES,
    MAX_SLOTS: MAX_SLOTS
  };
});
