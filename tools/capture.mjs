#!/usr/bin/env node
/* tools/capture.mjs — 抓取公开只读 API 快照到 fixtures/（Day 1）
 *
 * 契约：
 *   - 仅 GET，仅以下端点（无 key、无 cookie、无钱包、无 POST）：
 *       SN15 (netuid 15, ORO public API):
 *         https://api.oroagents.com/v1/public/leaderboard
 *         https://api.oroagents.com/v1/public/races/current
 *         https://api.oroagents.com/v1/public/suites/current
 *         https://api.oroagents.com/v1/public/agent-versions/{id}/status
 *         https://api.oroagents.com/v1/public/agent-versions/{id}/runs
 *         https://api.oroagents.com/v1/public/agent-versions/{id}/problems
 *       SN118 (netuid 118, Ditto public leaderboard):
 *         https://dittobench.ai/api/v1/public/leaderboard
 *   - {id} 选取规则（确定性）：leaderboard.entries 中 is_current_top === true 者优先，
 *     否则 rank === 1 者，否则第一条。选中的 id 记入 manifest.subjects。
 *   - 写入 fixtures/{leaderboard,races-current,suites-current,agent-status,agent-runs,agent-problems,sn118-leaderboard}.json
 *     与 fixtures/manifest.json（captured_at / URL / HTTP 状态 / sha256 / source / netuid / bench_version）。
 *   - 全部请求成功后才落盘；任一非 200 直接失败（退出码 1），不覆盖旧快照。
 *   - 原始响应文本按字节写入（不 parse 再 stringify），sha256 按写入字节计算。
 *   - 这是仓库中唯一默认联网的脚本；测试默认不联网。
 *
 * 用法：node tools/capture.mjs   （或 npm run capture）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES_DIR = path.join(ROOT, 'fixtures');
const TIMEOUT_MS = 30000;
const SN15_BASE = 'https://api.oroagents.com';
const SN118_URL = 'https://dittobench.ai/api/v1/public/leaderboard';

function sha256Hex(text) {
  return crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

/**
 * GET 一个 JSON 端点。返回原始文本 + 解析结果。
 * @returns {Promise<{ status: number, text: string, json: any }>}
 */
async function getJson(url) {
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PixelStand-capture/0.1 (read-only snapshot; unofficial)'
      },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (err) {
    const cause = err && err.cause ? ` (${err.cause.code || err.cause.message})` : '';
    throw new Error(`GET ${url} failed: ${err.name}: ${err.message}${cause}`);
  }
  const text = await res.text();
  if (res.status !== 200) {
    throw new Error(`GET ${url} -> HTTP ${res.status} (${text.slice(0, 120).replace(/\s+/g, ' ')})`);
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`GET ${url} -> response is not valid JSON (${text.length} bytes)`);
  }
  return { status: res.status, text, json };
}

/** 按固定优先级选一个 agent_version_id（不依赖时间/随机数）。 */
function pickAgentVersionId(leaderboard) {
  const entries = Array.isArray(leaderboard && leaderboard.entries) ? leaderboard.entries : [];
  const byTop = entries.find((e) => e && e.is_current_top === true);
  if (byTop && byTop.agent_version_id) return byTop.agent_version_id;
  const byRank1 = entries.find((e) => e && e.rank === 1);
  if (byRank1 && byRank1.agent_version_id) return byRank1.agent_version_id;
  const first = entries.find((e) => e && e.agent_version_id);
  if (first) return first.agent_version_id;
  throw new Error('leaderboard 中找不到任何 agent_version_id，无法抓取 agent-* 快照');
}

function isoNow() {
  return new Date().toISOString();
}

