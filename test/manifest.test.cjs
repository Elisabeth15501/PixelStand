'use strict';

/* test/manifest.test.cjs — T01：fixture manifest 完整（Day 1：7 个源 JSON + manifest）
 *
 * 校验：
 *   - fixtures/manifest.json 存在、captured_at 为可解析的 ISO 时间
 *   - 登记的 7 个文件（SN15×6 + SN118×1）全部存在；sha256 / bytes 与实际字节一致；http_status 200
 *   - source / netuid 正确；SN118 带 bench_version；SN15 文件带 suite_id / benchmark_number
 *   - 选中的 SN15 subject agent_version_id 出现在 agent-status.json 中
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FIXTURES, readJson, expectField } = require('./_util.cjs');

const MANIFEST_PATH = path.join(FIXTURES, 'manifest.json');

const EXPECTED_FILES = {
  'leaderboard.json': { source: 'sn15', netuid: 15 },
  'races-current.json': { source: 'sn15', netuid: 15 },
  'suites-current.json': { source: 'sn15', netuid: 15 },
  'agent-status.json': { source: 'sn15', netuid: 15 },
  'agent-runs.json': { source: 'sn15', netuid: 15 },
  'agent-problems.json': { source: 'sn15', netuid: 15 },
  'sn118-leaderboard.json': { source: 'sn118', netuid: 118 }
};

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

test('T01 manifest 登记 7 个源文件且 captured_at 为 ISO 时间', () => {
  assert.ok(fs.existsSync(MANIFEST_PATH), 'fixtures/manifest.json 不存在；请先运行 npm run capture');
  const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  expectField(m, 'schema', 'pixelstand.manifest.v1', 'manifest');
  assert.equal(typeof m.captured_at, 'string', 'manifest.captured_at 应为字符串');
  assert.match(m.captured_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, 'captured_at 应为 ISO 8601');
  assert.ok(!Number.isNaN(Date.parse(m.captured_at)), 'captured_at 应可被 Date.parse');

  const actualNames = Object.keys(m.files).sort();
  assert.deepStrictEqual(actualNames, Object.keys(EXPECTED_FILES).sort(), `manifest.files 名单不符：实际 ${actualNames.join(',')}`);

  for (const [file, expected] of Object.entries(EXPECTED_FILES)) {
    const entry = m.files[file];
    const abs = path.join(FIXTURES, file);
    assert.ok(fs.existsSync(abs), `fixtures/${file} 不存在`);
    const rel = `manifest.files["${file}"]`;
    expectField(entry, 'source', expected.source, rel);
    expectField(entry, 'netuid', expected.netuid, rel);
    expectField(entry, 'http_status', 200, rel);
    assert.match(entry.url, /^https:\/\//, `${rel}.url 应为 https URL`);
    const st = fs.statSync(abs);
    expectField(entry, 'bytes', st.size, rel);
    expectField(entry, 'sha256', sha256File(abs), rel);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/, `${rel}.sha256 应为 64 位小写 hex`);
    // 文件本身应是合法 JSON
    assert.doesNotThrow(() => readJson(abs), `fixtures/${file} 不是合法 JSON`);
  }

  // SN118 额外字段
  const sn118 = m.files['sn118-leaderboard.json'];
  assert.equal(typeof sn118.bench_version, 'number', 'manifest.files["sn118-leaderboard.json"].bench_version 应为数值');
  assert.equal(typeof sn118.generated_at, 'string', 'SN118 generated_at 应为字符串');
  // SN15 suite 元数据
  for (const file of ['leaderboard.json', 'races-current.json', 'suites-current.json']) {
    assert.equal(typeof m.files[file].suite_id, 'number', `manifest.files["${file}"].suite_id 应为数值`);
    assert.equal(typeof m.files[file].benchmark_number, 'number', `manifest.files["${file}"].benchmark_number 应为数值`);
  }
});

test('T01b manifest.subjects 选中的 SN15 agent 与 agent-status.json 一致', () => {
  const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const subjectId = m.subjects && m.subjects.sn15_agent_version_id;
  assert.equal(typeof subjectId, 'string', 'manifest.subjects.sn15_agent_version_id 应为字符串');
  assert.ok(subjectId.length > 0, 'subject id 不应为空');

  const status = readJson(path.join(FIXTURES, 'agent-status.json'));
  expectField(status, 'agent_version_id', subjectId, 'agent-status.json');
  // 三个 agent-* 文件的 URL 与 subject_agent_version_id 都应指向同一 id
  for (const file of ['agent-status.json', 'agent-runs.json', 'agent-problems.json']) {
    const e = m.files[file];
    expectField(e, 'subject_agent_version_id', subjectId, `manifest.files["${file}"]`);
    assert.ok(e.url.includes(subjectId), `manifest.files["${file}"].url 应包含 subject id`);
  }
  // 选中的 agent 必须出现在 leaderboard 里
  const lb = readJson(path.join(FIXTURES, 'leaderboard.json'));
  assert.ok(
    lb.entries.some((e) => e.agent_version_id === subjectId),
    'subject agent_version_id 应在 fixtures/leaderboard.json 的 entries 中'
  );
});
