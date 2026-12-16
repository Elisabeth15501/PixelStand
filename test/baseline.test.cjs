'use strict';

/* test/baseline.test.cjs — Day 0 验收：legacy 原型基线完整性
 * 运行：node --test test/
 * 校验 legacy/baseline-sha256.json 与 legacy/poi-pixel-miner/ 实际文件一一对应且哈希一致。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const LEGACY_DIR = path.join(ROOT, 'legacy', 'poi-pixel-miner');
const MANIFEST_PATH = path.join(ROOT, 'legacy', 'baseline-sha256.json');

function listFiles(dir, baseDir) {
  const base = baseDir || dir;
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

test('baseline manifest exists and lists exactly the legacy files on disk', () => {
  assert.ok(fs.existsSync(MANIFEST_PATH), 'expected legacy/baseline-sha256.json to exist');
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  assert.equal(manifest.algorithm, 'sha256', 'manifest.algorithm');

  const onDisk = listFiles(LEGACY_DIR);
  const listed = Object.keys(manifest.files).sort();

  assert.deepEqual(
    listed,
    onDisk,
    'legacy/baseline-sha256.json 的 files 列表与 legacy/poi-pixel-miner/ 实际文件不一致'
  );
  assert.equal(manifest.file_count, listed.length, 'manifest.file_count');
});

test('every legacy file matches its recorded baseline sha256', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  for (const [relPath, expected] of Object.entries(manifest.files)) {
    const actual = sha256File(path.join(LEGACY_DIR, relPath.split('/').join(path.sep)));
    assert.equal(actual, expected, `sha256 mismatch for legacy/poi-pixel-miner/${relPath}`);
  }
});
