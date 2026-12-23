'use strict';

/* test/board-scene-render.test.cjs — 看台视图 / 场景 / 渲染 / 词表边界
 *
 * 覆盖：
 *   T11 场景确定性：同一 BoardModel 两次 buildScene 深度相等；座位/顺序固定；入参不被修改
 *   T12 渲染坐标合法：stub ctx 记录所有调用，数值参数全部有限（无 NaN / undefined）
 *   T17 golden 对比：fixture -> ArenaState -> BoardModel -> SceneModel 与 test/golden/*.json 深度相等
 *   T29 BoardModel 溯源：所有徽章/来源项/图例均带 kind + sourcePath；SN15 全 official；SN118 只出适用徽章
 *   T30 词表越界拒绝（Arena 半边）：arena 输出无 curated 徽章；market 词表未实现时不跨模式借用
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROOT, fixture, golden, clone, loadSN15Inputs, loadSN118Raw } = require('./_util.cjs');

const adapter = require(path.join(ROOT, 'app', 'adapter.js'));
const lexicon = require(path.join(ROOT, 'app', 'lexicon.js'));
const boardApi = require(path.join(ROOT, 'app', 'board.js'));
const sceneApi = require(path.join(ROOT, 'app', 'scene.js'));
const renderApi = require(path.join(ROOT, 'app', 'render.js'));

const CAPTURED_AT = fixture('manifest.json').captured_at;
const OPTS = { mode: 'fixture', stale: false, capturedAt: CAPTURED_AT };
const LEX_ARENA = lexicon.get('arena');

function arenaSN15() {
  const inputs = loadSN15Inputs();
  return adapter.normalizeSN15(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, inputs.agentStatus, OPTS);
}
function arenaSN118() {
  return adapter.normalizeSN118(loadSN118Raw(), OPTS);
}
function boardSN15() {
  return boardApi.toBoard(arenaSN15(), { lexicon: LEX_ARENA });
}
function boardSN118() {
  return boardApi.toBoard(arenaSN118(), { lexicon: LEX_ARENA });
}
function allBadges(board) {
  const out = [];
  for (const row of board.rows) for (const b of row.badges) out.push(b);
  for (const b of board.spotlight.badges) out.push(b);
  return out;
}
/** 递归收集所有数值参数 */
function collectNumbers(v, out, pathStr) {
  if (typeof v === 'number') {
    out.push({ v, pathStr });
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => collectNumbers(x, out, `${pathStr}[${i}]`));
  } else if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) collectNumbers(v[k], out, `${pathStr}.${k}`);
  }
}

/* ========================================================================== */
/* T11 场景确定性                                                              */
/* ========================================================================== */

test('T11 场景确定性：同一 BoardModel 两次 buildScene 深度相等，座位与顺序固定', () => {
  for (const [name, board] of [
    ['sn15', boardSN15()],
    ['sn118', boardSN118()]
  ]) {
    const snapshot = clone(board);
    const s1 = sceneApi.buildScene(board);
    const s2 = sceneApi.buildScene(board);
    assert.deepStrictEqual(s1, s2, `${name}: 两次 buildScene 结果应深度相等`);
    assert.deepStrictEqual(board, snapshot, `${name}: buildScene 不应修改 BoardModel 入参`);

    // 冠军固定在领奖台坐标；其余 actor 落座于固定席位表；顺序即 rows 顺序（确定性）
    const slots = new Set(sceneApi.SLOT_POSITIONS.map((p) => `${p.x},${p.y}`));
    let championCount = 0;
    for (const a of s1.actors) {
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y), `${name}: actor ${a.name} 坐标应有限`);
      if (a.isChampion) {
        championCount++;
        assert.deepStrictEqual({ x: a.x, y: a.y }, { x: 151, y: 96 }, `${name}: 冠军应固定站在领奖台`);
      } else {
        assert.ok(slots.has(`${a.x},${a.y}`), `${name}: 非冠军 ${a.name} 应落在固定席位 (${a.x},${a.y})`);
      }
    }
    assert.ok(championCount <= 1, `${name}: 至多一名冠军上台`);
    assert.ok(s1.actors.length <= sceneApi.MAX_SLOTS + 1, `${name}: actor 数不超过 12 席位 + 1 冠军`);

    // 颜色索引由 id 的 FNV-1a 哈希决定，重复构建不变
    assert.deepStrictEqual(
      s1.actors.map((a) => [a.id, a.colorIndex]),
      s2.actors.map((a) => [a.id, a.colorIndex]),
      `${name}: actor 配色索引应确定`
    );
    // 场景只读 BoardModel 徽章：不得出现 ArenaState 专属字段
    assert.equal(s1.kind, 'arena');
    assert.equal(s1.width, 320);
    assert.equal(s1.height, 180);
  }
});

