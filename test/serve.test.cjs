'use strict';

/* test/serve.test.cjs — T14 代理白名单 + T18 启动冒烟（本地 ephemeral 端口；上游用 stub fetch，不触网）
 *
 * 白名单（tools/serve.mjs）：
 *   /api/sn15/v1/public/<path>           -> https://api.oroagents.com/v1/public/<path>（可带安全查询串）
 *   /api/sn118/api/v1/public/leaderboard -> https://dittobench.ai/api/v1/public/leaderboard（不允许查询串）
 *   /api/sn51/api/public/v1/<path>       -> https://lium.io/api/public/v1/<path>（Day 4 预留）
 *   其余 /api/* 404；`..` 403；非 GET/HEAD 405；坏查询 400；上游非 200 原样回传；仅本地 127.0.0.1
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { ROOT, fixture } = require('./_util.cjs');

let createServer;
test.before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'serve.mjs')).href);
  createServer = mod.createServer;
});

/** 原始 HTTP 请求（不经过客户端 URL 规范化，便于发送 `..` 等恶意路径） */
function request(port, method, rawPath, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path: rawPath, headers: headers || {} },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function startServer() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, port: server.address().port };
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** 临时替换 globalThis.fetch 记录上游调用 */
function withStubFetch(handler) {
  const prev = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init: init || {} });
    return handler(String(url), init || {});
  };
  return {
    calls,
    restore() {
      globalThis.fetch = prev;
    }
  };
}

function fakeJsonResponse(body, status, headers) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ 'content-type': 'application/json' }, headers || {})
  });
}

/* ========================================================================== */
/* T14 代理白名单                                                              */
/* ========================================================================== */

test('T14 代理白名单：恶意路径 / 非法方法 / 坏查询一律拒绝且不转发上游', async () => {
  const { server, port } = await startServer();
  const stub = withStubFetch(async () => fakeJsonResponse({ ok: true }));
  try {
    const attacked = [
      ['GET', '/api/../secret', 403],
      ['GET', '/api/v1/public/../../x', 403],
      ['GET', '/api/sn15/v1/public/../../secret', 403],
      ['GET', '/api/sn15/v1/public/./leaderboard', 403],
      ['GET', '/api/sn15/v1/public/%2e%2e/secret', 403],
      ['GET', '/api/sn15/v1/public/leaderboard%5c..%5csecret', 400],
      ['GET', '/api/unknown', 404],
      ['GET', '/api/sn118/api/v1/public/other', 404],
      ['GET', '/api/sn118/api/v1/public/leaderboard?x=1', 403],
      ['GET', '/api/sn15/v1/public/leaderboard?x={a}', 400],
      ['GET', '/api/sn15/v1/public/leaderboard?x=a|b', 400],
      ['POST', '/api/sn15/v1/public/leaderboard', 405],
      ['PUT', '/api/sn118/api/v1/public/leaderboard', 405],
      ['DELETE', '/api/sn51/api/public/v1/nodes', 405],
      ['PATCH', '/app/index.html', 405]
    ];
    for (const [method, rawPath, expected] of attacked) {
      const before = stub.calls.length;
      const res = await request(port, method, rawPath);
      assert.equal(res.status, expected, `${method} ${rawPath}: 期望 ${expected} / 实际 ${res.status}`);
      assert.equal(stub.calls.length, before, `${method} ${rawPath}: 被拒绝的请求不得转发上游`);
      if (expected === 405) assert.equal(res.headers.allow, 'GET, HEAD');
      if (expected === 404) assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8');
    }
  } finally {
    stub.restore();
    await new Promise((r) => server.close(r));
  }
});

test('T14b 代理白名单：合法前缀映射到正确上游（仅 GET）；上游非 200 原样回传', async () => {
  const { server, port } = await startServer();
  let next = null;
  const stub = withStubFetch(async (url, init) => {
    if (typeof next === 'function') return next(url, init);
    return fakeJsonResponse({ url });
  });
  try {
    const cases = [
      ['/api/sn15/v1/public/leaderboard', 'https://api.oroagents.com/v1/public/leaderboard'],
      ['/api/sn15/v1/public/races/current?x=1&y=2', 'https://api.oroagents.com/v1/public/races/current?x=1&y=2'],
      ['/api/sn118/api/v1/public/leaderboard', 'https://dittobench.ai/api/v1/public/leaderboard'],
      ['/api/sn51/api/public/v1/nodes', 'https://lium.io/api/public/v1/nodes']
    ];
    for (const [localPath, upstream] of cases) {
      next = null;
      const before = stub.calls.length;
      const res = await request(port, 'GET', localPath);
      assert.equal(res.status, 200, `${localPath} 应 200`);
      assert.equal(stub.calls.length, before + 1, `${localPath} 应恰好转发一次`);
      const call = stub.calls[stub.calls.length - 1];
      assert.equal(call.url, upstream, `${localPath} 应映射到 ${upstream}`);
      assert.equal(call.init.method, 'GET', '上游永远只发 GET');
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.deepStrictEqual(JSON.parse(res.body), { url: upstream });
    }

    // HEAD：客户端 HEAD 合法，上游仍为 GET，正文为空
    const beforeHead = stub.calls.length;
    const head = await request(port, 'HEAD', '/api/sn15/v1/public/leaderboard');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal(stub.calls.length, beforeHead + 1);
    assert.equal(stub.calls[stub.calls.length - 1].init.method, 'GET');

    // 上游非 200：原样回传状态码与正文（不伪造数据、不改写成 200）
    next = async () => fakeJsonResponse('upstream says no', 503, { 'content-type': 'text/plain' });
    const fail = await request(port, 'GET', '/api/sn15/v1/public/leaderboard');
    assert.equal(fail.status, 503);
    assert.equal(fail.body, 'upstream says no');

    // 上游网络错误：502，不崩溃
    next = async () => {
      throw new Error('ECONNREFUSED');
    };
    const err = await request(port, 'GET', '/api/sn118/api/v1/public/leaderboard');
    assert.equal(err.status, 502);
    assert.match(err.body, /upstream request failed/);

    // 上游超时（TimeoutError）：504
    next = async () => {
      const e = new Error('timed out');
      e.name = 'TimeoutError';
      throw e;
    };
    const to = await request(port, 'GET', '/api/sn15/v1/public/leaderboard');
    assert.equal(to.status, 504);

    // 服务仍然存活
    next = null;
    const after = await request(port, 'GET', '/api/sn15/v1/public/leaderboard');
    assert.equal(after.status, 200);
  } finally {
    stub.restore();
    await new Promise((r) => server.close(r));
  }
});

