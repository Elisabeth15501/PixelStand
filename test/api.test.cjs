'use strict';

/* test/api.test.cjs — T15 超时回退 + api.js 取数契约（全离线：stub fetch）
 *
 * 覆盖：
 *   T15 注入永远挂起的 live fetch -> timeoutMs 后 abort -> 回退 fixture -> mode=fixture、stale=true
 *   live 成功（SN15 含尽力而为的 agent status；SN118 单端点）
 *   非 200 / live 失败 -> 回退 fixture 且 stale；live + fixture 均失败 -> reject
 *   fixture 模式失败 -> reject（不回退现场造数）；未知 source -> reject 且不发请求
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { ROOT, fixture } = require('./_util.cjs');
const api = require(path.join(ROOT, 'app', 'api.js'));
const { loadArenaSnapshot, fetchJsonWithTimeout, pickSubjectId, MANIFEST_URL, DEFAULT_TIMEOUT_MS } = api;

const MANIFEST = fixture('manifest.json');
const FILE = {
  'leaderboard.json': fixture('leaderboard.json'),
  'races-current.json': fixture('races-current.json'),
  'suites-current.json': fixture('suites-current.json'),
  'agent-status.json': fixture('agent-status.json'),
  'sn118-leaderboard.json': fixture('sn118-leaderboard.json')
};

function responseOf(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

/**
 * 可编程 stub fetch：
 *   liveHandler(url, init) -> undefined 表示用 fixtures 默认数据；'hang' 挂起并记录 signal；{status, body} 或 Error
 */