async function main() {
  const capturedAt = isoNow();
  console.log(`[capture] 开始抓取公开只读快照（GET only） @ ${capturedAt}`);

  // ---- SN15 ----
  const leaderboard = await getJson(`${SN15_BASE}/v1/public/leaderboard`);
  const raceCurrent = await getJson(`${SN15_BASE}/v1/public/races/current`);
  const suiteCurrent = await getJson(`${SN15_BASE}/v1/public/suites/current`);
  const subjectId = pickAgentVersionId(leaderboard.json);
  const agentBase = `${SN15_BASE}/v1/public/agent-versions/${encodeURIComponent(subjectId)}`;
  const agentStatus = await getJson(`${agentBase}/status`);
  const agentRuns = await getJson(`${agentBase}/runs`);
  const agentProblems = await getJson(`${agentBase}/problems`);

  // ---- SN118 ----
  const sn118 = await getJson(SN118_URL);

  const suite = (leaderboard.json && leaderboard.json.suite) || {};
  const sn15Benefit = {
    suite_id: typeof suite.suite_id === 'number' ? suite.suite_id : null,
    benchmark_number: typeof suite.benchmark_number === 'number' ? suite.benchmark_number : null
  };
  const sn118BenchVersion =
    typeof sn118.json.current_bench_version === 'number' ? sn118.json.current_bench_version : null;
  const sn118GeneratedAt = typeof sn118.json.generated_at === 'string' ? sn118.json.generated_at : null;

  /** @type {Array<{file:string, text:string, meta:object}>} */
  const outputs = [
    {
      file: 'leaderboard.json',
      text: leaderboard.text,
      meta: { source: 'sn15', netuid: 15, url: `${SN15_BASE}/v1/public/leaderboard`, http_status: leaderboard.status, bench_version: null, generated_at: null, ...sn15Benefit }
    },
    {
      file: 'races-current.json',
      text: raceCurrent.text,
      meta: { source: 'sn15', netuid: 15, url: `${SN15_BASE}/v1/public/races/current`, http_status: raceCurrent.status, bench_version: null, generated_at: null, ...sn15Benefit }
    },
    {
      file: 'suites-current.json',
      text: suiteCurrent.text,
      meta: { source: 'sn15', netuid: 15, url: `${SN15_BASE}/v1/public/suites/current`, http_status: suiteCurrent.status, bench_version: null, generated_at: null, ...sn15Benefit }
    },
    {
      file: 'agent-status.json',
      text: agentStatus.text,
      meta: { source: 'sn15', netuid: 15, url: `${agentBase}/status`, http_status: agentStatus.status, bench_version: null, generated_at: null, subject_agent_version_id: subjectId }
    },
    {
      file: 'agent-runs.json',
      text: agentRuns.text,
      meta: { source: 'sn15', netuid: 15, url: `${agentBase}/runs`, http_status: agentRuns.status, bench_version: null, generated_at: null, subject_agent_version_id: subjectId }
    },
    {
      file: 'agent-problems.json',
      text: agentProblems.text,
      meta: { source: 'sn15', netuid: 15, url: `${agentBase}/problems`, http_status: agentProblems.status, bench_version: null, generated_at: null, subject_agent_version_id: subjectId }
    },
    {
      file: 'sn118-leaderboard.json',
      text: sn118.text,
      meta: { source: 'sn118', netuid: 118, url: SN118_URL, http_status: sn118.status, bench_version: sn118BenchVersion, generated_at: sn118GeneratedAt }
    }
  ];

  // 全部成功后才落盘
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  const files = {};
  for (const out of outputs) {
    const target = path.join(FIXTURES_DIR, out.file);
    fs.writeFileSync(target, out.text, 'utf8');
    const bytes = Buffer.byteLength(out.text, 'utf8');
    files[out.file] = {
      ...out.meta,
      bytes,
      sha256: sha256Hex(out.text)
    };
    console.log(`[capture] wrote fixtures/${out.file}  ${bytes} bytes  sha256=${files[out.file].sha256.slice(0, 16)}…`);
  }

  const manifest = {
    schema: 'pixelstand.manifest.v1',
    captured_at: capturedAt,
    generated_by: 'tools/capture.mjs',
    subjects: { sn15_agent_version_id: subjectId },
    files
  };
  const manifestPath = path.join(FIXTURES_DIR, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 摘要（仅事实）
  const lb = leaderboard.json || {};
  const entries = Array.isArray(lb.entries) ? lb.entries : [];
  const race = (raceCurrent.json && raceCurrent.json.race) || {};
  console.log('[capture] ---- summary ----');
  console.log(`[capture] SN15 leaderboard: total=${lb.total} entries=${entries.length} unique_miners=${lb.unique_miners} suite=${suite.suite_id}/${suite.benchmark_name} bench#${suite.benchmark_number}`);
  console.log(`[capture] SN15 race: #${race.race_number} status=${race.status} closes=${race.qualifying_closes_at} qualifiers=${race.qualifier_count} scored=${race.scored_count}`);
  console.log(`[capture] SN15 subject agent_version_id=${subjectId} release_state=${agentStatus.json && agentStatus.json.release_state}`);
  const sn118Entries = Array.isArray(sn118.json.entries) ? sn118.json.entries : [];
  const ranked = sn118Entries.filter((e) => e && e.rank !== null && e.rank !== undefined).length;
  console.log(`[capture] SN118 leaderboard: count=${sn118.json.count} entries=${sn118Entries.length} ranked=${ranked} bench=${sn118BenchVersion} generated_at=${sn118GeneratedAt} champion=${sn118.json.emissions && sn118.json.emissions.champion_agent_id}`);
  console.log(`[capture] manifest: fixtures/manifest.json（${Object.keys(files).length} files）`);
}

main().catch((err) => {
  console.error(`[capture] FAILED: ${err.message}`);
  process.exitCode = 1;
});