test('T11b SN15 无冠军：冠军不在台上、雾仅因 qualifying 且 phase 能力为真、封存旗标来自官方徽章', () => {
  const board = boardSN15();
  const s = sceneApi.buildScene(board);
  assert.equal(board.spotlight.type, 'vacant');
  assert.equal(s.meta.championOnPodium, false);
  assert.equal(s.meta.championId, null);
  assert.equal(s.fog.active, true, 'SN15 phase=qualifying 且 capabilities.phase=true 时应起雾');
  assert.ok(s.fog.rects.length > 0);
  assert.ok(s.actors.some((a) => a.flags.seal === true), '封存徽章应映射为封存旗标');
  assert.ok(s.actors.every((a) => a.flags.crown === false), '空台时不画王冠');
  assert.ok(s.actors.every((a) => a.flags.banTape === false), '本快照无封禁行');
  assert.ok(s.labels.some((l) => l.id === 'vacant-title'), '空台应有 vacant-title 文案');
});

test('T11c SN118：无雾、无封条、无王冠以外封存；未定稿不占席位；冠军上台有王冠', () => {
  const board = boardSN118();
  const s = sceneApi.buildScene(board);
  assert.equal(s.palette, 'violet');
  assert.equal(s.fog.active, false, 'capabilities.phase=false → 不画雾');
  assert.equal(s.fog.rects.length, 0);
  assert.equal(s.meta.championOnPodium, true);
  assert.equal(s.meta.championId, board.spotlight.agentId);
  assert.equal(s.meta.pendingCount, 12, '12 行 rank=null 未定稿不占席位');
  const champion = s.actors.find((a) => a.isChampion);
  assert.ok(champion && champion.flags.crown === true, '冠军应带王冠旗标');
  assert.ok(s.actors.every((a) => a.flags.banTape === false && a.flags.seal === false), 'SN118 不画封条/封存');
  const allText = JSON.stringify(s);
  assert.ok(!/qualifying|资格赛/.test(allText.replace('"phase":"not_applicable"', '')), 'SN118 场景不应出现 qualifying 阶段语义');
  assert.ok(allText.includes('"phase":"not_applicable"'));
});

/* ========================================================================== */
/* T12 渲染坐标合法                                                            */
/* ========================================================================== */

function makeStubCtx() {
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    clearRect(...args) {
      calls.push({ op: 'clearRect', args });
    },
    fillRect(...args) {
      calls.push({ op: 'fillRect', args, fillStyle: this.fillStyle, alpha: this.globalAlpha });
    },
    strokeRect(...args) {
      calls.push({ op: 'strokeRect', args, strokeStyle: this.strokeStyle, alpha: this.globalAlpha });
    },
    fillText(...args) {
      calls.push({ op: 'fillText', args, font: this.font, fillStyle: this.fillStyle });
    }
  };
  return { ctx, calls };
}

test('T12 渲染坐标合法：stub ctx 所有数值参数为有限数，文字为字符串', () => {
  for (const [name, scene] of [
    ['sn15', sceneApi.buildScene(boardSN15())],
    ['sn118', sceneApi.buildScene(boardSN118())]
  ]) {
    const { ctx, calls } = makeStubCtx();
    const before = clone(scene);
    const counts = renderApi.render(ctx, scene, { clear: true });
    assert.deepStrictEqual(scene, before, `${name}: render 不应修改 SceneModel`);

    assert.ok(calls.length > 0, `${name}: 应有绘制调用`);
    for (const c of calls) {
      if (c.op === 'fillText') {
        assert.equal(typeof c.args[0], 'string', `${name}: fillText 第一参应为字符串`);
        for (let i = 1; i < c.args.length; i++) {
          assert.ok(Number.isFinite(c.args[i]), `${name}: fillText 数值参数应有限，实际 ${c.args[i]}`);
        }
      } else {
        assert.equal(c.args.length, 4, `${name}: ${c.op} 应有 4 个坐标参数`);
        for (const a of c.args) assert.ok(Number.isFinite(a), `${name}: ${c.op} 坐标应有限，实际 ${a}`);
      }
    }
    assert.deepStrictEqual(Object.keys(counts).sort(), ['actors', 'labels', 'rects']);
    assert.equal(counts.actors, scene.actors.length, `${name}: 每个 actor 应画一次`);
    assert.equal(counts.labels, scene.labels.length, `${name}: 每个 label 应写一次`);
    assert.ok(counts.rects > 30, `${name}: 背景 + 叠加层应有矩形绘制`);
    // 至少一次清屏，且调用用逻辑分辨率 320×180
    const clear = calls.find((c) => c.op === 'clearRect');
    assert.deepStrictEqual(clear.args, [0, 0, 320, 180]);
    // 注意：render 过程中 alpha 可临时切换，但结束时必须归位
    assert.equal(ctx.globalAlpha, 1, `${name}: globalAlpha 应归位为 1`);
  }
});

