/* app/main.js — 浏览器胶水层（Day 3）
 *
 * 职责：读 URL 参数（?source=sn15|sn118、?mode=live|fixture）→ api.js 取快照
 *   → adapter.js 归一化 ArenaState → board.js 生成 BoardModel → scene.js 生成 SceneModel
 *   → render.js 画到 Canvas，并把 BoardModel 渲染为 DOM 面板（名册 / 统计 / 聚光灯 / 受益者 / 详情 / 来源 / 图例）。
 * 状态：state.js reducer 驱动 BOOT / LIVE / FIXTURE / STALE / ERROR 三态；LIVE 每 60s 轮询，失败保留上一份画面并标 STALE。
 * 安全：外部字符串一律经 dom.js 的 textContent / setAttribute 写入；本文件禁止 innerHTML / outerHTML / insertAdjacentHTML。
 * 边界：不写业务规则（归一化在 adapter.js、视图模型在 board.js、场景在 scene.js）；只控制显隐、事件与调度。
 */
(function () {
  'use strict';

  var win = window;
  var doc = win.document;
  var dom = win.PixelStandDom;
  var adapter = win.PixelStandAdapter;
  var lexicon = win.PixelStandLexicon;
  var boardApi = win.PixelStandBoard;
  var sceneApi = win.PixelStandScene;
  var renderApi = win.PixelStandRender;
  var api = win.PixelStandApi;
  var stateApi = win.PixelStandState;

  var fileHintEl = doc.getElementById('file-hint');
  var appEl = doc.getElementById('app');

  // file:// 直接打开无法访问同源只读代理：只显示提示，不取数、不渲染看台
  if (win.location && win.location.protocol === 'file:') {
    if (fileHintEl) fileHintEl.hidden = false;
    if (appEl) appEl.hidden = true;
    return;
  }

  if (!dom || !adapter || !lexicon || !boardApi || !sceneApi || !renderApi || !api || !stateApi) {
    if (fileHintEl) fileHintEl.hidden = false;
    if (appEl) appEl.hidden = true;
    return;
  }

  // ---------- DOM 引用 ----------
  function q(role) {
    return doc.querySelector('[data-role="' + role + '"]');
  }
  var els = {
    connection: q('connection'),
    connTime: q('conn-time'),
    refresh: q('refresh'),
    retry: q('retry'),
    banner: q('banner'),
    stageLabel: q('stage-label'),
    stageTitle: q('stage-title'),
    hooks: q('hooks'),
    canvas: doc.querySelector('#stage'),
    canvasTag: q('canvas-tag'),
    ticker: q('ticker'),
    spotlight: q('spotlight'),
    benePanel: q('beneficiaries-panel'),
    beneficiaries: q('beneficiaries'),
    stats: q('stats'),
    roster: q('roster'),
    rosterCount: q('roster-count'),
    detailTitle: q('detail-title'),
    detail: q('detail'),
    provenance: q('provenance'),
    legend: q('legend')
  };
  var tabs = Array.prototype.slice.call(doc.querySelectorAll('[data-source]'));
  var modeBtns = Array.prototype.slice.call(doc.querySelectorAll('[data-mode]'));

  // ---------- 启动参数 ----------
  function parseParams() {
    var p = { source: 'sn15', mode: 'live' };
    try {
      var usp = new URLSearchParams(win.location.search || '');
      var s = usp.get('source');
      if (s === 'sn118' || s === 'sn15') p.source = s;
      var m = usp.get('mode');
      if (m === 'fixture' || m === 'live') p.mode = m;
    } catch (e) {
      /* 老浏览器不支持 URLSearchParams：用默认值 */
    }
    return p;
  }
  var initial = parseParams();

  // desiredMode 是用户希望的取数模式；state.mode 是当前画面实际来源（live 失败回退时变 fixture）
  var desiredMode = initial.mode;
  var state = stateApi.createState({ source: initial.source, mode: initial.mode, connection: 'BOOT' });

  var currentBoard = null;
  var currentScene = null;
  var reqToken = 0;
  var busy = false;
  var pollTimer = null;
  var ctx = els.canvas && typeof els.canvas.getContext === 'function' ? els.canvas.getContext('2d') : null;

  var CONN_TITLE = {
    BOOT: '正在加载初始快照',
    LIVE: '实时数据：经本地只读代理 /api/<source>/* 取官方公开 JSON',
    FIXTURE: '快照数据：读取仓库内 fixtures/（离线可复现）',
    STALE: '降级：实时取数失败，画面来自 fixture 回退或保留的上一份 LIVE 画面',
    ERROR: '加载失败：未能取得任何可用数据'
  };

  // ---------- 工具 ----------
  function atNow() {
    return new Date().toISOString();
  }

  function pad(n, w) {
    var s = String(n);
    while (s.length < w) s = '0' + s;
    return s;
  }

  // 仅用于界面上「本地时间」注记；不参与任何业务判断，源时间一律原样展示
  function localLabel(iso) {
    if (typeof iso !== 'string' || !iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' +
      pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2)
    );
  }

  function normalizeSnapshot(snap) {
    var opts = { mode: snap.mode, stale: snap.stale === true, capturedAt: snap.capturedAt };
    var data = snap.data && typeof snap.data === 'object' ? snap.data : {};
    var arena;
    if (snap.source === 'sn15') {
      arena = adapter.normalizeSN15(data.leaderboard, data.raceCurrent, data.suiteCurrent, data.agentStatus, opts);
    } else {
      arena = adapter.normalizeSN118(data.raw, opts);
    }
    if (arena && arena.meta) {
      var w = Array.isArray(arena.meta.warnings) ? arena.meta.warnings : [];
      arena.meta.warnings = w.concat(Array.isArray(snap.warnings) ? snap.warnings : []);
    }
    return arena;
  }

  function lastText(list) {
    if (!Array.isArray(list) || list.length === 0) return '';
    return String(list[list.length - 1]);
  }

  function badgeNode(b, showKind) {
    var node = dom.el(doc, 'span', 'badge tone-' + (b.tone || 'dim'), b.label);
    dom.attr(node, 'title', (b.kind || 'official') + ' · ' + (b.sourcePath || '—'));
    dom.attr(node, 'data-kind', b.kind || 'official');
    if (showKind) {
      var k = dom.el(doc, 'span', 'kind-tag', b.kind || 'official');
      dom.attr(k, 'title', '徽章类别：official=源字段直出；curated=PixelStand 派生（非官方）');
      return [node, k];
    }
    return [node];
  }

  // ---------- 状态展示 ----------
  function setConnection() {
    var conn = state.connection;
    dom.setText(els.connection, conn);
    els.connection.className = 'conn-badge tone-' + stateApi.connectionTone(conn);
    els.connection.title = CONN_TITLE[conn] || conn;

    var timeText = '—';
    if (conn === 'FIXTURE' && currentBoard) {
      timeText = 'captured_at ' + (currentBoard.frame.capturedAt || '—');
    } else if (conn === 'LIVE') {
      timeText = state.lastGoodAt ? 'ok ' + localLabel(state.lastGoodAt) : '—';
    } else if (conn === 'STALE' || conn === 'ERROR') {
      timeText = 'last ok ' + (state.lastGoodAt ? localLabel(state.lastGoodAt) : '—');
    } else if (conn === 'BOOT') {
      timeText = busy ? '加载中…' : '—';
    }
    dom.setText(els.connTime, timeText);
    els.connTime.title = '本机时间注记（live 成功时刻）：' + (state.lastGoodAt || '—') + '；源数据时间见画面与来源面板（原样展示）';

    if (els.retry) els.retry.hidden = !(conn === 'ERROR' || conn === 'STALE');
    if (els.refresh) els.refresh.disabled = busy;
  }

  function setBanner() {
    var b = els.banner;
    if (!b) return;
    dom.clear(b);
    b.className = 'banner';
    var msg = null;
    var detail = '';
    if (state.connection === 'STALE') {
      b.classList.add('tone-warn');
      if (currentBoard && currentBoard.frame.stale) {
        msg = 'STALE：实时取数失败，已自动回退到仓库快照（fixture）；画面为快照内容，非实时。';
        detail = state.error || lastText(currentBoard.frame.warnings);
      } else {
        msg = 'STALE：轮询失败，继续显示上一份成功的画面与 lastGoodAt；稍后自动重试，或点「重试」。';
        detail = state.error || '';
      }
    } else if (state.connection === 'ERROR') {
      b.classList.add('tone-red');
      msg = 'ERROR：加载失败，没有可显示的看台数据。检查本地服务后点「重试」。';
      detail = state.error || '';
    }
    if (!msg) {
      b.hidden = true;
      return;
    }
    b.hidden = false;
    dom.append(b, [dom.el(doc, 'span', 'banner-msg', msg)]);
    if (detail) dom.append(b, [dom.el(doc, 'span', 'banner-detail', detail)]);
  }

  function setStageChrome() {
    var board = currentBoard;
    doc.body.setAttribute('data-source', state.source);
    dom.setText(els.stageLabel, board ? board.stageLabel : 'Arena');
    dom.setText(els.stageTitle, board ? board.title : state.connection === 'ERROR' ? '加载失败' : '加载中…');

    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-source') === state.source;
      tabs[i].classList.toggle('is-active', on);
      dom.attr(tabs[i], 'aria-pressed', on ? 'true' : 'false');
    }
    for (var j = 0; j < modeBtns.length; j++) {
      var mOn = modeBtns[j].getAttribute('data-mode') === desiredMode;
      modeBtns[j].classList.toggle('is-active', mOn);
      dom.attr(modeBtns[j], 'aria-pressed', mOn ? 'true' : 'false');
    }

    var tag = 'BOOT';
    if (board) {
      tag =
        'MODE ' + String(board.frame.mode).toUpperCase() + (board.frame.stale ? ' · STALE' : '') +
        ' · ' + String(board.sourceId).toUpperCase() + '\n' +
        'captured_at ' + (board.frame.capturedAt || '—');
    } else if (state.connection === 'ERROR') {
      tag = 'ERROR';
    }
    dom.setText(els.canvasTag, tag);
  }

  function renderHooks() {
    dom.clear(els.hooks);
    var hooks = currentBoard ? currentBoard.hooks : [];
    var nodes = [];
    for (var i = 0; i < hooks.length; i++) {
      var h = hooks[i];
      var node = dom.el(doc, 'span', 'hook tone-' + (h.tone || 'dim'), h.text);
      dom.attr(node, 'title', '依据字段：' + (h.sourcePath || '—'));
      nodes.push(node);
    }
    dom.append(els.hooks, nodes);
  }

  function renderTicker() {
    dom.clear(els.ticker);
    var items = currentBoard ? currentBoard.ticker : [];
    var nodes = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var node = dom.el(doc, 'span', 'ticker-item', it.text);
      dom.attr(node, 'title', '依据字段：' + (it.sourcePath || '—'));
      nodes.push(node);
    }
    dom.append(els.ticker, nodes);
  }

  function renderStats() {
    dom.clear(els.stats);
    var stats = currentBoard ? currentBoard.stats : [];
    var nodes = [];
    for (var i = 0; i < stats.length; i++) {
      var s = stats[i];
      var cls = 'stat' + (s.wide ? ' wide' : '') + (s.tone ? ' tone-' + s.tone : '');
      var card = dom.el(doc, 'div', cls);
      dom.append(card, [
        dom.el(doc, 'div', 'stat-label', s.label),
        dom.el(doc, 'div', 'stat-value', s.valueText),
        dom.el(doc, 'code', 'path', s.sourcePath)
      ]);
      nodes.push(card);
    }
    dom.append(els.stats, nodes);
  }

  function renderSpotlight() {
    var sp = currentBoard ? currentBoard.spotlight : null;
    dom.clear(els.spotlight);
    if (!sp) return;
    var isChampion = sp.type === 'champion';
    els.spotlight.classList.toggle('is-vacant', !isChampion);

    var head = dom.el(doc, 'div', 'spotlight-head');
    dom.append(head, [
      dom.el(doc, 'span', 'spotlight-kicker', isChampion ? '当前冠军 · ' + sp.title : '冠军状态'),
      dom.el(doc, 'h3', 'spotlight-name', isChampion ? sp.name || '—' : sp.title || '冠军不在当前页'),
      dom.el(doc, 'span', 'spotlight-rank', isChampion ? 'rank ' + (sp.rankText || '—') + ' · 分数 ' + (sp.scoreText || '—') : '—')
    ]);
    dom.append(els.spotlight, [head]);

    var badges = Array.isArray(sp.badges) ? sp.badges : [];
    if (badges.length) {
      var bWrap = dom.el(doc, 'div', 'spotlight-badges');
      var bNodes = [];
      for (var b = 0; b < badges.length; b++) {
        var pair = badgeNode(badges[b], true);
        for (var p = 0; p < pair.length; p++) bNodes.push(pair[p]);
      }
      dom.append(bWrap, bNodes);
      dom.append(els.spotlight, [bWrap]);
    }

    var lines = Array.isArray(sp.lines) ? sp.lines : [];
    var ul = dom.el(doc, 'ul', 'spotlight-lines');
    for (var l = 0; l < lines.length; l++) {
      var li = dom.el(doc, 'li');
      dom.append(li, [
        dom.el(doc, 'span', '', lines[l].text),
        dom.el(doc, 'code', 'path', (lines[l].kind || 'official') + ' · ' + (lines[l].sourcePath || '—'))
      ]);
      dom.append(ul, [li]);
    }
    dom.append(els.spotlight, [ul]);

    var warnings = currentBoard && currentBoard.frame && Array.isArray(currentBoard.frame.warnings) ? currentBoard.frame.warnings : [];
    if (warnings.length) {
      var wl = dom.el(doc, 'ul', 'warn-list');
      dom.append(wl, [dom.el(doc, 'li', '', '源数据告警（meta.warnings，共 ' + warnings.length + ' 条）')]);
      for (var w = 0; w < warnings.length && w < 12; w++) {
        dom.append(wl, [dom.el(doc, 'li', '', warnings[w])]);
      }
      dom.append(els.spotlight, [wl]);
    }
  }

  function renderBeneficiaries() {
    var list = currentBoard && Array.isArray(currentBoard.beneficiaries) ? currentBoard.beneficiaries : [];
    if (els.benePanel) els.benePanel.hidden = list.length === 0;
    dom.clear(els.beneficiaries);
    if (!list.length) return;

    var rowsById = {};
    var rows = currentBoard.rows || [];
    for (var r = 0; r < rows.length; r++) rowsById[rows[r].id] = rows[r];

    var table = dom.el(doc, 'table', 'bene-table');
    var thead = dom.el(doc, 'thead');
    var hr = dom.el(doc, 'tr');
    var heads = ['名称', '角色', '份额', 'raw_rank', '依据'];
    for (var h = 0; h < heads.length; h++) dom.append(hr, [dom.el(doc, 'th', '', heads[h])]);
    dom.append(thead, [hr]);
    dom.append(table, [thead]);

    var tbody = dom.el(doc, 'tbody');
    for (var i = 0; i < list.length; i++) {
      var ben = list[i];
      var tr = dom.el(doc, 'tr');
      var nameTd = dom.el(doc, 'td');
      var display = ben.name || ben.agentId || '—';
      if (ben.agentId && rowsById[ben.agentId]) {
        var btn = dom.el(doc, 'button', 'bene-agent', display);
        dom.attr(btn, 'type', 'button');
        dom.attr(btn, 'data-agent-id', ben.agentId);
        dom.attr(btn, 'title', '在名册中查看 ' + display);
        dom.append(nameTd, [btn]);
      } else {
        dom.append(nameTd, [dom.el(doc, 'span', '', display)]);
      }
      var roleTd = dom.el(doc, 'td', '', (ben.roleLabel || '—') + '（' + (ben.role || '—') + '）');
      dom.attr(roleTd, 'title', 'emissions.recipients[].role 原样');
      var shareTd = dom.el(doc, 'td', 'num', ben.shareText);
      dom.attr(shareTd, 'title', 'share_of_miner_pool 原样：' + (ben.share === null || ben.share === undefined ? 'null' : String(ben.share)));
      var rankTd = dom.el(doc, 'td', 'num', ben.rawRankText);
      dom.attr(rankTd, 'title', 'raw_rank 原样；不假设第 N 名对应第 N 份额');
      var srcTd = dom.el(doc, 'td');
      dom.append(srcTd, [dom.el(doc, 'code', 'path', 'official · ' + ben.sourcePath)]);
      dom.append(tr, [nameTd, roleTd, shareTd, rankTd, srcTd]);
      dom.append(tbody, [tr]);
    }
    dom.append(table, [tbody]);
    dom.append(els.beneficiaries, [table]);
  }

  function renderRoster() {
    dom.clear(els.roster);
    var rows = currentBoard ? currentBoard.rows : [];
    dom.setText(els.rosterCount, rows.length ? '共 ' + rows.length + ' 行（有 rank 的按名次在前，未定稿在后）' : '');
    if (!rows.length) {
      dom.append(els.roster, [dom.el(doc, 'div', 'roster-empty', state.connection === 'ERROR' ? '加载失败，暂无名册。' : '暂无数据。')]);
      return;
    }
    var frag = doc.createDocumentFragment();
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var btn = dom.el(doc, 'button', 'roster-row' + (state.selectedAgentId === row.id ? ' is-selected' : '') + (row.isPending ? ' is-pending' : ''));
      dom.attr(btn, 'type', 'button');
      dom.attr(btn, 'data-agent-id', row.id);
      dom.attr(btn, 'title', '点选查看字段详情（' + (row.roleLabel || row.role) + '）');

      var rank = dom.el(doc, 'span', 'roster-rank', row.rankText);
      var nameWrap = dom.el(doc, 'span', 'roster-name-wrap');
      dom.append(nameWrap, [dom.el(doc, 'span', 'roster-name', row.name)]);
      if (row.badges && row.badges.length) {
        var bw = dom.el(doc, 'span', 'roster-badges');
        var bn = [];
        for (var b = 0; b < row.badges.length; b++) bn.push(badgeNode(row.badges[b], false)[0]);
        dom.append(bw, bn);
        dom.append(nameWrap, [bw]);
      }
      var score = dom.el(doc, 'span', 'roster-score', row.scoreText);
      dom.append(btn, [rank, nameWrap, score]);
      frag.appendChild(btn);
    }
    els.roster.appendChild(frag);
  }

  function renderDetail() {
    dom.clear(els.detail);
    var rows = currentBoard ? currentBoard.rows : [];
    var selected = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === state.selectedAgentId) {
        selected = rows[i];
        break;
      }
    }
    if (!selected) {
      dom.setText(els.detailTitle, '点选名册中的一行');
      var tip = dom.el(doc, 'div', 'detail-empty');
      dom.append(tip, [
        dom.el(doc, 'p', '', currentBoard ? '点选名册中的一行，查看该 agent 的官方字段、角色判定与依据路径（只读）。' : '暂无数据。')
      ]);
      dom.append(els.detail, [tip]);
      return;
    }

    dom.setText(els.detailTitle, 'agent 详情 · ' + selected.name);
    var head = dom.el(doc, 'div', 'detail-head');
    dom.append(head, [
      dom.el(doc, 'span', 'detail-name', selected.name),
      dom.el(doc, 'span', 'detail-sub', selected.rankText + ' · ' + (selected.roleLabel || selected.role) + ' · version ' + (selected.version === null || selected.version === undefined ? '—' : String(selected.version)))
    ]);
    dom.append(els.detail, [head]);

    if (selected.badges && selected.badges.length) {
      var bw = dom.el(doc, 'div', 'spotlight-badges');
      var bn = [];
      for (var b = 0; b < selected.badges.length; b++) {
        var pair = badgeNode(selected.badges[b], true);
        for (var p = 0; p < pair.length; p++) bn.push(pair[p]);
      }
      dom.append(bw, bn);
      dom.append(els.detail, [bw]);
    }

    var facts = Array.isArray(selected.facts) ? selected.facts : [];
    var table = dom.el(doc, 'table', 'facts');
    var tbody = dom.el(doc, 'tbody');
    for (var f = 0; f < facts.length; f++) {
      var tr = dom.el(doc, 'tr');
      var th = dom.el(doc, 'th');
      dom.append(th, [
        dom.el(doc, 'span', '', facts[f].label),
        dom.el(doc, 'code', 'path', (facts[f].kind || 'official') + ' · ' + (facts[f].sourcePath || '—'))
      ]);
      var td = dom.el(doc, 'td', '', facts[f].value);
      dom.append(tr, [th, td]);
      dom.append(tbody, [tr]);
    }
    dom.append(table, [tbody]);
    dom.append(els.detail, [table]);

    var notes = Array.isArray(selected.notes) ? selected.notes : [];
    for (var n = 0; n < notes.length; n++) {
      dom.append(els.detail, [dom.el(doc, 'p', 'detail-note', notes[n].text + '（' + notes[n].sourcePath + '）')]);
    }
  }

  function renderProvenance() {
    dom.clear(els.provenance);
    var list = currentBoard ? currentBoard.provenance : [];
    if (!list.length) {
      dom.append(els.provenance, [dom.el(doc, 'div', 'detail-empty', '暂无。')]);
      return;
    }
    var frag = doc.createDocumentFragment();
    var lastGroup = null;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.group !== lastGroup) {
        frag.appendChild(dom.el(doc, 'div', 'prov-group', it.group));
        lastGroup = it.group;
      }
      var row = dom.el(doc, 'div', 'prov-row');
      dom.append(row, [
        dom.el(doc, 'span', 'prov-label', it.label),
        dom.el(doc, 'span', 'prov-value', it.value),
        dom.el(doc, 'code', 'path', (it.kind || 'official') + ' · ' + (it.sourcePath || '—'))
      ]);
      frag.appendChild(row);
    }
    els.provenance.appendChild(frag);
  }

  function renderLegend() {
    dom.clear(els.legend);
    var list = currentBoard ? currentBoard.legend : [];
    if (!list.length) {
      dom.append(els.legend, [dom.el(doc, 'div', 'detail-empty', '暂无。')]);
      return;
    }
    var frag = doc.createDocumentFragment();
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var item = dom.el(doc, 'div', 'legend-item');
      dom.append(item, [
        dom.el(doc, 'div', 'legend-term', it.term),
        dom.el(doc, 'div', 'legend-explain', it.explain),
        dom.el(doc, 'code', 'path', (it.kind || 'official') + ' · ' + (it.sourcePath || '—'))
      ]);
      frag.appendChild(item);
    }
    els.legend.appendChild(frag);
  }

  /**
   * 按 CSS 像素宽 × DPR 设置 Canvas 后备缓冲，并把绘制坐标系保持为 320×180 逻辑像素。
   * 目的：小字号中文按屏幕分辨率栅格化（≥2× 逻辑分辨率），避免 320×180 位图被硬放大后发糊。
   */
  function prepareCanvas() {
    if (!els.canvas || !ctx) return;
    var cssW = els.canvas.clientWidth || (els.canvas.getBoundingClientRect ? els.canvas.getBoundingClientRect().width : 0) || 640;
    var size = renderApi.canvasSize(cssW, win.devicePixelRatio || 1);
    if (els.canvas.width !== size.width || els.canvas.height !== size.height) {
      els.canvas.width = size.width;
      els.canvas.height = size.height;
    }
    if (typeof ctx.setTransform === 'function') ctx.setTransform(size.scaleX, 0, 0, size.scaleY, 0, 0);
    if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = false;
  }

  function drawStage() {
    if (!ctx) return;
    prepareCanvas();
    if (currentScene) {
      renderApi.render(ctx, currentScene, { clear: true });
    } else {
      ctx.clearRect(0, 0, 320, 180);
      ctx.fillStyle = '#0a0e1c';
      ctx.fillRect(0, 0, 320, 180);
    }
  }

  function renderAll() {
    setConnection();
    setBanner();
    setStageChrome();
    drawStage();
    renderHooks();
    renderTicker();
    renderStats();
    renderSpotlight();
    renderBeneficiaries();
    renderRoster();
    renderDetail();
    renderProvenance();
    renderLegend();
  }

  // ---------- 取数与调度 ----------
  function clearPoll() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePoll() {
    clearPoll();
    if (desiredMode !== 'live') return;
    if (state.connection !== 'LIVE' && state.connection !== 'STALE') return;
    pollTimer = setTimeout(function () {
      pollTimer = null;
      if (busy) {
        schedulePoll();
        return;
      }
      loadCurrent(true);
    }, stateApi.POLL_INTERVAL_MS);
  }

  function setBusy(v) {
    busy = v;
    if (els.refresh) els.refresh.disabled = busy;
    if (busy) setConnection();
  }

  function syncUrl() {
    try {
      if (!win.history || typeof win.history.replaceState !== 'function') return;
      var u = new URL(win.location.href);
      if (desiredMode === 'live') u.searchParams.delete('mode');
      else u.searchParams.set('mode', desiredMode);
      if (state.source === 'sn15') u.searchParams.delete('source');
      else u.searchParams.set('source', state.source);
      win.history.replaceState(null, '', u.toString());
    } catch (e) {
      /* 忽略：URL 同步失败不影响看台 */
    }
  }

  /**
   * @param {boolean} isPoll true=60s 轮询触发；false=首屏 / 刷新 / 重试 / 切舞台
   */
  function loadCurrent(isPoll) {
    clearPoll();
    var token = ++reqToken;
    var source = state.source;
    var mode = desiredMode;
    setBusy(true);

    api
      .loadArenaSnapshot(source, mode, { timeoutMs: stateApi.TIMEOUT_MS })
      .then(function (snap) {
        if (token !== reqToken) return;

        // 轮询时 live 失败回退 fixture：不覆盖上一份成功画面，只标 STALE（保留 lastGoodAt）
        if (isPoll && snap.stale) {
          state = stateApi.reduce(state, { type: 'POLL_FAIL', error: lastText(snap.warnings) || 'live poll failed; fixture fallback' });
          setBusy(false);
          renderAll();
          schedulePoll();
          return;
        }

        var arena = normalizeSnapshot(snap);
        var board = boardApi.toBoard(arena, { lexicon: lexicon.get('arena') });
        var scene = sceneApi.buildScene(board);
        currentBoard = board;
        currentScene = scene;

        if (snap.stale) {
          state = stateApi.reduce(state, { type: 'LOAD_STALE', error: lastText(snap.warnings) || 'live failed; fell back to fixture', at: atNow() });
        } else {
          state = stateApi.reduce(state, { type: 'LOAD_OK', requestedMode: snap.mode, at: atNow() });
        }

        // 选中项在新快照中不存在时清空
        if (state.selectedAgentId) {
          var found = false;
          for (var i = 0; i < board.rows.length; i++) {
            if (board.rows[i].id === state.selectedAgentId) {
              found = true;
              break;
            }
          }
          if (!found) state = stateApi.reduce(state, { type: 'SELECT_AGENT', id: null });
        }

        setBusy(false);
        renderAll();
        schedulePoll();
      })
      .catch(function (err) {
        if (token !== reqToken) return;
        var msg = err && err.message ? err.message : String(err);
        if (isPoll) {
          state = stateApi.reduce(state, { type: 'POLL_FAIL', error: msg });
        } else {
          state = stateApi.reduce(state, { type: 'LOAD_ERROR', error: msg });
        }
        setBusy(false);
        renderAll();
        schedulePoll();
      });
  }

  function reload() {
    clearPoll();
    reqToken++; // 作废在途请求
    state = stateApi.reduce(state, { type: 'RETRY' });
    renderAll();
    loadCurrent(false);
  }

  // ---------- 事件 ----------
  if (els.refresh) {
    els.refresh.addEventListener('click', function () {
      if (busy) return;
      reload();
    });
  }
  if (els.retry) {
    els.retry.addEventListener('click', function () {
      if (busy) return;
      reload();
    });
  }

  for (var t = 0; t < tabs.length; t++) {
    tabs[t].addEventListener('click', function (ev) {
      var src = ev.currentTarget.getAttribute('data-source');
      if (src !== 'sn15' && src !== 'sn118') return;
      if (src === state.source) return;
      clearPoll();
      reqToken++;
      currentBoard = null;
      currentScene = null;
      state = stateApi.reduce(state, { type: 'SET_SOURCE', source: src });
      syncUrl();
      renderAll();
      loadCurrent(false);
    });
  }

  for (var mb = 0; mb < modeBtns.length; mb++) {
    modeBtns[mb].addEventListener('click', function (ev) {
      var m = ev.currentTarget.getAttribute('data-mode');
      if (m !== 'live' && m !== 'fixture') return;
      if (m === desiredMode && !busy && state.mode === m) return;
      desiredMode = m;
      clearPoll();
      reqToken++;
      currentBoard = null;
      currentScene = null;
      state = stateApi.reduce(state, { type: 'SET_MODE', mode: m });
      state = stateApi.reduce(state, { type: 'RETRY' });
      syncUrl();
      renderAll();
      loadCurrent(false);
    });
  }

  // 名册 / 受益者点击 -> 详情（事件委托；外部 id 只进 dataset 查询，不进 HTML）
  function onSelectionClick(ev) {
    var target = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-agent-id]') : null;
    if (!target) return;
    var id = target.getAttribute('data-agent-id');
    if (!id) return;
    state = stateApi.reduce(state, { type: 'SELECT_AGENT', id: state.selectedAgentId === id ? null : id });
    renderRoster();
    renderDetail();
  }
  if (els.roster) els.roster.addEventListener('click', onSelectionClick);
  if (els.beneficiaries) els.beneficiaries.addEventListener('click', onSelectionClick);

  // 页面隐藏时暂停轮询；回到前台立即恢复（不改变连接状态）
  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) {
      clearPoll();
    } else if (pollTimer === null && !busy) {
      schedulePoll();
    }
  });

  // 窗口尺寸变化时按新的 CSS 宽 × DPR 重建后备缓冲并重绘（防抖 80ms）
  var resizeTimer = null;
  win.addEventListener('resize', function () {
    if (resizeTimer !== null) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      drawStage();
    }, 80);
  });

  // ---------- 开跑 ----------
  if (appEl) appEl.hidden = false;
  doc.body.setAttribute('data-source', state.source);
  renderAll();
  loadCurrent(false);
})();
