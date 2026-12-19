'use strict';

/* test/adapter.test.cjs — adapter 契约测试：SN15 T02–T10 + SN118 T21–T28（含 golden）
 *
 * 全部离线、fixtures 驱动；失败断言带「字段路径 / 期望 / 实际」。
 * SN15 六条规则（M1 §3.4）：phase 推导 / champion 仅 is_current_top / banned 优先 /
 *   null 不变 0 / isSealed 仅 HIDDEN 且时间原样 / 缺字段记 warnings 不抛错。
 * SN118 映射（M2 §4.4）：rank 可空不重排 / official_composite 主分 / composite 仅溯源 /
 *   effective_composite null 不变 0 / 冠军 = emissions.champion_agent_id、受益者 = recipients 原样 /
 *   不适用 -> capabilities=false。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  ROOT,
  fixture,
  golden,
  clone,
  getPath,
  expectField,
  expectDeep,
  loadSN15Inputs,
  loadSN118Raw
} = require('./_util.cjs');

const ADAPTER_PATH = path.join(ROOT, 'app', 'adapter.js');
const adapter = require(ADAPTER_PATH);
const { normalizeSN15, normalizeSN118, normalize, formatScore } = adapter;

const OPTS_BASE = { mode: 'fixture', stale: false, capturedAt: 'TEST-CAPTURED-AT' };

function runSN15(inputs, opts) {
  return normalizeSN15(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, inputs.agentStatus, {
    ...OPTS_BASE,
    ...opts
  });
}

function runSN118(raw, opts) {
  return normalizeSN118(raw, { ...OPTS_BASE, ...opts });
}

function rankSeq(n) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(i);
  return out;
}

/* ========================================================================== */
/* SN15：T02–T10                                                              */
/* ========================================================================== */

test('T02 leaderboard 归一化：world 数值、agents 数量 = 快照行数、字段齐全', () => {
  const inputs = loadSN15Inputs();
  const lb = inputs.leaderboard;
  const race = inputs.raceCurrent.race;
  const state = runSN15(inputs);

  expectField(state, 'meta.sourceId', 'sn15', 'state');
  expectField(state, 'meta.suiteName', lb.suite.benchmark_name, 'state');
  expectField(state, 'meta.benchmarkNumber', lb.suite.benchmark_number, 'state');
  expectField(state, 'meta.contractVersion', lb.suite.environment.contract_version, 'state');
  expectField(state, 'meta.runtimeVersion', lb.suite.environment.runtime_version, 'state');
  expectField(state, 'meta.capturedAt', OPTS_BASE.capturedAt, 'state');

  for (const [p, expected] of [
    ['world.total', lb.total],
    ['world.uniqueMiners', lb.unique_miners],
    ['world.submitted24h', lb.agents_submitted_24h],
    ['world.challengeThreshold', lb.challenge_threshold]
  ]) {
    assert.equal(typeof getPath(state, p), 'number', `${p} 应为数值（实际 ${JSON.stringify(getPath(state, p))}）`);
    expectField(state, p, expected, 'state');
  }

  expectField(state, 'agents.length', 100, 'state');
  expectField(state, 'agents.length', lb.entries.length, 'state');
  expectDeep(state.capabilities, { phase: true, ban: true, seal: true, qualify: true }, 'capabilities');

  // 每个 agent 的契约字段齐全且类型正确
  state.agents.forEach((a, i) => {
    for (const k of [
      'id', 'name', 'rank', 'version', 'finalScore', 'raceScore', 'role',
      'isCurrentTop', 'isActiveQualifier', 'isSealed', 'codeAvailableAt'
    ]) {
      assert.ok(k in a, `agents[${i}] (${a.name}) 缺少字段 ${k}`);
    }
    assert.ok(['champion', 'banned', 'discarded', 'qualifier', 'contender'].includes(a.role), `agents[${i}].role=${a.role} 非法`);
  });

  // race 字段取自 races/current（原样）
  expectField(state, 'race.raceNumber', race.race_number, 'state');
  expectField(state, 'race.status', race.status, 'state');
  expectField(state, 'race.closesAt', race.qualifying_closes_at, 'state');
  expectField(state, 'race.qualifierCount', race.qualifier_count, 'state');
  expectField(state, 'race.scoredCount', race.scored_count, 'state');
  expectField(state, 'race.qualifyingThreshold', race.qualifying_threshold, 'state');

  // 干净快照不应产生 warning
  expectDeep(state.meta.warnings, [], 'meta.warnings（干净快照）');

  // normalize 必须是 normalizeSN15 的别名：同输入同输出
  const viaAlias = normalize(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, inputs.agentStatus, OPTS_BASE);
  expectDeep(viaAlias, state, 'normalize 与 normalizeSN15 输出');
  assert.equal(normalize, normalizeSN15, 'normalize 应为 normalizeSN15 的别名');
});