test('T14c 静态边界：只放行 /app/* 与 /fixtures/*；穿越与 legacy 拒绝', async () => {
  const { server, port } = await startServer();
  try {
    const cases = [
      ['GET', '/app/index.html', 200],
      ['GET', '/app/styles.css', 200],
      ['GET', '/fixtures/manifest.json', 200],
      ['GET', '/', 302],
      ['GET', '/package.json', 404],
      ['GET', '/legacy/poi-pixel-miner/core.js', 404],
      ['GET', '/app/../package.json', 403],
      ['GET', '/app/%2e%2e/package.json', 403],
      ['GET', '/app/%2e%2e%2fpackage.json', 403],
      ['GET', '/app/%2e%2e%5cpackage.json', 400],
      ['GET', '/fixtures/../../Windows/win.ini', 403],
      ['GET', '/app/..%2f..%2fpackage.json', 403],
      ['GET', '/app/nope.js', 404],
      ['GET', '/app/', 404],
      ['GET', '/fixtures/manifest.json%00.txt', 400]
    ];
    for (const [method, rawPath, expected] of cases) {
      const res = await request(port, method, rawPath);
      assert.equal(res.status, expected, `${method} ${rawPath}: 期望 ${expected} / 实际 ${res.status}`);
      if (expected === 302) assert.equal(res.headers.location, '/app/index.html');
      if (expected === 200) assert.equal(res.headers['x-content-type-options'], 'nosniff');
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

/* ========================================================================== */
/* T18 启动冒烟（本地）                                                        */
/* ========================================================================== */

test('T18 启动冒烟：serve 起来后 GET 首页/清单/脚本 200，无异常退出', async () => {
  const { server, port } = await startServer();
  const stub = withStubFetch(async () => fakeJsonResponse({}, 200));
  try {
    const html = await request(port, 'GET', '/app/index.html');
    assert.equal(html.status, 200);
    assert.match(html.headers['content-type'], /^text\/html/);
    assert.ok(html.body.includes('id="stage"'), '首页应包含 320×180 canvas');
    assert.ok(html.body.includes('data-source="sn15"') && html.body.includes('data-source="sn118"'));
    assert.ok(html.body.includes('./main.js'));
    assert.ok(!html.body.includes('__PLACEHOLDER__'));

    const manifest = await request(port, 'GET', '/fixtures/manifest.json');
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers['content-type'], /^application\/json/);
    const parsed = JSON.parse(manifest.body);
    assert.equal(parsed.schema, 'pixelstand.manifest.v1');
    assert.equal(Object.keys(parsed.files).length, 7);

    for (const asset of ['dom.js', 'adapter.js', 'lexicon.js', 'board.js', 'scene.js', 'render.js', 'api.js', 'state.js', 'main.js', 'styles.css']) {
      const r = await request(port, 'GET', '/app/' + asset);
      assert.equal(r.status, 200, `/app/${asset} 应可访问`);
      assert.ok(r.body.length > 100, `/app/${asset} 不应为空`);
    }

    const root = await request(port, 'GET', '/');
    assert.equal(root.status, 302);
    assert.equal(root.headers.location, '/app/index.html');

    // 冒烟过程未触网（上游只有静态夹具与静态文件）
    assert.equal(stub.calls.length, 0, '静态冒烟不应触达上游代理');
    await delay(5);
  } finally {
    stub.restore();
    await new Promise((r) => server.close(r));
  }
});

test('T18b 真实 fixture 可用：静态路由读取的 manifest 与磁盘一致且 7 个文件均存在', async () => {
  const { server, port } = await startServer();
  try {
    const manifestDisk = fixture('manifest.json');
    const res = await request(port, 'GET', '/fixtures/manifest.json');
    assert.deepStrictEqual(JSON.parse(res.body), manifestDisk);
    for (const name of Object.keys(manifestDisk.files)) {
      const f = manifestDisk.files[name];
      assert.ok(f.bytes > 0, `${name} 应有字节数`);
      const r = await request(port, 'HEAD', '/fixtures/' + encodeURIComponent(name));
      assert.equal(r.status, 200, `HEAD /fixtures/${name} 应 200`);
      assert.equal(Number(r.headers['content-length']), f.bytes, `${name} 的 content-length 应与 manifest.bytes 一致`);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});
