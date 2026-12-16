/* core.js — deterministic, asset-free game core for "POI 智矿争锋".
 * Classic script (UMD): <script src="core.js"> in browsers, require('./core.js') in Node.
 * No DOM, no network, no storage, no timers. All tunables live in CONFIG.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PoiMiner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TEMPOS = 6;

  var CONFIG = Object.freeze({
    W: 320,
    H: 180,
    tempoSeconds: 18,
    tempos: TEMPOS,
    targetCoins: 80,
    seed: 20261213,
    traceLimit: 400,

    oreSpeedMin: 18,
    oreSpeedMax: 26,
    oreSpawnMin: 0.85,
    oreSpawnMax: 1.45,
    oreSpawnAccelPerTempo: 0.05,
    oreTiers: [
      { tier: 0, weight: 0.55, score: 1 },
      { tier: 1, weight: 0.30, score: 2 },
      { tier: 2, weight: 0.15, score: 3 }
    ],
    // T1 -> T6: grey/cyan/gold 55/30/15 linearly shifts to 25/50/25.
    oreWeightsForTempo: function (tempo) {
      var k = (Math.max(1, Math.min(TEMPOS, tempo)) - 1) / Math.max(1, TEMPOS - 1);
      var from = [0.55, 0.30, 0.15];
      var to = [0.25, 0.50, 0.25];
      return from.map(function (v, i) { return v + (to[i] - v) * k; });
    },

    playerSpeed: 60,
    rivalSpeeds: { rivalA: 43, rivalB: 51 },
    rivalTempoSpeedups: { rivalA: 0.07, rivalB: 0.06 },
    capacityBase: 1,
    capacityMax: 3,
    scanSeconds: 0.4,

    minerStarts: [
      { x: 38, y: 92 },
      { x: 24, y: 52 },
      { x: 24, y: 128 }
    ],
    validatorZone: { x: 224, y: 20, w: 88, h: 140 },
    towers: [
      { id: 'v1', x: 232, y: 48, w: 16, h: 24 },
      { id: 'v2', x: 264, y: 86, w: 16, h: 24 },
      { id: 'v3', x: 296, y: 48, w: 16, h: 24 }
    ],

    emission: { total: 100, minerShare: 0.41, validatorShare: 0.41, ownerShare: 0.18 },
    upgradeCosts: { speed: 8, capacity: 12, stake: 10 },
    costGrowth: 1.5,
    speedGain: 0.15,
    capacityGain: 1,
    stakeGain: 0.20
  });

  var UPGRADE_KEYS = ['speed', 'capacity', 'stake'];
  var INVALID = { invalid: true };
  var MAX_DT = 0.05;

  // Deep clone that preserves CONFIG's weight function; serialize() strips it via JSON.
  function deepClone(v) {
    if (typeof v === 'function') return v;
    if (Array.isArray(v)) return v.map(deepClone);
    if (v && typeof v === 'object') {
      var out = {};
      Object.keys(v).forEach(function (k) { out[k] = deepClone(v[k]); });
      return out;
    }
    return v;
  }
  function copy(v) { return deepClone(v); }

  function makeConfig(overrides) {
    var c = copy(CONFIG);
    if (!overrides || typeof overrides !== 'object') return c;
    Object.keys(overrides).forEach(function (k) {
      var v = overrides[k];
      if (Array.isArray(v) || v === null || typeof v !== 'object') c[k] = copy(v);
      else c[k] = Object.assign({}, c[k] || {}, copy(v));
    });
    return c;
  }

  function log(s, type, data) {
    s.eventSeq += 1;
    var ev = Object.assign({ seq: s.eventSeq, type: type, t: Math.round(s.totalElapsed * 1000) / 1000, tempo: s.tempo }, data || {});
    s.events.push(ev);
    s.trace.push(ev);
    if (s.events.length > s.config.traceLimit) s.events.shift();
    if (s.trace.length > s.config.traceLimit) s.trace.shift();
  }

  // mulberry32: small deterministic PRNG, state carried inside the game state.
  function rand(s) {
    s.rng = (s.rng + 0x6D2B79F5) >>> 0;
    var t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randRange(s, a, b) { return a + rand(s) * (b - a); }

  function makeMiner(id, kind, index, cfg) {
    var pos = cfg.minerStarts[index] || { x: 30, y: 90 };
    var base = kind === 'player' ? cfg.playerSpeed
      : ((cfg.rivalSpeeds && cfg.rivalSpeeds[id]) || 48);
    var speedup = kind === 'player' ? 0
      : ((cfg.rivalTempoSpeedups && cfg.rivalTempoSpeedups[id]) || 0.08);
    return {
      id: id, kind: kind, tone: index,
      x: pos.x, y: pos.y, w: 8, h: 8,
      baseSpeed: base, speed: base, speedup: speedup,
      capacity: kind === 'player' ? cfg.capacityBase : 1,
      stake: 1, score: 0, coins: 0,
      carried: [], scan: 0, scanTotal: 0,
      targetOreId: null, facing: 1, lastDeliver: -1
    };
  }

  function costs(s) {
    var out = {};
    UPGRADE_KEYS.forEach(function (k) {
      out[k] = Math.ceil(s.config.upgradeCosts[k] * Math.pow(s.config.costGrowth, s.levels[k]));
    });
    return out;
  }

  function create(config) {
    var cfg = makeConfig(config);
    var s = {
      version: 1,
      config: cfg,
      status: 'ready',
      tempo: 1,
      elapsed: 0,
      totalElapsed: 0,
      timeLeft: cfg.tempoSeconds,
      miners: [
        makeMiner('player', 'player', 0, cfg),
        makeMiner('rivalA', 'rival', 1, cfg),
        makeMiner('rivalB', 'rival', 2, cfg)
      ],
      ore: [],
      towers: copy(cfg.towers),
      nextOreId: 1,
      spawnTimer: 0.15,
      rng: cfg.seed >>> 0,
      eventSeq: 0,
      events: [],
      trace: [],
      levels: { speed: 0, capacity: 0, stake: 0 },
      upgrade: { choices: UPGRADE_KEYS.slice(), costs: null, lastChoice: null },
      emission: null,
      validatorBonds: cfg.towers.map(function () { return 0; }),
      ownerCoins: 0,
      winner: null
    };
    s.upgrade.costs = costs(s);
    log(s, 'ready');
    return s;
  }

  function start(state) {
    if (!state || state.status !== 'ready') return state;
    var s = copy(state);
    s.status = 'running';
    log(s, 'start');
    return s;
  }

  function pause(state) {
    if (!state || state.status !== 'running') return state;
    var s = copy(state);
    s.status = 'paused';
    log(s, 'pause');
    return s;
  }

  function resume(state) {
    if (!state || state.status !== 'paused') return state;
    var s = copy(state);
    s.status = 'running';
    log(s, 'resume');
    return s;
  }

  function restart(state, config) {
    return start(create(config || (state && state.config)));
  }

  function serialize(state) {
    return state && typeof state === 'object' ? JSON.parse(JSON.stringify(state)) : null;
  }

  function validDt(dt) {
    return typeof dt === 'number' && Number.isFinite(dt) && dt >= 0 && dt <= MAX_DT;
  }

  // Axis-only input. Missing axes mean 0; non-finite / out-of-range axes are rejected.
  function normAxes(input) {
    if (!input || typeof input !== 'object') return null;
    var x = input.x === undefined ? 0 : input.x;
    var y = input.y === undefined ? 0 : input.y;
    if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1) return null;
    if (typeof y !== 'number' || !Number.isFinite(y) || Math.abs(y) > 1) return null;
    var len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x: x, y: y };
  }

  function parseChoice(input) {
    var c = input.choice !== undefined ? input.choice : input.upgrade;
    if (c === undefined || c === null) return null;
    if (c === 0 || c === '0' || c === 'skip' || c === false) return 'skip';
    if (c === 1 || c === '1' || c === 'speed') return 'speed';
    if (c === 2 || c === '2' || c === 'capacity') return 'capacity';
    if (c === 3 || c === '3' || c === 'stake') return 'stake';
    return INVALID;
  }

  function clampMiner(m, cfg) {
    m.x = Math.max(6, Math.min(cfg.W - 6, m.x));
    m.y = Math.max(10, Math.min(cfg.H - 6, m.y));
  }

  function inZone(cfg, x, y) {
    var z = cfg.validatorZone;
    return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
  }

  function tierScore(cfg, tier) {
    var t = cfg.oreTiers[tier];
    return t ? t.score : tier + 1;
  }

  function moveAxes(m, ax, ay, dt, speed, cfg) {
    m.x += ax * speed * dt;
    m.y += ay * speed * dt;
    if (ax > 0.1) m.facing = 1;
    else if (ax < -0.1) m.facing = -1;
    clampMiner(m, cfg);
  }

  function spawnOre(s) {
    var cfg = s.config;
    var z = cfg.validatorZone;
    var weights = typeof cfg.oreWeightsForTempo === 'function'
      ? cfg.oreWeightsForTempo(s.tempo)
      : cfg.oreTiers.map(function (t) { return t.weight; });
    var r = rand(s), acc = 0, tier = cfg.oreTiers[cfg.oreTiers.length - 1].tier;
    for (var i = 0; i < cfg.oreTiers.length; i++) {
      acc += weights[i] === undefined ? cfg.oreTiers[i].weight : weights[i];
      if (r <= acc) { tier = cfg.oreTiers[i].tier; break; }
    }
    var o = {
      id: s.nextOreId++,
      x: randRange(s, 16, z.x - 24),
      y: -6,
      tier: tier,
      vy: randRange(s, cfg.oreSpeedMin, cfg.oreSpeedMax),
      born: s.totalElapsed
    };
    s.ore.push(o);
    log(s, 'oreSpawned', { oreId: o.id, tier: tier });
    var interval = randRange(s, cfg.oreSpawnMin, cfg.oreSpawnMax) /
      (1 + cfg.oreSpawnAccelPerTempo * (s.tempo - 1));
    s.spawnTimer += interval;
  }

  function rivalAI(s, r, slot, dt) {
    if (r.scan > 0) return;
    var cfg = s.config;
    var z = cfg.validatorZone;
    var tx, ty;
    if (r.carried.length > 0) {
      tx = z.x + z.w * 0.45 + (slot === 0 ? -12 : 12);
      ty = z.y + z.h * (slot === 0 ? 0.35 : 0.65);
    } else {
      var best = null, bestD = Infinity;
      for (var i = 0; i < s.ore.length; i++) {
        var o = s.ore[i];
        var d = (o.x - r.x) * (o.x - r.x) + (o.y - r.y) * (o.y - r.y);
        if (d < bestD || (d === bestD && best && o.id < best.id)) { bestD = d; best = o; }
      }
      r.targetOreId = best ? best.id : null;
      if (best) { tx = best.x; ty = best.y; }
      else { tx = 60 + slot * 18; ty = 90 + (slot === 0 ? -30 : 30); }
    }
    var dx = tx - r.x, dy = ty - r.y;
    var dist = Math.hypot(dx, dy);
    if (dist > 1) {
      var move = Math.min(r.speed * dt, dist);
      r.x += dx / dist * move;
      r.y += dy / dist * move;
      r.facing = dx >= 0 ? 1 : -1;
    }
    clampMiner(r, cfg);
  }

  function tryPickup(s, m) {
    if (m.scan > 0 || m.carried.length >= m.capacity) return;
    for (var i = 0; i < s.ore.length; i++) {
      var o = s.ore[i];
      if (Math.abs(o.x - m.x) <= 7 && Math.abs(o.y - m.y) <= 8) {
        m.carried.push(o.tier);
        s.ore.splice(i, 1);
        if (m.targetOreId === o.id) m.targetOreId = null;
        log(s, 'pickup', { minerId: m.id, oreId: o.id, tier: o.tier });
        return;
      }
    }
  }

  function completeDelivery(s, m) {
    var gained = 0;
    m.carried.forEach(function (tier) { gained += tierScore(s.config, tier); });
    m.carried = [];
    m.score += gained;
    m.lastDeliver = s.totalElapsed;
    log(s, 'delivery', { minerId: m.id, scoreDelta: gained, score: m.score });
  }

  function settleTempo(s) {
    var cfg = s.config;
    var em = cfg.emission;
    var weighted = s.miners.map(function (m) { return { m: m, w: Math.max(0, m.score * m.stake) }; });
    var denom = weighted.reduce(function (a, b) { return a + b.w; }, 0);
    var shares = {};
    weighted.forEach(function (e) {
      shares[e.m.id] = denom > 0 ? e.w / denom : 1 / s.miners.length;
    });

    var minerPool = Math.round(em.total * em.minerShare);
    var validatorPool = Math.round(em.total * em.validatorShare);
    var ownerPool = em.total - minerPool - validatorPool;
    var awards = {};
    var paid = 0;
    s.miners.forEach(function (m) {
      var a = Math.floor(minerPool * shares[m.id]);
      awards[m.id] = a;
      m.coins += a;
      paid += a;
    });
    var dust = minerPool - paid;

    // Validator bonds are visual/accounting only: growing rings per tower.
    var base = Math.floor(validatorPool / s.towers.length);
    var rem = validatorPool - base * s.towers.length;
    s.validatorBonds = s.validatorBonds.map(function (v, i) {
      return v + base + (i < rem ? 1 : 0);
    });
    s.ownerCoins += ownerPool;

    s.emission = {
      total: em.total,
      minerPool: minerPool,
      validatorPool: validatorPool,
      ownerPool: ownerPool,
      shares: shares,
      awards: awards,
      dust: dust,
      validatorBonds: s.validatorBonds.slice(),
      ownerFlag: ownerPool
    };
    s.upgrade.costs = costs(s);
    log(s, 'tempoEnd', { tempo: s.tempo, emissionTotal: em.total });
    log(s, 'emission', {
      minerPool: minerPool, validatorPool: validatorPool, ownerPool: ownerPool,
      awards: awards, dust: dust
    });
  }

  function finish(s, status, reason, id) {
    s.status = status;
    s.winner = { id: id, reason: reason };
    log(s, 'gameEnd', { status: status, reason: reason, winner: id });
  }

  // Final-place rule: score leads; coins break ties; an exact tie favours the player.
  function evaluateEnd(s) {
    var cfg = s.config;
    var p = s.miners[0];
    var rivals = s.miners.slice(1);
    if (p.coins >= cfg.targetCoins) { finish(s, 'won', 'coins', 'player'); return true; }
    var first = null;
    for (var i = 0; i < rivals.length; i++) {
      if (rivals[i].coins >= cfg.targetCoins) { first = rivals[i]; break; }
    }
    if (first) { finish(s, 'lost', 'rivalCoins', first.id); return true; }
    if (s.tempo >= cfg.tempos) {
      var topScore = Math.max.apply(null, rivals.map(function (m) { return m.score; }));
      var topCoins = Math.max.apply(null, rivals.map(function (m) { return m.coins; }));
      var lead = p.score > topScore || (p.score === topScore && p.coins >= topCoins);
      finish(s, lead ? 'won' : 'lost', 'final', lead ? 'player' : 'rival');
      return true;
    }
    return false;
  }

  function stepWorld(s, dt, axes) {
    var cfg = s.config;
    var p = s.miners[0];
    moveAxes(p, axes.x, axes.y, dt, p.speed, cfg);
    for (var i = 1; i < s.miners.length; i++) rivalAI(s, s.miners[i], i - 1, dt);

    for (var k = 0; k < s.miners.length; k++) {
      var m = s.miners[k];
      if (m.scan > 0) {
        m.scan -= dt;
        if (m.scan <= 0) { m.scan = 0; completeDelivery(s, m); }
      }
    }

    for (var j = 0; j < s.ore.length; j++) s.ore[j].y += s.ore[j].vy * dt;
    s.ore = s.ore.filter(function (o) { return o.y < cfg.H + 10; });

    for (var a = 0; a < s.miners.length; a++) tryPickup(s, s.miners[a]);
    for (var b = 0; b < s.miners.length; b++) {
      var q = s.miners[b];
      if (q.scan === 0 && q.carried.length > 0 && inZone(cfg, q.x, q.y)) {
        q.scan = cfg.scanSeconds;
        q.scanTotal = cfg.scanSeconds;
        log(s, 'scanStart', { minerId: q.id });
      }
    }

    s.spawnTimer -= dt;
    if (s.spawnTimer <= 0) spawnOre(s);

    s.elapsed += dt;
    s.totalElapsed += dt;
    s.timeLeft = Math.max(0, cfg.tempoSeconds - s.elapsed);
    if (s.elapsed >= cfg.tempoSeconds) {
      settleTempo(s);
      if (!evaluateEnd(s)) {
        s.status = 'upgrade';
        log(s, 'upgradeOffer', { tempo: s.tempo, costs: s.upgrade.costs });
      }
    }
  }

  function buyUpgrade(s, key) {
    if (UPGRADE_KEYS.indexOf(key) === -1) return false;
    var p = s.miners[0];
    if (key === 'capacity' && p.capacity >= s.config.capacityMax) return false;
    var cost = s.upgrade.costs[key];
    if (p.coins < cost) return false;
    p.coins -= cost;
    s.levels[key] += 1;
    if (key === 'speed') {
      p.baseSpeed *= 1 + s.config.speedGain;
      p.speed = p.baseSpeed;
    } else if (key === 'capacity') {
      p.capacity = Math.min(s.config.capacityMax, p.capacity + s.config.capacityGain);
    } else {
      p.stake *= 1 + s.config.stakeGain;
    }
    s.upgrade.lastChoice = key;
    log(s, 'upgradeBought', { key: key, cost: cost });
    return true;
  }

  function advanceTempo(s) {
    var cfg = s.config;
    s.status = 'running';
    s.tempo += 1;
    s.elapsed = 0;
    s.timeLeft = cfg.tempoSeconds;
    s.emission = null;
    s.upgrade.lastChoice = null;
    s.upgrade.costs = costs(s);
    for (var i = 1; i < s.miners.length; i++) {
      var r = s.miners[i];
      // "per tempo +N%" compounds on the stored base speed: base * (1+N)^(tempo-1).
      r.speed = r.baseSpeed * Math.pow(1 + (r.speedup || 0), s.tempo - 1);
    }
    log(s, 'tempoStart', { tempo: s.tempo });
  }

  function step(state, input, dt) {
    if (!state || typeof state !== 'object') return state;
    if (!validDt(dt) || dt === 0) return state;
    var axes = normAxes(input);
    if (!axes) return state;
    if (state.status !== 'running' && state.status !== 'upgrade') return state;

    if (state.status === 'upgrade') {
      var choice = parseChoice(input);
      if (choice === INVALID || choice === null) return state;
      var u = copy(state);
      if (choice === 'skip') log(u, 'upgradeSkip', { tempo: u.tempo });
      else if (!buyUpgrade(u, choice)) return state;
      advanceTempo(u);
      return u;
    }

    var s = copy(state);
    stepWorld(s, dt, axes);
    return s;
  }

  return {
    CONFIG: CONFIG,
    create: create,
    start: start,
    pause: pause,
    resume: resume,
    step: step,
    serialize: serialize,
    restart: restart
  };
});