test('T03 空值不转 0：final_score / race_score 为 null 时保持 null，formatScore(null) === "—"', () => {
  const inputs = loadSN15Inputs();
  inputs.leaderboard.entries[0].final_score = null;
  inputs.leaderboard.entries[1].race_score = null;
  const state = runSN15(inputs);

  expectField(state, 'agents[0].finalScore', null, 'state');
  assert.notStrictEqual(state.agents[0].finalScore, 0, 'agents[0].finalScore 不得被转成 0');
  expectField(state, 'agents[1].raceScore', null, 'state');
  assert.notStrictEqual(state.agents[1].raceScore, 0, 'agents[1].raceScore 不得被转成 0');

  // JSON round-trip 后仍是 null（没有被序列化成 0 / 空串）
  const round = JSON.parse(JSON.stringify(state));
  expectField(round, 'agents[0].finalScore', null, 'round-trip');

  // 展示层：null / undefined -> "—"；0 是合法数字，照常显示
  expectDeep(formatScore(null), '—', 'formatScore(null)');
  expectDeep(formatScore(undefined), '—', 'formatScore(undefined)');
  expectDeep(formatScore(NaN), '—', 'formatScore(NaN)');
  expectDeep(formatScore(0), '0', 'formatScore(0)');
  expectDeep(formatScore(0.5), '0.5', 'formatScore(0.5)');
});

test('T04 冠军判定：仅 is_current_top === true 者为 champion；无则 champion=null + championOnPage=false', () => {
  // 没有任何 is_current_top -> 无冠军（即使 rank 1 存在）
  const inputs = loadSN15Inputs();
  inputs.leaderboard.entries.forEach((e) => {
    e.is_current_top = false;
  });
  let state = runSN15(inputs);
  expectField(state, 'champion', null, 'state');
  expectField(state, 'championOnPage', false, 'state');

  // 指定第 4 条为 champion
  const target = inputs.leaderboard.entries[3];
  target.is_current_top = true;
  target.is_miner_banned = false;
  target.is_discarded = false;
  state = runSN15(inputs);
  expectField(state, 'champion.id', target.agent_version_id, 'state');
  expectField(state, 'champion.name', target.agent_name, 'state');
  expectField(state, 'champion.rank', target.rank, 'state');
  expectField(state, 'championOnPage', true, 'state');
  expectField(state, 'agents[3].role', 'champion', 'state');
  assert.notStrictEqual(state.champion.id, inputs.leaderboard.entries[0].agent_version_id, 'rank 1 不应被推断为 champion');

  // 实际快照：champion 必须等于快照里第一条 is_current_top===true（且未被 ban/discard）的行；没有则为 null
  const raw = loadSN15Inputs();
  const fx = runSN15(raw);
  const topEntry = raw.leaderboard.entries.find(
    (e) => e.is_current_top === true && e.is_miner_banned !== true && e.is_discarded !== true
  );
  if (topEntry) {
    expectField(fx, 'champion.id', topEntry.agent_version_id, '快照 state');
    expectField(fx, 'championOnPage', true, '快照 state');
  } else {
    expectField(fx, 'champion', null, '快照 state');
    expectField(fx, 'championOnPage', false, '快照 state');
  }
});

test('T05 rank1 被封禁：role=banned，不产生 champion', () => {
  const inputs = loadSN15Inputs();
  inputs.leaderboard.entries.forEach((e) => {
    e.is_current_top = false;
  });
  const e0 = inputs.leaderboard.entries[0];
  e0.is_miner_banned = true;
  e0.is_current_top = false;
  const state = runSN15(inputs);

  expectField(state, 'agents[0].rank', 1, 'state');
  expectField(state, 'agents[0].role', 'banned', 'state');
  expectField(state, 'agents[0].isCurrentTop', false, 'state');
  expectField(state, 'champion', null, 'state');
  expectField(state, 'championOnPage', false, 'state');
  assert.notStrictEqual(state.champion && state.champion.id, e0.agent_version_id, 'rank 1 不得成为 champion');
});

