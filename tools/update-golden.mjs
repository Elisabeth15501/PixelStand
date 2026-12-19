#!/usr/bin/env node
/* tools/update-golden.mjs — 显式更新 golden 快照（测试不允许自动改 golden）
 *
 * 用法：node tools/update-golden.mjs
 * 读取 fixtures/ + manifest.captured_at，经 app/adapter.js 归一化后写入 test/golden/。
 * 更新后请人工 git diff 核对再提交。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'fixtures');
const GOLDEN = path.join(ROOT, 'test', 'golden');
const require = createRequire(import.meta.url);
const adapter = require(path.join(ROOT, 'app', 'adapter.js'));

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJson = (p, v) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n', 'utf8');
};

const manifest = readJson(path.join(FIX, 'manifest.json'));
const capturedAt = manifest.captured_at;
const opts = { mode: 'fixture', stale: false, capturedAt };

const sn15 = adapter.normalizeSN15(
  readJson(path.join(FIX, 'leaderboard.json')),
  readJson(path.join(FIX, 'races-current.json')),
  readJson(path.join(FIX, 'suites-current.json')),
  readJson(path.join(FIX, 'agent-status.json')),
  opts
);
writeJson(path.join(GOLDEN, 'arena-state-sn15.json'), sn15);

const sn118 = adapter.normalizeSN118(readJson(path.join(FIX, 'sn118-leaderboard.json')), opts);
writeJson(path.join(GOLDEN, 'arena-state-sn118.json'), sn118);

console.log('[update-golden] wrote test/golden/arena-state-sn15.json');
console.log('[update-golden] wrote test/golden/arena-state-sn118.json');
console.log(`[update-golden] capturedAt=${capturedAt}`);
