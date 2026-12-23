'use strict';

/* test/platform-legacy.test.cjs — T19 Windows 路径 + T20 legacy 隔离
 *
 * T19：从仓库根与从 test/ 两个 cwd 各跑一次 inspect，均能定位 fixtures 并输出双源摘要
 * T20：legacy/ 原 16 项全过；app/ 与 tools/ 代码不引用、不 import legacy
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT } = require('./_util.cjs');

const TEST_DIR = path.join(ROOT, 'test');
const INSPECT = path.join(ROOT, 'tools', 'inspect.mjs');
const LEGACY_TEST = path.join(ROOT, 'legacy', 'poi-pixel-miner', 'test.cjs');

const ANSI_RE = /\u001b\[[0-9;]*m/g;

function stripAnsi(s) {
  return String(s).replace(ANSI_RE, '');
}

/**
 * 兼容 TAP（`# tests 16`，Node 22 默认）与 spec（`ℹ tests 16`，Node 24 默认）两种 reporter 摘要。
 * 子进程已显式 `--test-reporter=tap`，这里再兜底一次，避免不同 Node 版本/终端再次把测试判失败。
 */
function summaryCount(stdout, label) {
  const clean = stripAnsi(stdout);
  const m = clean.match(new RegExp('(?:#|\\u2139)\\s*' + label + '\\s+(\\d+)'));
  return m ? Number(m[1]) : null;
}

function runNode(args, cwd, extraEnv) {
  // 父测试进程会带 NODE_TEST_CONTEXT；嵌套 node --test 若继承它会被判为递归调用而跳过执行
  const env = Object.assign({}, process.env, extraEnv || {});
  delete env.NODE_TEST_CONTEXT;
  delete env.FORCE_COLOR;
  env.NO_COLOR = '1';
  // Node 24 的默认 test reporter 是 spec（带 ✔/ℹ 与颜色），Node 22 管道下是 tap；
  // 显式指定 tap，保证子进程输出与解析在 Node 22 / 24 上一致。
  const finalArgs = args[0] === '--test' ? ['--test', '--test-reporter=tap', ...args.slice(1)] : args;
  const res = spawnSync(process.execPath, finalArgs, {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
    env
  });
  assert.equal(res.error, undefined, `spawn 失败：${res.error && res.error.message}`);
  return res;
}

test('T19 Windows 路径：从仓库根与从 test/ cwd 运行 inspect 都能找到 fixtures', () => {
  // 路径确实包含 Windows 反斜杠风格由 path.join 产出；断言我们传的是绝对路径
  assert.ok(path.isAbsolute(INSPECT));
  assert.ok(INSPECT.includes(path.sep));

  for (const [label, cwd] of [
    ['repo-root', ROOT],
    ['test-dir', TEST_DIR]
  ]) {
    const r = runNode([INSPECT, '--source', 'all'], cwd);
    assert.equal(r.status, 0, `[${label}] inspect 退出码应为 0，stderr=${r.stderr}`);
    assert.match(r.stdout, /\[sn15\] source=sn15 mode=fixture/, `[${label}] 应输出 SN15 摘要`);
    assert.match(r.stdout, /\[sn15\][^\n]*total=9098[^\n]*agents=100/, `[${label}] SN15 计数应来自 fixtures`);
    assert.match(r.stdout, /\[sn118\] source=sn118[^\n]*phase=not_applicable[^\n]*bench=20/, `[${label}] 应输出 SN118 摘要`);
    assert.match(r.stdout, /\[sn118\][^\n]*ranked=13 unranked=12[^\n]*rank1=quartz-47/, `[${label}] SN118 排名应来自快照`);
    assert.equal(r.stderr, '', `[${label}] inspect 不应有 stderr`);

    // --json 模式亦可从两个 cwd 运行（摘要行之后追加完整 ArenaState JSON）
    const j = runNode([INSPECT, '--source', 'sn118', '--json'], cwd);
    assert.equal(j.status, 0, `[${label}] inspect --json 应成功`);
    const jsonStart = j.stdout.indexOf('\n{');
    assert.ok(jsonStart >= 0, `[${label}] inspect --json 应输出 JSON 段`);
    const parsed = JSON.parse(j.stdout.slice(jsonStart + 1));
    assert.equal(parsed.sn118.champion.name, 'quartz-47');
    assert.equal(parsed.sn118.meta.sourceId, 'sn118');
  }

  // 从 test/ 作为 cwd 运行测试文件本身（验证 ROOT 解析不依赖 cwd）
  const nested = runNode(['--test', 'board-scene-render.test.cjs'], TEST_DIR);
  assert.equal(nested.status, 0, `[test-dir] 嵌套运行 board-scene-render 测试应通过：${nested.stderr}`);
  assert.equal(summaryCount(nested.stdout, 'fail'), 0, `[test-dir] 嵌套测试 fail 应为 0：\n${stripAnsi(nested.stdout).slice(-400)}`);
  assert.equal(summaryCount(nested.stdout, 'tests'), 11, '[test-dir] 嵌套 board-scene-render 应 11 项全过');
  assert.equal(summaryCount(nested.stdout, 'pass'), 11, '[test-dir] 嵌套 board-scene-render 应 11 项全过');
});

test('T20 legacy 隔离：原 16 项仍全过；app/ 与 tools/ 不引用 legacy', () => {
  assert.ok(fs.existsSync(LEGACY_TEST), 'legacy 测试文件应保留');
  const r = runNode(['--test', LEGACY_TEST], ROOT);
  assert.equal(r.status, 0, `legacy 回归应退出 0：${r.stderr}`);
  const tail = stripAnsi(r.stdout).slice(-500);
  assert.equal(summaryCount(r.stdout, 'tests'), 16, `legacy 应仍为 16 项测试：\n${tail}`);
  assert.equal(summaryCount(r.stdout, 'pass'), 16, `legacy 应 16 项全过：\n${tail}`);
  assert.equal(summaryCount(r.stdout, 'fail'), 0, `legacy 不应有失败：\n${tail}`);
  assert.equal(summaryCount(r.stdout, 'skipped'), 0, `legacy 不应有跳过：\n${tail}`);

  // 代码级隔离：扫描 app/*.js 与 tools/*.mjs 的去注释源码，不允许出现 legacy
  const files = [];
  for (const d of ['app', 'tools']) {
    for (const f of fs.readdirSync(path.join(ROOT, d))) {
      if (f.endsWith('.js') || f.endsWith('.mjs')) files.push(path.join(ROOT, d, f));
    }
  }
  assert.ok(files.length >= 13, '应扫描到 app 与 tools 的脚本');
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/legacy/i.test(code), `${path.relative(ROOT, file)} 不应引用 legacy（含注释外的字符串）`);
  }

  // serve.mjs 的静态白名单同样排除 legacy
  const serve = fs.readFileSync(path.join(ROOT, 'tools', 'serve.mjs'), 'utf8');
  assert.match(serve, /ALLOWED_DIRS\s*=\s*new Set\(\['app', 'fixtures'\]\)/);
});