test('T06 双重标记：is_current_top=true 且 is_miner_banned=true -> role=banned，isCurrentTop 保留，champion=null', () => {
  const inputs = loadSN15Inputs();
  inputs.leaderboard.entries.forEach((e) => {
    e.is_current_top = false;
  });
  const e0 = inputs.leaderboard.entries[0];
  e0.is_current_top = true;
  e0.is_miner_banned = true;
  e0.is_discarded = false;
  const state = runSN15(inputs);

  expectField(state, 'agents[0].role', 'banned', 'state');
  expectField(state, 'agents[0].isCurrentTop', true, 'state');
  expectField(state, 'agents[0].isBanned', true, 'state');
  expectField(state, 'champion', null, 'state（banned 优先于 champion）');
  expectField(state, 'championOnPage', false, 'state');
});

test('T07 phase 推导：QUALIFYING_OPEN -> qualifying；started -> racing；completed -> completed；未知 -> unknown 且 status 原样', () => {
  const cases = [
    { patch: { status: 'QUALIFYING_OPEN', race_started_at: null, race_completed_at: null }, phase: 'qualifying', status: 'QUALIFYING_OPEN' },
    { patch: { status: 'RACE_RUNNING', race_started_at: '2026-12-19T19:00:00', race_completed_at: null }, phase: 'racing', status: 'RACE_RUNNING' },
    { patch: { status: 'RACE_DONE', race_started_at: '2026-12-19T19:00:00', race_completed_at: '2026-12-19T20:00:00' }, phase: 'completed', status: 'RACE_DONE' },
    { patch: { status: 'RACE_DONE', race_started_at: null, race_completed_at: '2026-12-19T20:00:00' }, phase: 'completed', status: 'RACE_DONE' },
    { patch: { status: 'SOMETHING_NEW', race_started_at: null, race_completed_at: null }, phase: 'unknown', status: 'SOMETHING_NEW' },
    { patch: { status: null, race_started_at: null, race_completed_at: null }, phase: 'unknown', status: null }
  ];
  for (const c of cases) {
    const inputs = loadSN15Inputs();
    Object.assign(inputs.raceCurrent.race, c.patch);
    const state = runSN15(inputs);
    const label = `status=${JSON.stringify(c.patch.status)} started=${JSON.stringify(c.patch.race_started_at)} completed=${JSON.stringify(c.patch.race_completed_at)}`;
    expectField(state, 'race.phase', c.phase, label);
    expectField(state, 'race.status', c.status, label);
  }

  // 直接校验规则函数
  assert.equal(adapter.derivePhase('QUALIFYING_OPEN', 'x', 'y'), 'qualifying', 'QUALIFYING_OPEN 优先');
  assert.equal(adapter.derivePhase('X', null, null), 'unknown');
  assert.equal(adapter.derivePhase('X', 'a', null), 'racing');
  assert.equal(adapter.derivePhase('X', null, 'b'), 'completed');
  assert.equal(adapter.derivePhase(undefined, undefined, undefined), 'unknown');

  // 快照本身：phase 必须与按规则的独立推导一致
  const raw = loadSN15Inputs();
  const r = raw.raceCurrent.race;
  const expectedPhase =
    r.status === 'QUALIFYING_OPEN'
      ? 'qualifying'
      : r.race_completed_at !== null
        ? 'completed'
        : r.race_started_at !== null
          ? 'racing'
          : 'unknown';
  expectField(runSN15(raw), 'race.phase', expectedPhase, '快照 state');
});

