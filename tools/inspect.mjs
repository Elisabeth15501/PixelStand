#!/usr/bin/env node
/* tools/inspect.mjs — 打印归一化后的 ArenaState 摘要（Day 1）
 *
 * 读取 fixtures/（manifest + 各源 JSON），经 app/adapter.js 归一化后打印摘要。
 * 用法：
 *   node tools/inspect.mjs                 # 默认 all（sn15 + sn118）
 *   node tools/inspect.mjs --source sn15
 *   node tools/inspect.mjs --source sn118
 *   node tools/inspect.mjs --json          # 追加打印 ArenaState JSON（调试/比对用）
 *
 * 只读本地 fixtures，不联网。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = path.join(ROOT, 'fixtures');
const require = createRequire(import.meta.url);
const adapter = require(path.join(ROOT, 'app', 'adapter.js'));

function readJson(name) {
  const p = path.join(FIXTURES, name);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function parseArgs(argv) {
  const out = { source: 'all', json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--source') out.source = argv[++i];
    else if (a.startsWith('--source=')) out.source = a.slice('--source='.length);
    else if (a === '--help' || a === '-h') out.help = true;
    else {
      console.error(`[inspect] 未知参数：${a}`);
      out.bad = true;
    }
  }
  return out;
}

function fmtMaybe(v) {
  return v === null || v === undefined ? '—' : String(v);
}

function buildSN15(capturedAt) {
  const leaderboard = readJson('leaderboard.json');
  const raceCurrent = readJson('races-current.json');
  const suiteCurrent = readJson('suites-current.json');
  const agentStatus = readJson('agent-status.json');
  const state = adapter.normalizeSN15(leaderboard, raceCurrent, suiteCurrent, agentStatus, {
    mode: 'fixture',
    stale: false,
    capturedAt
  });
  return state;
}

function buildSN118(capturedAt) {
  const raw = readJson('sn118-leaderboard.json');
  return adapter.normalizeSN118(raw, { mode: 'fixture', stale: false, capturedAt });
}

function summarizeSN15(state) {
  const agents = state.agents;
  const count = (fn) => agents.filter(fn).length;
  const banned = count((a) => a.role === 'banned');
  const discarded = count((a) => a.role === 'discarded');
  const sealed = count((a) => a.isSealed);
  const champion = state.champion
    ? `${state.champion.name || state.champion.id}(rank=${fmtMaybe(state.champion.rank)})`
    : `none(onPage=false)`;
  const lines = [];
  lines.push(
    `[sn15] source=${state.meta.sourceId} mode=${state.meta.mode} capturedAt=${fmtMaybe(state.meta.capturedAt)} ` +
      `phase=${state.race.phase} status=${fmtMaybe(state.race.status)} race=#${fmtMaybe(state.race.raceNumber)} ` +
      `closesAt=${fmtMaybe(state.race.closesAt)}`
  );
  lines.push(
    `[sn15] total=${fmtMaybe(state.world.total)} agents=${agents.length} uniqueMiners=${fmtMaybe(state.world.uniqueMiners)} ` +
      `champion=${champion} banned=${banned} discarded=${discarded} sealed=${sealed} ` +
      `qualifiers=${fmtMaybe(state.race.qualifierCount)} scored=${fmtMaybe(state.race.scoredCount)} ` +
      `warnings=${state.meta.warnings.length}`
  );
  lines.push(
    `[sn15] suite=${fmtMaybe(state.meta.suiteName)}#${fmtMaybe(state.meta.benchmarkNumber)} ` +
      `contract=${fmtMaybe(state.meta.contractVersion)} runtime=${fmtMaybe(state.meta.runtimeVersion)} ` +
      `capabilities=${JSON.stringify(state.capabilities)}`
  );
  const sealedAgents = agents.filter((a) => a.isSealed);
  if (sealedAgents.length > 0) {
    lines.push(
      `[sn15] sealed: ` +
        sealedAgents
          .slice(0, 5)
          .map((a) => `${a.name}#${fmtMaybe(a.rank)}(codeAvailableAt=${fmtMaybe(a.codeAvailableAt)})`)
          .join(', ')
    );
  }
  if (state.meta.warnings.length > 0) {
    lines.push(`[sn15] warnings: ${state.meta.warnings.join(' | ')}`);
  }
  return lines;
}

function summarizeSN118(state) {
  const agents = state.agents;
  const ranked = agents.filter((a) => a.rank !== null);
  const unranked = agents.filter((a) => a.rank === null);
  let officialOrderOk = true;
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].rank !== i + 1) officialOrderOk = false;
  }
  const firstRanked = ranked.find((a) => a.rank === 1) || null;
  const champion = state.champion
    ? `${state.champion.name || state.champion.id}(rank=${fmtMaybe(state.champion.rank)},onPage=${state.championOnPage})`
    : 'none';
  const eff = state.meta.efficiencyActive === true ? 'active' : state.meta.efficiencyActive === false ? 'inactive' : '—';
  const lines = [];
  lines.push(
    `[sn118] source=${state.meta.sourceId} mode=${state.meta.mode} capturedAt=${fmtMaybe(state.meta.capturedAt)} ` +
      `upstreamGeneratedAt=${fmtMaybe(state.meta.upstreamGeneratedAt)} phase=${state.race.phase} bench=${fmtMaybe(state.meta.benchVersion)} ` +
      `efficiency=${eff}`
  );
  lines.push(
    `[sn118] total=${fmtMaybe(state.world.total)} agents=${agents.length} ranked=${ranked.length} unranked=${unranked.length} ` +
      `ranked1toN=${officialOrderOk} rank1=${firstRanked ? `${firstRanked.name}(${adapter.formatScore(firstRanked.finalScore)})` : '—'} ` +
      `champion=${champion} recipients=${state.beneficiaries.length} warnings=${state.meta.warnings.length}`
  );
  lines.push(
    `[sn118] capabilities=${JSON.stringify(state.capabilities)} (不适用语义：无 phase / 封禁 / 封存 / 入围)`
  );
  if (state.beneficiaries.length > 0) {
    const nameById = new Map(agents.map((a) => [a.id, a.name]));
    lines.push(
      `[sn118] recipients: ` +
        state.beneficiaries
          .map((b) => `${b.role}:${nameById.get(b.agentId) || b.agentId} share=${fmtMaybe(b.share)} rawRank=${fmtMaybe(b.rawRank)}`)
          .join(' | ')
    );
  }
  if (state.meta.warnings.length > 0) {
    lines.push(`[sn118] warnings: ${state.meta.warnings.join(' | ')}`);
  }
  return lines;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node tools/inspect.mjs [--source sn15|sn118|all] [--json]');
    return;
  }
  if (args.bad) {
    process.exitCode = 1;
    return;
  }
  if (!['sn15', 'sn118', 'all'].includes(args.source)) {
    console.error(`[inspect] 未知 source：${args.source}（可选 sn15 | sn118 | all）`);
    process.exitCode = 1;
    return;
  }

  let manifest;
  try {
    manifest = readJson('manifest.json');
  } catch (err) {
    console.error(`[inspect] 读取 fixtures/manifest.json 失败：${err.message}。请先运行 npm run capture。`);
    process.exitCode = 1;
    return;
  }
  const capturedAt = typeof manifest.captured_at === 'string' ? manifest.captured_at : null;

  const wanted = args.source === 'all' ? ['sn15', 'sn118'] : [args.source];
  const states = {};
  try {
    if (wanted.includes('sn15')) states.sn15 = buildSN15(capturedAt);
    if (wanted.includes('sn118')) states.sn118 = buildSN118(capturedAt);
  } catch (err) {
    console.error(`[inspect] 读取 fixtures 失败：${err.message}。请先运行 npm run capture。`);
    process.exitCode = 1;
    return;
  }

  if (states.sn15) for (const line of summarizeSN15(states.sn15)) console.log(line);
  if (states.sn15 && states.sn118) console.log('');
  if (states.sn118) for (const line of summarizeSN118(states.sn118)) console.log(line);
  if (args.json) {
    console.log('');
    console.log(JSON.stringify(states, null, 2));
  }
}

main();