test('T12b 渲染健壮性：SceneModel 含非有限坐标时仍只传有限数给 ctx', () => {
  const scene = {
    kind: 'arena',
    width: 320,
    height: 180,
    palette: 'dusk',
    backdrop: { colors: { ink: '#fff', gold: '#ff0' }, primitives: [{ type: 'rect', x: NaN, y: Infinity, w: 10, h: 10, fill: '#000', alpha: undefined }] },
    actors: [
      {
        id: 'bad',
        name: 'bad',
        x: NaN,
        y: undefined,
        w: 18,
        h: 22,
        colorIndex: NaN,
        isChampion: true,
        flags: { crown: true, banTape: true, seal: true, dim: true }
      }
    ],
    labels: [{ id: 'l', text: 'hello', x: NaN, y: Infinity, align: 'center', size: NaN, color: '#fff', bold: true }],
    fog: { active: true, rects: [{ x: NaN, y: 1, w: 2, h: 3, fill: '#fff', alpha: 0.1 }] },
    meta: {}
  };
  const { ctx, calls } = makeStubCtx();
  const counts = renderApi.render(ctx, scene);
  const nums = [];
  collectNumbers(
    calls.map((c) => c.args.filter((a) => typeof a !== 'string')),
    nums,
    'calls'
  );
  for (const n of nums) assert.ok(Number.isFinite(n.v), `渲染参数应有限：${n.pathStr}=${n.v}`);
  assert.equal(counts.actors, 1);
  assert.equal(counts.labels, 1);
  assert.throws(() => renderApi.render(null, scene), /ctx is required/);
  assert.throws(() => renderApi.render(ctx, null), /scene is required/);
});

test('T12c Canvas 后备缓冲：canvasSize 按 CSS 宽 × DPR 放大（≥2× 逻辑分辨率），保持 16:9 且为整数', () => {
  assert.equal(typeof renderApi.canvasSize, 'function', 'render.js 应导出 canvasSize');
  const a = renderApi.canvasSize(610, 1);
  assert.deepStrictEqual(a, { width: 640, height: 360, scaleX: 2, scaleY: 2 }, 'CSS 610 / DPR 1 时应至少 2× 逻辑分辨率');

  const b = renderApi.canvasSize(610, 2);
  assert.ok(b.width >= 1200 && b.width <= 1222, `DPR 2 应接近 610×2 CSS 像素，实际 ${b.width}`);
  assert.ok(Math.abs(b.width / b.height - 16 / 9) < 0.01, '后备缓冲应保持 16:9 附近');
  assert.ok(b.scaleX >= 3.7 && b.scaleY >= 3.7, 'DPR 2 时逻辑像素至少放大 3.7 倍');

  assert.equal(renderApi.canvasSize(0, 1).width, 640, '宽度缺失回退 640');
  assert.equal(renderApi.canvasSize(NaN, NaN).width, 640, '非法输入回退 640');
  assert.equal(renderApi.canvasSize(NaN, NaN).height, 360);
  assert.equal(renderApi.canvasSize(400, 1).width, 640, '低于 2× 时仍保持 2× 下限');
  assert.ok(renderApi.canvasSize(1400, 1).width >= 1400, '大屏应随 CSS 宽继续放大');

  for (const s of [a, b, renderApi.canvasSize(0, 1), renderApi.canvasSize(1400, 1), renderApi.canvasSize(901, 1.25)]) {
    assert.ok(Number.isInteger(s.width) && Number.isInteger(s.height), `尺寸应为整数：${JSON.stringify(s)}`);
    assert.ok(s.width >= 640 && s.height >= 360, '不应小于 2× 逻辑分辨率');
    assert.ok(Number.isFinite(s.scaleX) && Number.isFinite(s.scaleY) && s.scaleX > 0 && s.scaleY > 0);
  }
});

/* ========================================================================== */
/* T17 golden 对比                                                             */
/* ========================================================================== */