test('T08 封存状态：release_state === "HIDDEN" -> isSealed=true；codeAvailableAt 原样字符串不换算时区', () => {
  const inputs = loadSN15Inputs();
  const st = inputs.agentStatus;
  const idx = inputs.leaderboard.entries.findIndex((e) => e.agent_version_id === st.agent_version_id);
  assert.ok(idx >= 0, 'fixture 的 agent-status.json 对应 agent 应在 leaderboard 中');

  const state = runSN15(inputs);
  const expectedSealed = st.release_state === 'HIDDEN';
  expectField(state, `agents[${idx}].isSealed`, expectedSealed, `agent ${st.agent_name} (release_state=${st.release_state})`);
  expectField(state, `agents[${idx}].codeAvailableAt`, st.code_available_at, `agent ${st.agent_name}`);
  if (typeof st.code_available_at === 'string') {
    assert.equal(state.agents[idx].codeAvailableAt, st.code_available_at, '时间字符串必须逐字符原样（不转本地时区、不改后缀）');
    assert.ok(!state.agents[idx].codeAvailableAt.includes('GMT'), '不得被 Date 转成本地时间字符串');
  }

  // 没有 status 的 agent：isSealed=false，codeAvailableAt=null（不推断）
  const other = state.agents.find((a) => a.id !== st.agent_version_id);
  assert.ok(other, '应存在其他 agent');
  expectField(other, 'isSealed', false, `agent ${other.name}（无 status）`);
  expectField(other, 'codeAvailableAt', null, `agent ${other.name}（无 status）`);

  // 合成：非 HIDDEN -> false；HIDDEN 但无时间 -> null
  const inp2 = loadSN15Inputs();
  inp2.agentStatus.release_state = 'VISIBLE';
  expectField(runSN15(inp2), `agents[${idx}].isSealed`, false, 'release_state=VISIBLE');

  const inp3 = loadSN15Inputs();
  inp3.agentStatus.release_state = 'HIDDEN';
  inp3.agentStatus.code_available_at = null;
  const s3 = runSN15(inp3);
  expectField(s3, `agents[${idx}].isSealed`, true, 'HIDDEN + code_available_at=null');
  expectField(s3, `agents[${idx}].codeAvailableAt`, null, 'HIDDEN + code_available_at=null');

  // agentStatusById 也接受映射与数组形态
  const byMap = normalizeSN15(
    inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent,
    { [st.agent_version_id]: st }, OPTS_BASE
  );
  expectField(byMap, `agents[${idx}].isSealed`, expectedSealed, 'status 以映射传入');
  const byArr = normalizeSN15(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, [st], OPTS_BASE);
  expectField(byArr, `agents[${idx}].isSealed`, expectedSealed, 'status 以数组传入');
});

test('T09 缺字段容错：top-level 缺字段与显式 null 分开处理，记 warnings 不抛错', () => {
  const inputs = loadSN15Inputs();
  delete inputs.leaderboard.unique_miners;
  delete inputs.leaderboard.entries[0].window;
  let state;
  assert.doesNotThrow(() => {
    state = runSN15(inputs);
  }, '缺 unique_miners / entry 缺 window 不应抛错');

  expectField(state, 'world.uniqueMiners', null, '缺字段 state');
  assert.ok(
    state.meta.warnings.some((w) => w.includes('unique_miners')),
    `warnings 应记录 unique_miners 缺失；实际 ${JSON.stringify(state.meta.warnings)}`
  );
  expectField(state, 'agents.length', inputs.leaderboard.entries.length, 'entries 数量不因缺 window 改变');

  // 显式 null 不记 missing warning
  const inpNull = loadSN15Inputs();
  inpNull.leaderboard.unique_miners = null;
  const sNull = runSN15(inpNull);
  expectField(sNull, 'world.uniqueMiners', null, '显式 null');
  assert.ok(
    !sNull.meta.warnings.some((w) => w.includes('unique_miners')),
    `显式 null 不应产生 missing warning；实际 ${JSON.stringify(sNull.meta.warnings)}`
  );

  // 整块缺失（空对象）也不抛错，warnings 非空，默认值明确
  let sEmpty;
  assert.doesNotThrow(() => {
    sEmpty = normalizeSN15({}, {}, {}, null, {});
  }, '空输入不应抛错');
  expectField(sEmpty, 'agents', [], '空输入');
  expectField(sEmpty, 'world.total', null, '空输入');
  expectField(sEmpty, 'race.phase', 'unknown', '空输入');
  expectField(sEmpty, 'champion', null, '空输入');
  assert.ok(sEmpty.meta.warnings.length > 0, '空输入应记录 warnings');
  expectDeep(sEmpty.meta.mode, 'fixture', 'options 缺省时 mode=fixture');

  // entry 缺 agent_version_id：跳过并记 warning，不抛错
  const inpBad = loadSN15Inputs();
  delete inpBad.leaderboard.entries[0].agent_version_id;
  const sBad = runSN15(inpBad);
  expectField(sBad, 'agents.length', inpBad.leaderboard.entries.length - 1, '缺 id 的 entry 被跳过');
  assert.ok(sBad.meta.warnings.some((w) => w.includes('agent_version_id')), 'warnings 应记录 agent_version_id 缺失');
});

