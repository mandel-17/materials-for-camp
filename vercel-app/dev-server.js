/**
 * 로컬 개발 서버 (무의존성, node:http).
 *
 * Vercel 서버리스 핸들러(api/*.js)를 그대로 불러와 로컬에서 돌립니다.
 * 핸들러는 res.status(n).json(obj) 형태를 쓰므로 얇은 shim만 붙입니다.
 *
 * 중요: lib/store.js 는 import 시점에 LOCAL_STORE_FILE 을 읽으므로,
 * env 를 먼저 설정한 뒤에 핸들러를 "동적 import" 해야 합니다.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// 로컬 기본값 — 핸들러 import 전에 설정
if (!process.env.EDIT_PASSWORD) {
  process.env.EDIT_PASSWORD = 'test1234';
  console.warn('[dev] EDIT_PASSWORD 미설정 → 개발용 기본값 "test1234" 사용');
}
if (!process.env.LOCAL_STORE_FILE) {
  process.env.LOCAL_STORE_FILE = path.join(__dirname, '.local-store.json');
}

const { default: itemsHandler } = await import('./api/items.js');
const { default: authHandler } = await import('./api/auth.js');

/** node res 에 Express 없이 status()/json() 만 얹는다 */
function shim(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  return res;
}

const CT = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  shim(res);
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/api/items') return void await itemsHandler(req, res);
    if (pathname === '/api/auth') return void await authHandler(req, res);

    // 정적 파일 (public/)
    const rel = pathname === '/' ? '/index.html' : pathname;
    if (rel === '/favicon.ico') { res.status(204).end(); return; }
    // 경로 이탈 방지
    const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
    const file = path.join(__dirname, 'public', safe);
    if (!file.startsWith(path.join(__dirname, 'public'))) { res.status(403).end('Forbidden'); return; }
    try {
      const buf = await readFile(file);
      res.setHeader('Content-Type', CT[path.extname(file)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(buf);
    } catch {
      res.status(404).end('Not found');
    }
  } catch (e) {
    console.error('[dev-server]', e);
    if (!res.headersSent) res.status(500).json({ error: 'dev-server 오류' });
  }
});

server.listen(PORT, () => {
  console.log(`listening on http://localhost:${PORT}`);
  console.log(`  저장소: ${process.env.LOCAL_STORE_FILE}`);
  console.log(`  수정 비밀번호: ${process.env.EDIT_PASSWORD}`);
});
