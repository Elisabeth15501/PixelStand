#!/usr/bin/env node
/* tools/update-golden.mjs — 显式更新 golden 快照（测试不允许自动改 golden）
 *
 * 用法：node tools/update-golden.mjs
 * 读取 fixtures/ + manifest.captured_at，经 app/adapter.js 归一化、board.js 生成 BoardModel、
 * scene.js 生成 SceneModel 后写入 test/golden/。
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
const lexicon = require(path.join(ROOT, 'app', 'lexicon.js'));
const boardApi = require(path.join(ROOT, 'app', 'board.js'));
const sceneApi = require(path.join(ROOT, 'app', 'scene.js'));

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
const sn118 = adapter.normalizeSN118(readJson(path.join(FIX, 'sn118-leaderboard.json')), opts);

const boardOpts = { lexicon: lexicon.get('arena') };
const board15 = boardApi.toBoard(sn15, boardOpts);
const board118 = boardApi.toBoard(sn118, boardOpts);
const scene15 = sceneApi.buildScene(board15);
const scene118 = sceneApi.buildScene(board118);

const outputs = [
  ['arena-state-sn15.json', sn15],
  ['arena-state-sn118.json', sn118],
  ['board-sn15.json', board15],
  ['board-sn118.json', board118],
  ['scene-sn15.json', scene15],
  ['scene-sn118.json', scene118]
];
for (const [name, value] of outputs) {
  const p = path.join(GOLDEN, name);
  writeJson(p, value);
  console.log(`[update-golden] wrote test/golden/${name} (${fs.statSync(p).size} B)`);
}
console.log(`[update-golden] capturedAt=${capturedAt}`);