test('T10 未知字段容忍：注入额外字段不改变输出', () => {
  const base = runSN15(loadSN15Inputs());
  const inputs = loadSN15Inputs();
  inputs.leaderboard.foo = 'bar';
  inputs.leaderboard.entries[0].foo = { nested: true };
  inputs.leaderboard.entries[0].future_metric = 123;
  inputs.raceCurrent.bar = 1;
  inputs.raceCurrent.race.baz = 'x';
  inputs.agentStatus.qux = 'y';
  const state = runSN15(inputs);
  expectDeep(state, base, '含未知字段的输出');
});

/* ========================================================================== */
/* SN118（Ditto）：T21–T28                                                    */
/* ========================================================================== */

test('T21 SN118 归一化基线：行数=快照、rank 非空 1..13、冠军=champion_agent_id、recipients 5 条原样', () => {
  const raw = loadSN118Raw();
  const state = runSN118(raw);

  expectField(state, 'meta.sourceId', 'sn118', 'state');
  expectField(state, 'meta.upstreamGeneratedAt', raw.generated_at, 'state');
  expectField(state, 'agents.length', raw.entries.length, 'state');
  expectField(state, 'agents.length', 25, '快照行数（contract）');

  const ranked = state.agents.filter((a) => a.rank !== null);
  expectField({ v: ranked.length }, 'v', 13, 'rank 非空行数（快照）');
  expectDeep(ranked.map((a) => a.rank), rankSeq(13), 'ranked 的 rank 序列应为 1..13');

  expectField(state, 'champion.id', raw.emissions.champion_agent_id, 'state');
  expectField(state, 'champion.name', 'quartz-47', 'state（快照冠军名）');
  expectField(state, 'championOnPage', true, 'state');
  expectField(state, 'champion.rank', 1, 'state');

  expectField(state, 'beneficiaries.length', 5, 'state');
  const expectedBeneficiaries = raw.emissions.recipients.map((r) => ({
    agentId: r.agent_id,
    role: r.role,
    share: r.share_of_miner_pool,
    rawRank: r.raw_rank
  }));
  expectDeep(state.beneficiaries, expectedBeneficiaries, 'beneficiaries（recipients 原样）');

  expectDeep(state.meta.warnings, [], 'meta.warnings（干净快照）');
  expectDeep(state.capabilities, { phase: false, ban: false, seal: false, qualify: false }, 'capabilities');
  expectField(state, 'race.phase', 'not_applicable', 'state');
});

test('T22 SN118 名次不重排：未定稿行（rank:null）即使分数高于第 1 也不进名次序列', () => {
  const raw = loadSN118Raw();
  const state = runSN118(raw);
  const rank1 = raw.entries.find((e) => e.rank === 1);
  assert.ok(rank1, '快照应有 rank=1 的行');

  const higherUnranked = raw.entries.filter(
    (e) => (e.rank === null || e.rank === undefined) && e.official_composite > rank1.official_composite
  );
  assert.ok(
    higherUnranked.length > 0,
    `快照应存在 rank=null 且 official_composite 高于第 1 的行（实际 ${higherUnranked.length} 行）`
  );

  // 若把全部行按分数重排，榜首一定不是官方 rank 1 —— 证明本地重排会算错
  const bestAll = [...raw.entries].sort((a, b) => b.official_composite - a.official_composite)[0];
  assert.notStrictEqual(bestAll.agent_id, rank1.agent_id, '按分数重排的榜首应与官方 rank 1 不同');
  assert.equal(bestAll.rank, null, '最高分者应为未定稿行（rank:null）');

  // 输出侧：未定稿行 rank 保持 null，不进名次序列
  const rankedState = state.agents.filter((a) => a.rank !== null);
  expectDeep(rankedState.map((a) => a.rank), rankSeq(rankedState.length), '输出名次序列应连续 1..N');
  for (const e of higherUnranked) {
    const a = state.agents.find((x) => x.id === e.agent_id);
    assert.ok(a, `未定稿行 ${e.agent_name} 应保留在 agents 中`);
    expectField(a, 'rank', null, `未定稿行 ${e.agent_name}`);
    assert.ok(!rankedState.includes(a), `未定稿行 ${e.agent_name} 不得进入名次序列`);
  }

  // 榜首仍是官方 rank 1（按官方 rank 字段，不是按分数）
  expectField(state, 'champion.id', rank1.agent_id, 'state');
  const firstRanked = rankedState[0];
  expectField(firstRanked, 'id', rank1.agent_id, '名次序列第一位');
  expectField(firstRanked, 'name', rank1.agent_name, '名次序列第一位');
});