test('T17 golden 对比：SN15 / SN118 的 BoardModel 与 SceneModel 与 test/golden 深度相等', () => {
  const pairs = [
    ['board-sn15.json', boardSN15()],
    ['board-sn118.json', boardSN118()],
    ['scene-sn15.json', sceneApi.buildScene(boardSN15())],
    ['scene-sn118.json', sceneApi.buildScene(boardSN118())]
  ];
  for (const [file, built] of pairs) {
    const g = golden(file);
    assert.deepStrictEqual(built, g, `${file}: 与 golden 不一致（若快照有变，运行 npm run golden 并人工 diff）`);
  }
});

/* ========================================================================== */
/* T29 BoardModel 溯源                                                         */
/* ========================================================================== */

test('T29 BoardModel 溯源：徽章/来源项/图例均带 kind + sourcePath；SN15 全部 official', () => {
  for (const [name, board] of [
    ['sn15', boardSN15()],
    ['sn118', boardSN118()]
  ]) {
    const badges = allBadges(board);
    assert.ok(badges.length > 0, `${name}: 至少应有一枚徽章`);
    for (const b of badges) {
      assert.ok(b.id && typeof b.id === 'string', `${name}: badge.id 必填`);
      assert.ok(b.label && typeof b.label === 'string', `${name}: badge.label 必填`);
      assert.ok(['official', 'curated'].includes(b.kind), `${name}: badge.kind 越界 ${b.kind}`);
      assert.ok(typeof b.sourcePath === 'string' && b.sourcePath.length > 0, `${name}: badge ${b.id} 缺 sourcePath`);
      assert.ok(typeof b.tone === 'string' && b.tone.length > 0, `${name}: badge ${b.id} 缺 tone`);
    }
    for (const row of board.rows) {
      for (const f of row.facts) {
        assert.ok(f.label && typeof f.sourcePath === 'string' && f.sourcePath.length > 0, `${name}: fact 缺 sourcePath`);
        assert.equal(f.kind, 'official', `${name}: Arena fact 应为 official`);
      }
      for (const n of row.notes) {
        assert.ok(typeof n.sourcePath === 'string' && n.sourcePath.length > 0);
        assert.equal(n.kind, 'official');
      }
    }
    for (const h of board.hooks) assert.ok(typeof h.sourcePath === 'string' && h.sourcePath.length > 0, `${name}: hook 缺 sourcePath`);
    for (const t of board.ticker) assert.equal(t.kind, 'official', `${name}: ticker 应 official`);
    for (const p of board.provenance) assert.equal(p.kind, 'official', `${name}: provenance 应 official`);
    for (const l of board.legend) {
      assert.equal(l.kind, 'official', `${name}: legend 应 official`);
      assert.ok(typeof l.sourcePath === 'string' && l.sourcePath.length > 0);
      assert.ok(l.term && l.explain);
    }
  }

  const b15 = boardSN15();
  assert.ok(b15.rows.every((r) => r.badges.every((b) => b.kind === 'official')), 'SN15 徽章应全部 official');
  const sealedRow = b15.rows.find((r) => r.isSealed);
  assert.ok(b15.rows.some((r) => r.badges.some((b) => b.id === 'sealed')), 'SN15 封存行应有 sealed 徽章');
  const b15Ids = new Set(allBadges(b15).map((b) => b.id));
  for (const forbidden of ['champion_sn15', 'banned', 'discarded', 'pending', 'recipient']) {
    assert.ok(!b15Ids.has(forbidden), `SN15 本快照不应产出 ${forbidden} 徽章`);
  }
  assert.equal(b15.capabilities.seal, true);
  assert.equal(b15.spotlight.type, 'vacant');
  assert.ok(b15.spotlight.lines.length > 0);

  const b118 = boardSN118();
  const ids = new Set(allBadges(b118).map((b) => b.id));
  assert.ok(ids.has('champion_sn118'), 'SN118 应有 champion_sn118');
  assert.ok(ids.has('recipient'), 'SN118 应有 recipient');
  assert.ok(ids.has('pending'), 'SN118 应有 pending');
  assert.ok(ids.has('emission_eligible'), 'SN118 应有 emission_eligible');
  for (const forbidden of ['banned', 'discarded', 'qualifier', 'sealed', 'champion_sn15']) {
    assert.ok(!ids.has(forbidden), `SN118 不应产出 ${forbidden} 徽章`);
  }
  assert.deepStrictEqual(b118.capabilities, { phase: false, ban: false, seal: false, qualify: false });
  assert.equal(b118.spotlight.type, 'champion');
  assert.equal(b118.beneficiaries.length, 5, 'SN118 受益者应原样 5 条');
  assert.ok(b118.rows.some((r) => r.rank === null && r.rankText === '—'), '未定稿行 rankText 应为 —');
  assert.ok(b118.rows.every((r) => typeof r.scoreText === 'string' && r.scoreText !== '0'), '空分数不得显示为 0');
});

