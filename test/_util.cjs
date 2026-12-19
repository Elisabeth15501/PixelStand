'use strict';

/* test/_util.cjs — 测试共用工具（不是测试文件：不匹配 *.test.cjs） */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const FIXTURES = path.join(ROOT, 'fixtures');
const GOLDEN = path.join(__dirname, 'golden');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

function fixture(name) {
  return readJson(path.join(FIXTURES, name));
}

function golden(name) {
  return readJson(path.join(GOLDEN, name));
}

/** 按点/方括号路径取值：getPath(obj, 'agents[0].rank') */
function getPath(obj, pathStr) {
  const parts = String(pathStr)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter((s) => s.length > 0);
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

/** 断言某字段值；失败消息含 字段路径 / 期望 / 实际 */
function expectField(obj, pathStr, expected, label) {
  const actual = getPath(obj, pathStr);
  const where = label ? `${label} -> ${pathStr}` : pathStr;
  assert.deepStrictEqual(
    actual,
    expected,
    `${where}: 期望 ${JSON.stringify(expected)} / 实际 ${JSON.stringify(actual)}`
  );
}

/** 断言两个值深度相等；失败消息含 label 与期望/实际 */
function expectDeep(actual, expected, label) {
  assert.deepStrictEqual(
    actual,
    expected,
    `${label}: 期望 ${JSON.stringify(expected).slice(0, 400)} / 实际 ${JSON.stringify(actual).slice(0, 400)}`
  );
}

/** 加载 SN15 四份 fixture（全新拷贝，避免测试之间互相污染） */
function loadSN15Inputs() {
  return {
    leaderboard: fixture('leaderboard.json'),
    raceCurrent: fixture('races-current.json'),
    suiteCurrent: fixture('suites-current.json'),
    agentStatus: fixture('agent-status.json')
  };
}

/** 加载 SN118 快照（全新拷贝） */
function loadSN118Raw() {
  return fixture('sn118-leaderboard.json');
}

module.exports = {
  ROOT,
  FIXTURES,
  GOLDEN,
  readJson,
  fixture,
  golden,
  clone,
  getPath,
  expectField,
  expectDeep,
  loadSN15Inputs,
  loadSN118Raw
};