test('T23 主分与溯源分离：排名只认 official_composite；composite 仅进 compositeMedian 不参与排序', () => {
  const raw = loadSN118Raw();
  const state = runSN118(raw);

  // 逐行：finalScore / officialComposite 取 official_composite；compositeMedian 取 composite
  const rawById = new Map(raw.entries.map((e) => [e.agent_id, e]));
  for (const a of state.agents) {
    const e = rawById.get(a.id);
    expectField(a, 'finalScore', e.official_composite, `agent ${a.name}`);
    expectField(a, 'officialComposite', e.official_composite, `agent ${a.name}`);
    expectField(a, 'compositeMedian', e.composite, `agent ${a.name}`);
  }

  // 快照里确有 composite !== official_composite 的行，且按 composite 排序榜首与官方 rank 1 不同
  const differing = raw.entries.filter((e) => e.composite !== e.official_composite);
  assert.ok(differing.length > 0, '快照应存在 composite 与 official_composite 不同的行');
  const byComposite = [...raw.entries].sort((a, b) => b.composite - a.composite)[0];
  const officialRank1 = raw.entries.find((e) => e.rank === 1);
  assert.notStrictEqual(byComposite.agent_id, officialRank1.agent_id, '按 composite 排序的榜首应与官方 rank 1 不同');

  // 输出侧名次序列 = 官方 rank 顺序，而不是按 compositeMedian 排序
  const rankedState = state.agents.filter((a) => a.rank !== null);
  const compositeOrderOfRanked = [...raw.entries]
    .filter((e) => e.rank !== null)
    .sort((a, b) => b.composite - a.composite)
    .map((e) => e.agent_id);
  assert.notDeepEqual(
    rankedState.map((a) => a.id),
    compositeOrderOfRanked,
    '名次序列不应等于按 compositeMedian 降序的顺序'
  );
  expectField(rankedState[0], 'id', officialRank1.agent_id, '名次序列第一位');
  expectField(rankedState[0], 'finalScore', officialRank1.official_composite, '名次序列第一位');
});

test('T24 effective 空值语义：effective_composite 全为 null 保持 null（永不 0）；efficiency.active=false', () => {
  const raw = loadSN118Raw();
  expectField(raw, 'efficiency.active', false, 'raw 快照');
  const state = runSN118(raw);

  expectField(state, 'meta.efficiencyActive', false, 'state');
  for (const a of state.agents) {
    assert.strictEqual(a.effectiveComposite, null, `agent ${a.name}.effectiveComposite 应保持 null（实际 ${JSON.stringify(a.effectiveComposite)}）`);
  }
  expectDeep(adapter.formatScore(state.agents[0].effectiveComposite), '—', '展示层 formatScore(effectiveComposite)');

  // 合成：若源字段有数值则原样保留（不是一律 null）
  const inp = loadSN118Raw();
  inp.entries[0].effective_composite = 0.9;
  const s2 = runSN118(inp);
  expectField(s2, 'agents[0].effectiveComposite', 0.9, '合成 effective_composite=0.9');
});

