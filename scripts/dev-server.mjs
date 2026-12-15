#!/usr/bin/env node
// Máy chủ phát triển cục bộ đầy đủ (tĩnh + /music + /ai + /cloud-delete) thay cho live-server thuần.
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadServerEnv } from '../lib/server-secrets.mjs';
import { handleMusicRequest } from '../lib/music-core.mjs';
import { handleAi } from '../lib/ai-core.mjs';
import { handleAppDownloadRequest } from '../lib/mobile-download-core.mjs';
import { handleProctorAlertRequest } from '../lib/proctor-alert-core.mjs';
import { redisFromEnv } from '../lib/redis-kv.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.db': 'application/octet-stream',
  '.task': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
  '.mobileconfig': 'application/x-apple-aspen-config',
  '.plist': 'application/xml; charset=utf-8',
  '.ipa': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const BLOCKED_PREFIXES = ['/lib/', '/.git/', '/.env', '/.data/', '/node_modules/', '/services/', '/tests/'];

function toWebHeaders(rawHeaders) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(rawHeaders || {})) {
    if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  }
  return headers;
}

async function readReqBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return undefined;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 5_500_000) break;
    chunks.push(c);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function sendWebResponse(res, r) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await r.arrayBuffer()));
}

export function createDevServer({ rootDir = ROOT_DIR } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host || '127.0.0.1:3000');
      const fullUrl = new URL(req.url || '/', `http://${host}`);
      const pathname = fullUrl.pathname;

      if (pathname === '/music' || pathname === '/music/' || pathname === '/api/music') {
        const env = await loadServerEnv(process.env, { rootDir });
        const webReq = new Request(fullUrl.toString(), {
          method: req.method,
          headers: toWebHeaders(req.headers),
        });
        const r = await handleMusicRequest(webReq, env);
        await sendWebResponse(res, r);
        return;
      }

      const appDownloadShortcuts = {
        '/downloads/mathtutor-android.apk': 'action=apk',
        '/downloads/MathTutor-iOS.mobileconfig': 'action=ios-profile&mode=webclip',
        '/downloads/MathTutor-iOS-DNS.mobileconfig': 'action=ios-profile&mode=dns-webclip',
        '/downloads/MathTutor-DNS-Only.mobileconfig': 'action=ios-profile&mode=dns-only',
        '/downloads/manifest.plist': 'action=ios-manifest',
      };
      if (pathname === '/app-download' || pathname === '/app-download/' || pathname === '/api/app-download' || Object.prototype.hasOwnProperty.call(appDownloadShortcuts, pathname)) {
        const env = await loadServerEnv(process.env, { rootDir });
        const mappedUrl = new URL(fullUrl.toString());
        if (appDownloadShortcuts[pathname]) {
          const extra = new URLSearchParams(appDownloadShortcuts[pathname]);
          extra.forEach((v, k) => { if (!mappedUrl.searchParams.has(k)) mappedUrl.searchParams.set(k, v); });
        }
        const webReq = new Request(mappedUrl.toString(), {
          method: req.method,
          headers: toWebHeaders(req.headers),
        });
        const r = await handleAppDownloadRequest(webReq, env, { rootDir });
        await sendWebResponse(res, r);
        return;
      }

      if (pathname === '/ai' || pathname === '/ai/' || pathname.startsWith('/ai/admin/') || pathname === '/api/ai') {
        const env = await loadServerEnv(process.env, { rootDir });
        const aiEnv = { ...env, MT_KV: redisFromEnv(env) || undefined };
        const sub = pathname.startsWith('/ai/admin/') ? pathname.slice('/ai/admin/'.length) : '';
        const aiUrl = sub ? `http://${host}/ai/admin/${sub}${fullUrl.search}` : `http://${host}/ai${fullUrl.search}`;
        const webReq = new Request(aiUrl, {
          method: req.method,
          headers: toWebHeaders(req.headers),
          body: await readReqBody(req),
        });
        const r = await handleAi(webReq, aiEnv);
        await sendWebResponse(res, r);
        return;
      }

      if (pathname === '/cloud-delete' || pathname === '/api/cloud-delete') {
        const { default: cloudDeleteHandler } = await import('../api/cloud-delete.js');
        await cloudDeleteHandler(req, res);
        return;
      }

      if (pathname === '/proctor-alert' || pathname === '/proctor-alert/' || pathname === '/api/proctor-alert') {
        const env = await loadServerEnv(process.env, { rootDir });
        const proctorEnv = { ...env, MT_KV: redisFromEnv(env) || undefined };
        const webReq = new Request(fullUrl.toString(), {
          method: req.method,
          headers: toWebHeaders(req.headers),
          body: await readReqBody(req),
        });
        const r = await handleProctorAlertRequest(webReq, proctorEnv, { rootDir });
        await sendWebResponse(res, r);
        return;
      }

      const decodedPath = decodeURIComponent(pathname);
      if (BLOCKED_PREFIXES.some((p) => decodedPath.toLowerCase().startsWith(p))) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      let relPath = decodedPath.replace(/^\/+/, '');
      if (!relPath) relPath = 'index.html';
      let absPath = path.resolve(rootDir, relPath);
      if (!absPath.startsWith(rootDir)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      if (!existsSync(absPath) || (await fs.stat(absPath)).isDirectory()) {
        const withHtml = path.join(absPath, 'index.html');
        if (existsSync(withHtml)) absPath = withHtml;
        else absPath = path.join(rootDir, 'index.html');
      }

      const ext = path.extname(absPath).toLowerCase();
      res.statusCode = 200;
      res.setHeader('content-type', MIME_TYPES[ext] || 'application/octet-stream');
      res.setHeader('cache-control', 'no-cache');
      const buf = await fs.readFile(absPath);
      res.end(buf);
    } catch (e) {
      console.error('[dev-server]', e);
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Lỗi máy chủ cục bộ: ' + String((e && e.message) || e) }));
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createDevServer();
  server.listen(port, host, () => {
    console.log(`MathTutor Dev Server đang chạy tại http://${host}:${port} (đã bật /music, /ai, /cloud-delete)`);
  });
}
