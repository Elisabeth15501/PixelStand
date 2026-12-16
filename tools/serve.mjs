#!/usr/bin/env node
/* tools/serve.mjs — 本地静态服务器（Day 0：仅静态文件；/api/* 反向代理是 Day 3 任务）
 *
 * 监听：127.0.0.1:8787（可用环境变量 PORT 覆盖），不监听 0.0.0.0。
 * 方法：仅 GET / HEAD；其余 405。
 * 静态范围：只允许 /app/* 与 /fixtures/*；拒绝 .. 穿越、编码穿越、空字节。
 * 代理：/api/* 在 Day 3 接入，当前返回 501，不做任何转发。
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
function resolveStatic(rawPathname) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    return { ok: false, status: 400, message: 'bad path' };
  }
  if (pathname.includes('\0')) return { ok: false, status: 400, message: 'bad path' };
  const segments = pathname.split('/');
  if (segments.some((s) => s === '..' || s === '.')) {
    return { ok: false, status: 403, message: 'forbidden' };
  }
  const top = segments[1];
  if (!ALLOWED_DIRS.has(top)) return { ok: false, status: 404, message: 'not found' };

  const filePath = path.resolve(ROOT, '.' + pathname);
  if (!filePath.startsWith(ROOT + path.sep)) {
    return { ok: false, status: 403, message: 'forbidden' };
  }
  return { ok: true, filePath };
}

export function createServer() {
  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      send(res, 400, 'bad request');
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      send(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
      return;
    }

    if (url.pathname === '/') {
      res.writeHead(302, { Location: '/app/index.html' });
      res.end();
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      send(res, 501, 'api proxy is not implemented yet (planned Day 3)');
      return;
    }

    const resolved = resolveStatic(url.pathname);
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
    console.log(`[serve] PixelStand 静态骨架已启动：http://${HOST}:${PORT}/app/index.html`);
    console.log('[serve] 仅静态文件；/api/* 代理待 Day 3 接入。按 Ctrl+C 停止。');
  });
}