test('T25 冠军 / 受益者 / 资格分离：emission_eligible ≠ 冠军；champion 仅取 champion_agent_id；份额原样不改写', () => {
  const raw = loadSN118Raw();
  const state = runSN118(raw);
  const expectedChampionId = raw.emissions.champion_agent_id;

  // 资格：emission_eligible=true 的行集合 == rank 非空行集合，且不止一行
  const eligible = state.agents.filter((a) => a.emissionEligible === true);
  const ranked = state.agents.filter((a) => a.rank !== null);
  expectDeep(eligible.map((a) => a.id).sort(), ranked.map((a) => a.id).sort(), 'emissionEligible 集合 == rank 非空集合');
  assert.ok(eligible.length > 1, `资格行应多于 1 行（实际 ${eligible.length}），证明 emission_eligible 不是冠军标记`);

  // 冠军只来自 emissions.champion_agent_id
  expectField(state, 'champion.id', expectedChampionId, 'state');
  const championBeneficiary = state.beneficiaries.filter((b) => b.role === 'champion');
  expectField({ v: championBeneficiary.length }, 'v', 1, 'beneficiaries 中 role=champion 的条目数');
  expectField(championBeneficiary[0], 'agentId', expectedChampionId, 'champion 受益者');
  expectField(
    championBeneficiary[0],
    'share',
    raw.emissions.recipients.find((r) => r.role === 'champion').share_of_miner_pool,
    'champion 份额'
  );

  // 受益者份额与 rawRank 全部原样
  expectDeep(
    state.beneficiaries.map((b) => b.share),
    raw.emissions.recipients.map((r) => r.share_of_miner_pool),
    'share 序列原样'
  );
  expectDeep(
    state.beneficiaries.map((b) => b.rawRank),
    raw.emissions.recipients.map((r) => r.raw_rank),
    'rawRank 序列原样'
  );

  // 快照体现「第 N 名不对应固定份额」：份额更高的 tail 其 rawRank 反而更靠后 —— 实现不得按名次改写份额
  const tails = state.beneficiaries.filter((b) => b.role !== 'champion');
  assert.ok(tails.length >= 2, '应至少有 2 个 tail 受益者');
  const higherShareTail = [...tails].sort((a, b) => b.share - a.share)[0];
  const betterRankLowerShare = tails.find(
    (b) => b.share < higherShareTail.share && b.rawRank !== null && higherShareTail.rawRank !== null && b.rawRank < higherShareTail.rawRank
  );
  assert.ok(
    betterRankLowerShare,
    `快照应体现份额与 rawRank 非单调（higherShare=${JSON.stringify(higherShareTail)}）；若快照已变请人工复核 T25`
  );
});

test('T26 不适用语义：capabilities 全 false、phase=not_applicable、无封存/封禁/入围角色', () => {
  const state = runSN118(loadSN118Raw());
  expectDeep(state.capabilities, { phase: false, ban: false, seal: false, qualify: false }, 'capabilities');
  expectField(state, 'race.phase', 'not_applicable', 'state');
  expectField(state, 'race.status', 'not_applicable', 'state');

  for (const a of state.agents) {
    expectField(a, 'isSealed', false, `agent ${a.name}`);
    expectField(a, 'codeAvailableAt', null, `agent ${a.name}`);
    expectField(a, 'isActiveQualifier', false, `agent ${a.name}`);
    assert.ok(
      !['banned', 'discarded', 'qualifier'].includes(a.role),
      `SN118 不应出现 role=${a.role}（agent ${a.name}）`
    );
  }
  const champions = state.agents.filter((a) => a.role === 'champion');
  expectField({ v: champions.length }, 'v', 1, 'role=champion 的 agent 数');
  expectField(champions[0], 'id', state.champion.id, 'champion 角色');
});

test('T27 SN118 缺字段容错：删 emissions / 缺 rank 字段不抛错，warnings 记录，其余字段照常', () => {
  // 1) 删掉整个 emissions 块
  let raw = loadSN118Raw();
  delete raw.emissions;
  let state;
  assert.doesNotThrow(() => {
    state = runSN118(raw);
  }, '缺 emissions 不应抛错');
  expectField(state, 'champion', null, '缺 emissions');
  expectField(state, 'championOnPage', false, '缺 emissions');
  expectField(state, 'beneficiaries', [], '缺 emissions');
  expectField(state, 'crown', null, '缺 emissions');
  assert.ok(state.meta.warnings.some((w) => w.includes('emissions')), `warnings 应记录 emissions 缺失；实际 ${JSON.stringify(state.meta.warnings)}`);
  expectField(state, 'agents.length', raw.entries.length, '缺 emissions 时 agents 仍完整');

  // 2) 某一行的 rank 字段被整个删掉（不是显式 null）
  raw = loadSN118Raw();
  const idx = raw.entries.findIndex((e) => e.rank === 1);
  assert.ok(idx >= 0, '快照应有 rank=1 的行');
  delete raw.entries[idx].rank;
  assert.doesNotThrow(() => {
    state = runSN118(raw);
  }, '缺 rank 字段不应抛错');
  assert.ok(
    state.meta.warnings.some((w) => w.includes('rank')),
    `warnings 应记录 rank 缺失；实际 ${JSON.stringify(state.meta.warnings)}`
  );
  expectField(state, `agents[${idx}].rank`, null, '缺 rank 字段视为 null');
  // 其余行照常：rank 2 仍在且高于 rank 3
  const second = state.agents.find((a) => a.rank === 2);
  const third = state.agents.find((a) => a.rank === 3);
  assert.ok(second && third, '其他行的 rank 应不受影响');
  assert.ok(state.agents.indexOf(second) < state.agents.indexOf(third), 'rank 2 应排在 rank 3 之前（不重排）');
  expectField(state, 'champion.id', raw.emissions.champion_agent_id, '缺 rank 时冠军仍取 champion_agent_id');

  // 3) 删掉 efficiency 块
  raw = loadSN118Raw();
  delete raw.efficiency;
  assert.doesNotThrow(() => {
    state = runSN118(raw);
  }, '缺 efficiency 不应抛错');
  expectField(state, 'meta.efficiencyActive', null, '缺 efficiency');
  assert.ok(state.meta.warnings.some((w) => w.includes('efficiency')), 'warnings 应记录 efficiency 缺失');
});

