/* test.cjs — node:test suite for the pure core. Run: node --test test.cjs */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('./core.js');

function fresh() {
  return M.start(M.create({ seed: 42 }));
}
function quiet(s) {
  s.ore = [];
  s.spawnTimer = 999;
  return s;
}

test('initial state is ready with three miners and no ore', () => {
  const s = M.create({ seed: 7 });
  assert.equal(s.status, 'ready');
  assert.equal(s.tempo, 1);
  assert.equal(s.elapsed, 0);
  assert.equal(s.miners.length, 3);
  assert.deepEqual(s.miners.map(m => m.id), ['player', 'rivalA', 'rivalB']);
  assert.equal(s.miners[0].coins, 0);
  assert.equal(s.miners[0].score, 0);
  assert.equal(s.ore.length, 0);
  assert.equal(s.config.tempos, 6);
  assert.equal(s.config.targetCoins, 80);
  assert.ok(Array.isArray(s.trace));
});

test('player moves right at configured speed', () => {
  const s0 = fresh();
  const s1 = M.step(s0, { x: 1, y: 0 }, 0.05);
  assert.ok(s1.miners[0].x > s0.miners[0].x);
  assert.ok(Math.abs((s1.miners[0].x - s0.miners[0].x) - M.CONFIG.playerSpeed * 0.05) < 1e-9);
  assert.equal(s1.miners[0].y, s0.miners[0].y);
});

test('diagonal input is normalized, not faster', () => {
  const s0 = quiet(fresh());
  const s1 = M.step(s0, { x: 1, y: 1 }, 0.05);
  const dx = s1.miners[0].x - s0.miners[0].x;
  const dy = s1.miners[0].y - s0.miners[0].y;
  assert.ok(Math.abs(Math.hypot(dx, dy) - M.CONFIG.playerSpeed * 0.05) < 1e-9);
  assert.ok(Math.abs(dx - dy) < 1e-9);
});

test('touching ore picks it up and removes it from the world', () => {
  const s = quiet(fresh());
  const p = s.miners[0];
  s.ore.push({ id: 900, x: p.x, y: p.y, tier: 1, vy: 0, born: 0 });
  const out = M.step(s, { x: 0, y: 0 }, 0.05);
  assert.equal(out.miners[0].carried.length, 1);
  assert.equal(out.miners[0].carried[0], 1);
  assert.equal(out.ore.length, 0);
  assert.ok(out.events.some(e => e.type === 'pickup' && e.oreId === 900));
});

test('validator scan awards tier scores and clears carried ore', () => {
  let s = quiet(fresh());
  const z = s.config.validatorZone;
  s.miners[0].x = z.x + 20;
  s.miners[0].y = z.y + 30;
  s.miners[0].carried = [1, 2]; // tier scores 2 + 3 = 5
  s = M.step(s, {}, 0.01);
  assert.ok(s.miners[0].scan > 0);
  assert.ok(s.events.some(e => e.type === 'scanStart' && e.minerId === 'player'));
  for (let i = 0; i < 12; i++) s = M.step(s, {}, 0.05);
  assert.equal(s.miners[0].score, 5);
  assert.equal(s.miners[0].carried.length, 0);
  assert.ok(s.events.some(e => e.type === 'delivery' && e.scoreDelta === 5));
});

test('tempo emission splits 41/41/18 and sums to E=100', () => {
  const s = quiet(fresh());
  s.elapsed = M.CONFIG.tempoSeconds - 0.01;
  s.miners.forEach(m => { m.score = 0; m.stake = 1; });
  const out = M.step(s, {}, 0.05);
  const e = out.emission;
  assert.equal(e.total, 100);
  assert.equal(e.minerPool, 41);
  assert.equal(e.validatorPool, 41);
  assert.equal(e.ownerPool, 18);
  assert.equal(e.minerPool + e.validatorPool + e.ownerPool, e.total);
  assert.equal(out.status, 'upgrade');
  const paid = Object.values(e.awards).reduce((a, b) => a + b, 0);
  assert.equal(paid + e.dust, e.minerPool);
});

test('share uses score*stake; worked numbers give 0.55 and 22 coins', () => {
  const s = quiet(fresh());
  s.elapsed = M.CONFIG.tempoSeconds - 0.01;
  s.miners[0].score = 10; s.miners[0].stake = 1.1; // 11
  s.miners[1].score = 5;  s.miners[1].stake = 1;   // 5
  s.miners[2].score = 5;  s.miners[2].stake = 0.8; // 4  => total 20
  const before = s.miners[0].coins;
  const out = M.step(s, {}, 0.05);
  assert.ok(Math.abs(out.emission.shares.player - 0.55) < 1e-12);
  assert.ok(Math.abs(out.emission.shares.rivalA - 0.25) < 1e-12);
  assert.ok(Math.abs(out.emission.shares.rivalB - 0.20) < 1e-12);
  assert.equal(out.miners[0].coins - before, Math.floor(41 * 0.55));
  assert.equal(out.miners[0].coins - before, 22);
});

test('pause freezes movement and tempo', () => {
  let s = fresh();
  s = M.pause(s);
  const x = s.miners[0].x;
  const el = s.elapsed;
  for (let i = 0; i < 10; i++) s = M.step(s, { x: 1, y: 1 }, 0.05);
  assert.equal(s.status, 'paused');
  assert.equal(s.miners[0].x, x);
  assert.equal(s.elapsed, el);
  assert.equal(M.resume(s).status, 'running');
});