test('T29b BoardModel 排序：有 rank 的按名次升序在前，未定稿（rank=null）在后保持原顺序', () => {
  const b15 = boardSN15();
  const ranks15 = b15.rows.map((r) => r.rank);
  for (let i = 1; i < ranks15.length; i++) assert.ok(ranks15[i] >= ranks15[i - 1], 'SN15 行应按 rank 升序');

  const b118 = boardSN118();
  const firstPending = b118.rows.findIndex((r) => r.rank === null);
  assert.ok(firstPending > 0, 'SN118 应先是已定稿行，再是未定稿行');
  assert.ok(b118.rows.slice(firstPending).every((r) => r.rank === null), '未定稿行应全部排在末尾');
  const ranked = b118.rows.slice(0, firstPending).map((r) => r.rank);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i] > ranked[i - 1], '定稿行按 rank 严格升序');
  assert.equal(ranked.length, 13);

  // 名册主分：SN118 主分取 official_composite（finalScore），不得用 composite 重排
  const first = b118.rows[0];
  assert.equal(first.name, 'quartz-47');
  assert.equal(first.scoreText, '0.8039741111111112');
  // 未定稿中最高 official_composite 高于第 1，但仍在末尾且不显示名次
  const pendingScores = b118.rows.slice(firstPending).map((r) => r.score);
  assert.ok(Math.max(...pendingScores) > b118.rows[0].score, '存在未定稿行分数高于第 1 名（不得据此重排）');
});

/* ========================================================================== */
/* T30 词表越界拒绝（Arena 半边；Market 半边在 Day 4 实现后补齐）              */
/* ========================================================================== */

test('T30 词表隔离（Arena）：arena 输出不含 curated；Arena 词表不含市场术语；market 词表未实现时不借用', () => {
  assert.equal(lexicon.get('arena'), lexicon.ARENA);
  assert.equal(lexicon.get('market'), null, 'Day 3 时 market 词表尚未实现：应返回 null 而不是借用 arena');

  for (const [name, board] of [
    ['sn15', boardSN15()],
    ['sn118', boardSN118()]
  ]) {
    const badges = allBadges(board);
    assert.ok(badges.every((b) => b.kind !== 'curated'), `${name}: Arena 舞台不得出现 curated 徽章`);
    const json = JSON.stringify(board);
    assert.ok(!json.includes('"kind":"curated"'), `${name}: BoardModel 序列化不应含 curated`);
    // arena 词表不跨模式借用 market 术语
    const arenaJson = JSON.stringify(LEX_ARENA);
    for (const forbidden of ['今日地板价', '已租罄', '大供给', '单价升序', 'floor_price', 'available_now']) {
      assert.ok(!arenaJson.includes(forbidden), `Arena 词表不应包含市场术语：${forbidden}`);
    }
    // 所有徽章 id 必须在 Arena 词表 badges 中定义（杜绝越界词条）
    for (const b of badges) {
      assert.ok(Object.prototype.hasOwnProperty.call(LEX_ARENA.badges, b.id), `${name}: 徽章 ${b.id} 不在 Arena 词表中`);
    }
    // 所有图例来自 Arena 词表
    for (const l of board.legend) {
      const defs = LEX_ARENA.legend[name] || [];
      assert.ok(defs.some((d) => d.term === l.term), `${name}: 图例 ${l.term} 不在 Arena 词表中`);
    }
  }
});

test('T30b 代码边界：scene/render 不引用原始状态；纯函数禁止钟表与随机数', () => {
  const sceneSrc = fs.readFileSync(path.join(ROOT, 'app', 'scene.js'), 'utf8');
  assert.ok(!/ArenaState/.test(sceneSrc), 'app/scene.js 不应出现 ArenaState（只吃 BoardModel）');
  const renderSrc = fs.readFileSync(path.join(ROOT, 'app', 'render.js'), 'utf8');
  assert.ok(!/ArenaState/.test(renderSrc), 'app/render.js 不应出现 ArenaState');
  for (const file of ['adapter.js', 'board.js', 'scene.js', 'render.js', 'state.js', 'lexicon.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'app', file), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/Date\.now\s*\(/.test(code), `${file}: 不应调用 Date.now()`);
    assert.ok(!/Math\.random\s*\(/.test(code), `${file}: 不应调用 Math.random()`);
    assert.ok(!/new Date\s*\(/.test(code), `${file}: 不应内部取当前时间`);
    assert.ok(!/\bdocument\b/.test(code), `${file}: 纯函数层不应触达 document`);
    assert.ok(!/\bfetch\s*\(/.test(code), `${file}: 纯函数层不应发请求`);
  }
});