function makeFetch(liveHandler) {
  const calls = [];
  const signals = [];
  const fetchImpl = (url, init) => {
    calls.push({ url, init });
    if (init && init.signal) signals.push(init.signal);
    if (url === MANIFEST_URL) return Promise.resolve(responseOf(200, MANIFEST));
    if (url.startsWith('/fixtures/')) {
      const name = url.slice('/fixtures/'.length);
      if (name === 'missing.json') return Promise.resolve(responseOf(404, { error: 'not found' }));
      return Promise.resolve(responseOf(200, FILE[name]));
    }
    if (url.startsWith('/api/')) {
      const out = liveHandler ? liveHandler(url, init) : undefined;
      if (out === 'hang') return new Promise(() => {});
      if (out instanceof Error) return Promise.reject(out);
      if (out) return Promise.resolve(out);
      // 默认把 live 路径映射回 fixture 数据
      if (url === '/api/sn15/v1/public/leaderboard') return Promise.resolve(responseOf(200, FILE['leaderboard.json']));
      if (url === '/api/sn15/v1/public/races/current') return Promise.resolve(responseOf(200, FILE['races-current.json']));
      if (url === '/api/sn15/v1/public/suites/current') return Promise.resolve(responseOf(200, FILE['suites-current.json']));
      if (url.startsWith('/api/sn15/v1/public/agent-versions/') && url.endsWith('/status')) {
        return Promise.resolve(responseOf(200, FILE['agent-status.json']));
      }
      if (url === '/api/sn118/api/v1/public/leaderboard') return Promise.resolve(responseOf(200, FILE['sn118-leaderboard.json']));
    }
    return Promise.reject(new Error('unexpected url ' + url));
  };
  return { fetchImpl, calls, signals };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ========================================================================== */
/* T15 超时回退                                                               */
/* ========================================================================== */

test('T15 超时回退：挂起的 live fetch 在 timeoutMs 后 abort -> 回退 fixture 且 stale=true', async () => {
  const { fetchImpl, calls, signals } = makeFetch(() => 'hang');
  const t0 = Date.now();
  const snap = await loadArenaSnapshot('sn15', 'live', { fetchImpl, timeoutMs: 60, now: () => 'NOW-STUB' });
  const elapsed = Date.now() - t0;

  assert.equal(snap.source, 'sn15');
  assert.equal(snap.kind, 'arena');
  assert.equal(snap.mode, 'fixture', '回退后 mode 应为 fixture');
  assert.equal(snap.stale, true, '回退后必须标 stale=true');
  assert.equal(snap.capturedAt, MANIFEST.captured_at, 'capturedAt 应来自 manifest');
  assert.equal(snap.data.leaderboard.total, FILE['leaderboard.json'].total);
  assert.equal(snap.data.agentStatus.release_state, 'HIDDEN');
  assert.ok(
    snap.warnings.some((w) => /live failed/.test(w) && /timeout after 60ms/.test(w) && /fell back to fixture/.test(w)),
    `warnings 应说明 live 超时并回退：${JSON.stringify(snap.warnings)}`
  );

  // 超时由 AbortController 触发（signal.aborted=true），且不会拖到 5s 默认值
  assert.ok(signals.length >= 3, '应至少有 3 个 live 请求带 signal');
  assert.ok(signals.some((s) => s.aborted === true), '超时后应 abort 在途请求');
  assert.ok(elapsed < 2000, `应在 timeoutMs 量级返回（实际 ${elapsed}ms）`);

  // 所有请求均为相对路径 GET（经同源代理或静态 fixture）；无外部主机、无凭据
  for (const c of calls) {
    assert.ok(c.url.startsWith('/api/') || c.url.startsWith('/fixtures/'), `只应请求同源路径：${c.url}`);
    assert.equal(c.init.method, 'GET');
    assert.ok(!/authorization|token|key/i.test(JSON.stringify(Object.keys(c.init.headers || {}))));
  }
});

test('T15b 超时回退 SN118：单端点挂起 -> fixture 回退并标 stale', async () => {
  const { fetchImpl } = makeFetch(() => 'hang');
  const snap = await loadArenaSnapshot('sn118', 'live', { fetchImpl, timeoutMs: 50, now: () => 'NOW-STUB' });
  assert.equal(snap.source, 'sn118');
  assert.equal(snap.mode, 'fixture');
  assert.equal(snap.stale, true);
  assert.ok(snap.warnings.some((w) => /fell back to fixture/.test(w)));
  assert.equal(snap.data.raw.count, FILE['sn118-leaderboard.json'].count);
});

test('T15c live 返回非 200 也回退 fixture；live 与 fixture 均失败则 reject', async () => {
  const non200 = makeFetch(() => ({ status: 500, body: { error: 'upstream down' } }));
  const snap = await loadArenaSnapshot('sn118', 'live', { fetchImpl: non200.fetchImpl, timeoutMs: 100 });
  assert.equal(snap.mode, 'fixture');
  assert.equal(snap.stale, true);
  assert.ok(snap.warnings.some((w) => /HTTP 500/.test(w)));

  // 同时让 live 失败 + manifest 失败：整个加载 reject
  const broken = (url) => {
    if (url.startsWith('/fixtures/')) return Promise.resolve(responseOf(503, {}));
    return Promise.reject(new Error('ECONNREFUSED'));
  };
  await assert.rejects(
    () => loadArenaSnapshot('sn15', 'live', { fetchImpl: broken, timeoutMs: 100 }),
    /live and fixture both failed/
  );

  // 显式 fixture 模式失败直接 reject（不伪造数据）
  await assert.rejects(() => loadArenaSnapshot('sn15', 'fixture', { fetchImpl: broken, timeoutMs: 100 }), /HTTP 503/);

  // 未知 source：不发请求、直接 reject
  let called = 0;
  await assert.rejects(
    () => loadArenaSnapshot('sn51', 'fixture', { fetchImpl: () => { called++; return Promise.resolve(responseOf(200, {})); } }),
    /unknown source/
  );
  assert.equal(called, 0);
});

/* ========================================================================== */
/* fixture / live 正常路径                                                     */
/* ========================================================================== */

test('api fixture：SN15 取 4 份 + manifest；SN118 取 1 份 + manifest（离线）', async () => {
  const { fetchImpl, calls } = makeFetch();
  const sn15 = await loadArenaSnapshot('sn15', 'fixture', { fetchImpl, timeoutMs: 100 });
  assert.equal(sn15.mode, 'fixture');
  assert.equal(sn15.stale, false);
  assert.equal(sn15.kind, 'arena');
  assert.deepStrictEqual(Object.keys(sn15.data).sort(), ['agentStatus', 'leaderboard', 'raceCurrent', 'suiteCurrent']);
  assert.deepStrictEqual(sn15.warnings, []);
  assert.deepStrictEqual(calls.map((c) => c.url).sort(), [
    '/fixtures/agent-status.json',
    '/fixtures/leaderboard.json',
    '/fixtures/manifest.json',
    '/fixtures/races-current.json',
    '/fixtures/suites-current.json'
  ]);

  const c2 = makeFetch();
  const sn118 = await loadArenaSnapshot('sn118', 'fixture', { fetchImpl: c2.fetchImpl, timeoutMs: 100 });
  assert.equal(sn118.stale, false);
  assert.deepStrictEqual(Object.keys(sn118.data), ['raw']);
  assert.deepStrictEqual(c2.calls.map((c) => c.url).sort(), ['/fixtures/manifest.json', '/fixtures/sn118-leaderboard.json']);
});

test('api live：SN15 走代理并尽力取 subject agent status；status 失败只加 warning 不影响主数据', async () => {
  const ok = makeFetch();
  const snap = await loadArenaSnapshot('sn15', 'live', { fetchImpl: ok.fetchImpl, timeoutMs: 100, now: () => 'NOW-STUB' });
  assert.equal(snap.mode, 'live');
  assert.equal(snap.stale, false);
  assert.equal(snap.capturedAt, 'NOW-STUB');
  assert.equal(snap.data.agentStatus.release_state, 'HIDDEN');
  const statusCall = ok.calls.find((c) => c.url.endsWith('/status'));
  assert.ok(statusCall, '应请求 subject agent 的 status');
  const subjectId = pickSubjectId(FILE['leaderboard.json']);
  assert.equal(statusCall.url, '/api/sn15/v1/public/agent-versions/' + encodeURIComponent(subjectId) + '/status');
  assert.equal(ok.calls.length, 4, 'leaderboard + races/current + suites/current + status');
  assert.deepStrictEqual(snap.warnings, []);

  // status 端点 404：主数据仍成功，仅产生 warning 且 agentStatus=null
  const noStatus = makeFetch((url) => (url.endsWith('/status') ? { status: 404, body: {} } : undefined));
  const snap2 = await loadArenaSnapshot('sn15', 'live', { fetchImpl: noStatus.fetchImpl, timeoutMs: 100, now: () => 'NOW-STUB' });
  assert.equal(snap2.mode, 'live');
  assert.equal(snap2.stale, false);
  assert.equal(snap2.data.agentStatus, null);
  assert.ok(snap2.warnings.some((w) => /live agent-status unavailable: HTTP 404/.test(w)));

  // SN118 live：只请求单个代理端点
  const c118 = makeFetch();
  const s118 = await loadArenaSnapshot('sn118', 'live', { fetchImpl: c118.fetchImpl, timeoutMs: 100, now: () => 'NOW-STUB' });
  assert.equal(s118.mode, 'live');
  assert.equal(s118.stale, false);
  assert.deepStrictEqual(c118.calls.map((c) => c.url), ['/api/sn118/api/v1/public/leaderboard']);
});

test('api 工具：fetchJsonWithTimeout 超时 reject；pickSubjectId 选取规则；常量', async () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 5000);
  assert.equal(MANIFEST_URL, '/fixtures/manifest.json');

  // 挂起 fetch：即使不理会 AbortSignal，也会在 timeoutMs 后 reject 且 signal.aborted
  let seenSignal = null;
  const hang = (url, init) => {
    seenSignal = init.signal;
    return new Promise(() => {});
  };
  await assert.rejects(() => fetchJsonWithTimeout(hang, '/slow', 30), /timeout after 30ms: \/slow/);
  assert.ok(seenSignal && seenSignal.aborted === true, '超时应 abort 传入的 signal');

  // 正常 JSON
  const body = await fetchJsonWithTimeout(async () => responseOf(200, { a: 1 }), '/ok', 100);
  assert.deepStrictEqual(body, { a: 1 });

  // 非 2xx 与非法响应
  await assert.rejects(() => fetchJsonWithTimeout(async () => responseOf(502, {}), '/bad', 100), /HTTP 502/);
  await assert.rejects(() => fetchJsonWithTimeout(async () => null, '/null', 100), /invalid response/);

  // pickSubjectId：is_current_top 优先于 rank 1；再退 rank1；再退首条；空为 null
  assert.equal(pickSubjectId({ entries: [{ agent_version_id: 'a', rank: 1 }, { agent_version_id: 'b', rank: 2, is_current_top: true }] }), 'b');
  assert.equal(pickSubjectId({ entries: [{ agent_version_id: 'a', rank: 3 }, { agent_version_id: 'b', rank: 1 }] }), 'b');
  assert.equal(pickSubjectId({ entries: [{ agent_version_id: 'x', rank: null }, { agent_version_id: 'y', rank: null }] }), 'x');
  assert.equal(pickSubjectId({ entries: [] }), null);
  assert.equal(pickSubjectId(null), null);
  assert.equal(pickSubjectId(FILE['leaderboard.json']), '06b2392a-82ed-7776-8000-750caa11de7c');
});

test('api 不触网兜底：超过 timeouts 的挂起 fixture 读取同样会被拒绝而不永不返回', async () => {
  const hangFetch = () => new Promise(() => {});
  const t0 = Date.now();
  await assert.rejects(() => loadArenaSnapshot('sn118', 'fixture', { fetchImpl: hangFetch, timeoutMs: 40 }), /timeout after 40ms/);
  assert.ok(Date.now() - t0 < 1500);
  await delay(5);
});
