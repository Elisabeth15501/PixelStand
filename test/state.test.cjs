'use strict';

/* test/state.test.cjs — T16 轮询失败保持 / 连接状态机（state.js reducer）
 *
 * 规则（M1 §3.5）：
 *   BOOT -> LOAD_OK(live) = LIVE；LOAD_OK(fixture) = FIXTURE；LOAD_STALE = STALE（mode=fixture，lastGoodAt 不变）
 *   LIVE 轮询失败 POLL_FAIL -> STALE（保留 lastGoodAt）；再失败仍 STALE；恢复用 LOAD_OK -> LIVE
 *   FIXTURE / ERROR 时 POLL_FAIL 不改变状态
 *   RETRY -> BOOT（error 清空）；未知事件原样；不修改入参、不抛异常
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT } = require('./_util.cjs');

const stateApi = require(path.join(ROOT, 'app', 'state.js'));
const { createState, reduce, isPolling, connectionTone, POLL_INTERVAL_MS, TIMEOUT_MS, SOURCES } = stateApi;

test('T16 轮询失败保持：先成功再连续失败 → STALE，lastGoodAt 保留，不抛异常', () => {
  // 1) BOOT
  let s = createState();
  assert.equal(s.connection, 'BOOT');
  assert.equal(s.mode, 'live');
  assert.equal(s.source, 'sn15');
  assert.equal(isPolling(s), false);
  const bootSnapshot = JSON.stringify(s);

  // 2) 首屏 live 成功 -> LIVE
  const t1 = '2026-12-20T01:00:00.000Z';
  const sLive = reduce(s, { type: 'LOAD_OK', requestedMode: 'live', at: t1 });
  assert.equal(sLive.connection, 'LIVE');
  assert.equal(sLive.mode, 'live');
  assert.equal(sLive.lastGoodAt, t1);
  assert.equal(sLive.error, null);
  assert.equal(isPolling(sLive), true);
  assert.equal(JSON.stringify(s), bootSnapshot, 'reduce 不得修改入参');

  // 3) 第一次轮询失败 -> STALE，保留 lastGoodAt 与 source
  const sFail1 = reduce(sLive, { type: 'POLL_FAIL', error: new Error('timeout after 5000ms') });
  assert.equal(sFail1.connection, 'STALE');
  assert.equal(sFail1.mode, 'live', '轮询失败不改变用户请求的模式');
  assert.equal(sFail1.lastGoodAt, t1, 'lastGoodAt 必须保留');
  assert.equal(sFail1.source, 'sn15');
  assert.match(sFail1.error, /timeout after 5000ms/);
  assert.equal(isPolling(sFail1), false, 'STALE 不再按 LIVE 轮询，但 UI 可保留自动恢复定时器');

  // 4) 连续失败仍 STALE，lastGoodAt 不变，error 更新
  const sFail2 = reduce(sFail1, { type: 'POLL_FAIL', error: '502 bad gateway' });
  assert.equal(sFail2.connection, 'STALE');
  assert.equal(sFail2.lastGoodAt, t1);
  assert.equal(sFail2.error, '502 bad gateway');
  assert.equal(sFail1.connection, 'STALE', '入参不可变');

  // 5) 恢复成功 -> LIVE，lastGoodAt 更新
  const t2 = '2026-12-20T01:01:00.000Z';
  const sRecovered = reduce(sFail2, { type: 'LOAD_OK', requestedMode: 'live', at: t2 });
  assert.equal(sRecovered.connection, 'LIVE');
  assert.equal(sRecovered.lastGoodAt, t2);
  assert.equal(sRecovered.error, null);

  // 全程不抛异常
  assert.doesNotThrow(() => reduce(sRecovered, { type: 'POLL_FAIL' }));
  assert.doesNotThrow(() => reduce(null, { type: 'POLL_FAIL' }));
  assert.doesNotThrow(() => reduce(sRecovered, null));
});

test('T16b 首屏 live 失败回退 fixture：LOAD_STALE -> STALE，mode=fixture，lastGoodAt 不写入', () => {
  const s = createState({ mode: 'live' });
  const sStale = reduce(s, { type: 'LOAD_STALE', error: 'live failed → fell back to fixture', at: '2026-12-20T01:00:00.000Z' });
  assert.equal(sStale.connection, 'STALE');
  assert.equal(sStale.mode, 'fixture');
  assert.equal(sStale.lastGoodAt, null, 'fixture 回退不算 live 成功，不得写入 lastGoodAt');
  assert.match(sStale.error, /fell back to fixture/);

  // STALE 之后的 poll 失败仍 STALE 且 lastGoodAt 不变
  const again = reduce(sStale, { type: 'POLL_FAIL', error: 'still down' });
  assert.equal(again.connection, 'STALE');
  assert.equal(again.lastGoodAt, null);

  // 之后 live 恢复：LOAD_OK(live) -> LIVE 并写 lastGoodAt
  const live = reduce(again, { type: 'LOAD_OK', requestedMode: 'live', at: '2026-12-20T01:02:00.000Z' });
  assert.equal(live.connection, 'LIVE');
  assert.equal(live.mode, 'live');
  assert.equal(live.lastGoodAt, '2026-12-20T01:02:00.000Z');
});

test('T16c FIXTURE / ERROR 不轮询：POLL_FAIL 不改变状态；RETRY 回 BOOT 并清空 error', () => {
  const sFix = reduce(createState(), { type: 'LOAD_OK', requestedMode: 'fixture', at: '2026-12-20T01:00:00.000Z' });
  assert.equal(sFix.connection, 'FIXTURE');
  assert.equal(sFix.mode, 'fixture');
  assert.equal(isPolling(sFix), false, 'FIXTURE 不轮询');
  assert.deepStrictEqual(reduce(sFix, { type: 'POLL_FAIL', error: 'x' }), sFix, 'FIXTURE 下 POLL_FAIL 应原样返回');

  const sErr = reduce(createState(), { type: 'LOAD_ERROR', error: new Error('boom') });
  assert.equal(sErr.connection, 'ERROR');
  assert.equal(sErr.error, 'boom');
  assert.equal(isPolling(sErr), false);
  assert.deepStrictEqual(reduce(sErr, { type: 'POLL_FAIL', error: 'x' }), sErr, 'ERROR 下 POLL_FAIL 应原样返回');

  const sRetry = reduce(sErr, { type: 'RETRY' });
  assert.equal(sRetry.connection, 'BOOT');
  assert.equal(sRetry.error, null);
  assert.equal(sRetry.lastGoodAt, sErr.lastGoodAt);

  // 显式 fixture 模式成功也不应被视为 LIVE
  assert.equal(reduce(sRetry, { type: 'LOAD_OK', requestedMode: 'fixture', at: 't' }).connection, 'FIXTURE');
});

test('T16d 切换舞台 / 模式 / 选中项：SET_SOURCE 重置连接与选中项；SELECT_AGENT 可清空', () => {
  let s = reduce(createState(), { type: 'LOAD_OK', requestedMode: 'live', at: 't1' });
  s = reduce(s, { type: 'SELECT_AGENT', id: 'agent-a' });
  assert.equal(s.selectedAgentId, 'agent-a');
  assert.equal(s.panel, 'agent');
  s = reduce(s, { type: 'SELECT_AGENT', id: null });
  assert.equal(s.selectedAgentId, null);
  assert.equal(s.panel, 'overview');

  const switched = reduce(reduce(s, { type: 'SELECT_AGENT', id: 'agent-a' }), { type: 'SET_SOURCE', source: 'sn118' });
  assert.equal(switched.source, 'sn118');
  assert.equal(switched.selectedAgentId, null, '切舞台清空选中');
  assert.equal(switched.panel, 'overview');
  assert.equal(switched.connection, 'BOOT');
  assert.equal(switched.error, null);

  const badSource = reduce(switched, { type: 'SET_SOURCE', source: 'sn51' });
  assert.equal(badSource.source, 'sn15', '未实现的舞台不得进入（Day 3 仅 sn15/sn118）');
  assert.deepStrictEqual(SOURCES, ['sn15', 'sn118']);

  const m = reduce(switched, { type: 'SET_MODE', mode: 'fixture' });
  assert.equal(m.mode, 'fixture');
  assert.equal(reduce(m, { type: 'SET_MODE', mode: 'live' }).mode, 'live');
  assert.equal(reduce(m, { type: 'SET_MODE', mode: 'weird' }).mode, 'live', '非法模式回退 live');
});

test('T16e 常量与辅助：轮询间隔 60s、取数超时 5s、色调映射、未知事件 no-op', () => {
  assert.equal(POLL_INTERVAL_MS, 60000);
  assert.equal(TIMEOUT_MS, 5000);
  assert.equal(connectionTone('LIVE'), 'good');
  assert.equal(connectionTone('FIXTURE'), 'violet');
  assert.equal(connectionTone('STALE'), 'warn');
  assert.equal(connectionTone('ERROR'), 'red');
  assert.equal(connectionTone('BOOT'), 'dim');
  assert.equal(connectionTone('nonsense'), 'dim');

  const s = createState({ source: 'mystery', mode: 'weird', connection: 'LIVE' });
  assert.equal(s.source, 'sn15', '未知 source 启动时归一为 sn15');
  assert.equal(s.mode, 'live', '未知 mode 启动时归一为 live');

  const before = createState({ connection: 'LIVE' });
  const after = reduce(before, { type: 'NOT_A_REAL_EVENT', payload: 1 });
  assert.deepStrictEqual(after, before);
  assert.notEqual(after, before, '应返回新对象');
});