test('T28 SN118 golden：fixture -> ArenaState 与 test/golden/arena-state-sn118.json 深度相等', () => {
  const manifest = fixture('manifest.json');
  const state = normalizeSN118(loadSN118Raw(), { mode: 'fixture', stale: false, capturedAt: manifest.captured_at });
  expectDeep(state, golden('arena-state-sn118.json'), 'golden arena-state-sn118.json');
});

/* ========================================================================== */
/* 额外：SN15 golden、UMD 形态、纯函数性                                       */
/* ========================================================================== */

test('SN15 golden：fixture -> ArenaState 与 test/golden/arena-state-sn15.json 深度相等', () => {
  const manifest = fixture('manifest.json');
  const inputs = loadSN15Inputs();
  const state = normalizeSN15(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, inputs.agentStatus, {
    mode: 'fixture',
    stale: false,
    capturedAt: manifest.captured_at
  });
  expectDeep(state, golden('arena-state-sn15.json'), 'golden arena-state-sn15.json');
});

test('adapter 是 UMD：浏览器全局（无 module）下挂到 PixelStandAdapter，且 API 齐全', () => {
  const code = fs.readFileSync(ADAPTER_PATH, 'utf8');
  const sandbox = {};
  vm.runInNewContext(code, sandbox, { filename: 'adapter.js' });
  assert.ok(sandbox.PixelStandAdapter, '应挂载 window.PixelStandAdapter');
  for (const k of ['normalize', 'normalizeSN15', 'normalizeSN118', 'formatScore']) {
    assert.equal(typeof sandbox.PixelStandAdapter[k], 'function', `PixelStandAdapter.${k} 应为函数`);
  }
  // 浏览器侧无 module 分支也必须能正常归一化一份最小输入
  const s = sandbox.PixelStandAdapter.normalizeSN15(
    { entries: [{ agent_version_id: 'a', agent_name: 'A', rank: 1, is_current_top: true }], total: 1 },
    { race: { status: 'QUALIFYING_OPEN' } },
    {},
    null,
    {}
  );
  assert.equal(s.champion.id, 'a', '浏览器分支 champion');
  assert.equal(s.race.phase, 'qualifying', '浏览器分支 phase');
});

test('adapter 是纯函数：同一输入调用两次深度相等，且不修改入参', () => {
  const inputs = loadSN15Inputs();
  const snapshotBefore = JSON.stringify(inputs);
  const a = runSN15(inputs);
  const b = runSN15(inputs);
  expectDeep(a, b, '两次调用输出');
  assert.equal(JSON.stringify(inputs), snapshotBefore, '入参不应被修改');

  const raw = loadSN118Raw();
  const rawBefore = JSON.stringify(raw);
  const x = runSN118(raw);
  const y = runSN118(raw);
  expectDeep(x, y, 'SN118 两次调用输出');
  assert.equal(JSON.stringify(raw), rawBefore, 'SN118 入参不应被修改');

  // clone 一份再删字段，确保原始 fixture 不受影响
  const edited = clone(loadSN118Raw());
  delete edited.emissions;
  assert.ok('emissions' in raw, '原始 raw 不应受 edited 影响');
});
