#!/usr/bin/env node
/* tools/serve.mjs — 本地静态服务器 + 多源只读代理（Day 3）
 *
 * 监听：127.0.0.1:8787（可用环境变量 PORT 覆盖），永不监听 0.0.0.0。
 * 方法：仅 GET / HEAD；其余 405。代理永远只发 GET。
 * 静态范围：只允许 /app/* 与 /fixtures/*；拒绝 .. / %2e%2e / 反斜杠 / 空字节 / 双斜杠。
 * 代理白名单（M2 §4.2）：
 *   /api/sn15/v1/public/<path>          -> https://api.oroagents.com/v1/public/<path>
 *   /api/sn118/api/v1/public/leaderboard -> https://dittobench.ai/api/v1/public/leaderboard
 *   /api/sn51/api/public/v1/<path>      -> https://lium.io/api/public/v1/<path>   （Market，Day 4 接入词表/看台）
 *   其余 /api/* 一律 404，不转发；查询串只允许 [A-Za-z0-9_=&%.+-]。
 *   上游超时 10s；上游非 200 原样回传状态码与正文（不伪造数据）；不转发任何凭据 / Set-Cookie。
 *
 * 用法：node tools/serve.mjs  ->  http://127.0.0.1:8787/app/index.html
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 8787;
const ALLOWED_DIRS = new Set(['app', 'fixtures']);
const UPSTREAM_TIMEOUT_MS = 10000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
};

// 只读代理白名单：正则捕获完整路径（已解码），返回上游 URL
const PROXY_RULES = [
  {
    name: 'sn15',
    pattern: /^\/api\/sn15\/v1\/public\/([A-Za-z0-9._~/-]+)$/,
    toUpstream: (m) => `https://api.oroagents.com/v1/public/${m[1]}`,
    allowQuery: true
  },
  {
    name: 'sn118',
    pattern: /^\/api\/sn118\/api\/v1\/public\/leaderboard$/,
    toUpstream: () => 'https://dittobench.ai/api/v1/public/leaderboard',
    allowQuery: false
  },
  {
    name: 'sn51',
    pattern: /^\/api\/sn51\/api\/public\/v1\/([A-Za-z0-9._~/-]+)$/,
    toUpstream: (m) => `https://lium.io/api/public/v1/${m[1]}`,
    allowQuery: true
  }
];

const QUERY_RE = /^[A-Za-z0-9_=&%.+-]*$/;

function send(res, status, body, extraHeaders) {
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  };
  res.writeHead(status, headers);
  res.end(body);
}

/**
 * 解析并通过白名单校验静态路径。
 * @returns {{ ok: true, filePath: string } | { ok: false, status: number, message: string }}
 */
function resolveStatic(decodedPathname) {
  if (decodedPathname.includes('\0') || decodedPathname.includes('\\')) {
    return { ok: false, status: 400, message: 'bad path' };
  }
  const segments = decodedPathname.split('/');
  if (segments.some((s) => s === '..' || s === '.')) {
    return { ok: false, status: 403, message: 'forbidden' };
  }
  const top = segments[1];
  if (!ALLOWED_DIRS.has(top)) return { ok: false, status: 404, message: 'not found' };

  const filePath = path.resolve(ROOT, '.' + decodedPathname);
  if (!filePath.startsWith(ROOT + path.sep)) {
    return { ok: false, status: 403, message: 'forbidden' };
  }
  return { ok: true, filePath };
}

/**
 * 代理路由解析。返回 { ok:true, upstream } 或 { ok:false, status, message }。
 */
function resolveProxy(decodedPathname, rawSearch) {
  if (decodedPathname.includes('\0') || decodedPathname.includes('\\')) {
    return { ok: false, status: 400, message: 'bad path' };
  }
  const segments = decodedPathname.split('/');
  if (segments.some((s) => s === '..' || s === '.')) {
    return { ok: false, status: 403, message: 'forbidden' };
  }
  for (const rule of PROXY_RULES) {
    const m = rule.pattern.exec(decodedPathname);
    if (!m) continue;
    let upstream = rule.toUpstream(m);
    const query = rawSearch ? rawSearch.slice(1) : '';
    if (query) {
      if (!rule.allowQuery) return { ok: false, status: 403, message: 'query not allowed' };
      if (!QUERY_RE.test(query)) return { ok: false, status: 400, message: 'bad query' };
      upstream += '?' + query;
    }
    return { ok: true, upstream, name: rule.name };
  }
  return { ok: false, status: 404, message: 'unknown api route' };
}

async function proxyRequest(upstream, res, method) {
  let upstreamRes;
  try {
    upstreamRes = await fetch(upstream, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PixelStand-proxy/0.1 (read-only; unofficial)'
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
  } catch (err) {
    const code = err && err.name === 'TimeoutError' ? 504 : 502;
    send(res, code, `upstream request failed: ${err && err.message ? err.message : 'unknown'}`);
    return;
  }
  let body;
  try {
    body = Buffer.from(await upstreamRes.arrayBuffer());
  } catch {
    send(res, 502, 'upstream body read failed');
    return;
  }
  const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
  res.writeHead(upstreamRes.status, {
    'Content-Type': contentType,
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

export function createServer() {
  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    const rawUrl = req.url || '/';
    const methodOk = method === 'GET' || method === 'HEAD';

    // 原始路径（不先经过 URL 规范化，以便识别 /api/../secret 这类穿越）
    const qIdx = rawUrl.indexOf('?');
    const rawPathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
    const rawSearch = qIdx >= 0 ? rawUrl.slice(qIdx) : '';

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPathname);
    } catch {
      send(res, 400, 'bad path');
      return;
    }

    if (!methodOk) {
      send(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
      return;
    }

    if (decodedPath === '/') {
      res.writeHead(302, { Location: '/app/index.html' });
      res.end();
      return;
    }

    if (decodedPath.startsWith('/api/')) {
      const routed = resolveProxy(decodedPath, rawSearch);
      if (!routed.ok) {
        send(res, routed.status, routed.message);
        return;
      }
      proxyRequest(routed.upstream, res, method).catch(() => {
        if (!res.headersSent) send(res, 502, 'proxy error');
        else res.destroy();
      });
      return;
    }

    const resolved = resolveStatic(decodedPath);
    if (!resolved.ok) {
      send(res, resolved.status, resolved.message);
      return;
    }

    let stat;
    try {
      stat = fs.statSync(resolved.filePath);
    } catch {
      send(res, 404, 'not found');
      return;
    }
    if (!stat.isFile()) {
      send(res, 404, 'not found');
      return;
    }

    const ext = path.extname(resolved.filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff'
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(resolved.filePath).on('error', () => res.destroy()).pipe(res);
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createServer();
  server.on('error', (err) => {
    console.error(`[serve] 启动失败：${err.code || err.message}`);
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => {
    console.log(`[serve] PixelStand 已启动：http://${HOST}:${PORT}/app/index.html`);
    console.log('[serve] 静态：/app/* 与 /fixtures/*；只读代理：/api/sn15|sn118|sn51/*（仅 GET/HEAD）。按 Ctrl+C 停止。');
  });
}