test('restart returns a clean running state', () => {
  let s = fresh();
  s = M.step(s, { x: 1, y: 0 }, 0.05);
  s.miners[0].coins = 99;
  s.miners[0].score = 12;
  const r = M.restart(s);
  assert.equal(r.status, 'running');
  assert.equal(r.tempo, 1);
  assert.equal(r.elapsed, 0);
  assert.equal(r.miners[0].coins, 0);
  assert.equal(r.miners[0].score, 0);
  assert.equal(r.ore.length, 0);
  assert.equal(r.miners[0].x, s.config.minerStarts[0].x);
});

test('invalid dt or axes are rejected without mutating state', () => {
  const s = fresh();
  assert.strictEqual(M.step(s, { x: 2, y: 0 }, 0.01), s);
  assert.strictEqual(M.step(s, { x: NaN, y: 0 }, 0.01), s);
  assert.strictEqual(M.step(s, { x: 0, y: Infinity }, 0.01), s);
  assert.strictEqual(M.step(s, null, 0.01), s);
  assert.strictEqual(M.step(s, { x: 0, y: 0 }, 0.06), s);
  assert.strictEqual(M.step(s, { x: 0, y: 0 }, -0.01), s);
  assert.strictEqual(M.step(s, { x: 0, y: 0 }, 0), s);
  assert.equal(s.miners[0].x, s.config.minerStarts[0].x);
});

test('upgrade purchase spends coins and advances tempo with rival speedup', () => {
  const s = fresh();
  s.status = 'upgrade';
  s.miners[0].coins = 50;
  const speed = s.miners[0].speed;
  const rivalA = s.miners[1].speed;
  const rivalB = s.miners[2].speed;
  const cost = s.upgrade.costs.speed;
  const out = M.step(s, { choice: 'speed' }, 0.016);
  assert.equal(out.miners[0].coins, 50 - cost);
  assert.ok(out.miners[0].speed > speed);
  assert.equal(out.tempo, 2);
  assert.equal(out.status, 'running');
  assert.ok(Math.abs(out.miners[1].speed - rivalA * 1.07) < 1e-9);
  assert.ok(Math.abs(out.miners[2].speed - rivalB * 1.06) < 1e-9);
});

test('skip is free and also advances tempo', () => {
  const s = fresh();
  s.status = 'upgrade';
  s.miners[0].coins = 0;
  const out = M.step(s, { choice: 0 }, 0.016);
  assert.equal(out.tempo, 2);
  assert.equal(out.miners[0].coins, 0);
  assert.equal(out.status, 'running');
  assert.strictEqual(M.step(s, { choice: 9 }, 0.016), s);
});

test('reaching target 80 on current balance wins immediately at settlement', () => {
  const s = quiet(fresh());
  s.elapsed = M.CONFIG.tempoSeconds - 0.01;
  s.miners[0].coins = 80;
  const out = M.step(s, {}, 0.05);
  assert.equal(out.status, 'won');
  assert.equal(out.winner.id, 'player');
  assert.equal(out.winner.reason, 'coins');
});

test('serialize returns a detached JSON-safe snapshot', () => {
  const s = fresh();
  const snap = M.serialize(s);
  snap.miners[0].coins = 777;
  assert.notEqual(s.miners[0].coins, 777);
  assert.equal(typeof JSON.stringify(snap), 'string');
});

test('two rivals have distinct base speeds and compounding growth rates', () => {
  const s = M.create({ seed: 1 });
  assert.equal(s.miners[0].baseSpeed, 60);
  assert.equal(s.miners[1].baseSpeed, 43);
  assert.equal(s.miners[2].baseSpeed, 51);
  assert.equal(s.miners[1].speedup, 0.07);
  assert.equal(s.miners[2].speedup, 0.06);

  let out = s;
  out.status = 'upgrade';
  out = M.step(out, { choice: 0 }, 0.016); // -> T2
  out.status = 'upgrade';
  out = M.step(out, { choice: 0 }, 0.016); // -> T3
  assert.ok(Math.abs(out.miners[1].speed - 43 * 1.07 * 1.07) < 1e-9);
  assert.ok(Math.abs(out.miners[2].speed - 51 * 1.06 * 1.06) < 1e-9);
  assert.notEqual(out.miners[1].speed, out.miners[2].speed);
});

test('ore tier weights interpolate 55/30/15 at T1 to 25/50/25 at T6', () => {
  const w1 = M.CONFIG.oreWeightsForTempo(1);
  const w3 = M.CONFIG.oreWeightsForTempo(3);
  const w6 = M.CONFIG.oreWeightsForTempo(6);
  assert.ok(Math.abs(w1[0] - 0.55) < 1e-12 && Math.abs(w1[1] - 0.30) < 1e-12 && Math.abs(w1[2] - 0.15) < 1e-12);
  assert.ok(Math.abs(w3[0] - 0.43) < 1e-12 && Math.abs(w3[1] - 0.38) < 1e-12 && Math.abs(w3[2] - 0.19) < 1e-12);
  assert.ok(Math.abs(w6[0] - 0.25) < 1e-12 && Math.abs(w6[1] - 0.50) < 1e-12 && Math.abs(w6[2] - 0.25) < 1e-12);
  assert.ok(w1.every(function (v) { return v >= 0 && v <= 1; }));
  assert.ok(Math.abs(w3[0] + w3[1] + w3[2] - 1) < 1e-12);
});
