/**
 * 로컬 종단(E2E) 테스트 — 러너 없이 node 스크립트로 실행.
 *
 *   node test-app.js   (또는 npm test)
 *
 * dev-server.js 를 격리된 임시 저장소로 띄운 뒤, Playwright 로
 * 로드/읽기전용 · 로그인 · CRUD · 동시편집 · 재시작 후 영속성을 확인합니다.
 * 하나라도 실패하면 비정상 종료(exit 1).
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const APP = `${BASE}/?pollMs=1000`;
const PASSWORD = 'test1234';
const STORE = path.join(os.tmpdir(), `retreat-test-${process.pid}-${Date.now()}.json`);

const childEnv = {
  ...process.env,
  PORT: String(PORT),
  EDIT_PASSWORD: PASSWORD,
  LOCAL_STORE_FILE: STORE,
  NAMESPACE: `test-${process.pid}`,
};

let failures = 0;
function ok(cond, msg) {
  if (cond) { console.log(`  ✓ ${msg}`); }
  else { failures++; console.error(`  ✗ ${msg}`); }
}
async function run(name, fn) {
  console.log(`\n▶ ${name}`);
  try { await fn(); }
  catch (e) { failures++; console.error(`  ✗ 예외: ${e && e.message}`); }
}

function startServer() {
  const proc = spawn(process.execPath, ['dev-server.js'], {
    cwd: __dirname, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', (d) => process.env.DEBUG && process.stderr.write(d));
  return proc;
}
async function waitReady(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { const r = await fetch(`${BASE}/api/items`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('dev-server 가 시간 안에 뜨지 않았습니다');
}
function stopServer(proc) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null) return resolve();
    proc.once('exit', () => resolve());
    proc.kill();
  });
}
const apiItems = () => fetch(`${BASE}/api/items`).then((r) => r.json());

let browser, server;
try {
  server = startServer();
  await waitReady();
  browser = await chromium.launch();

  // ── 1. 최초 로드: 87개 · 읽기 전용 ────────────────────────────
  const viewer = await browser.newContext();
  const p = await viewer.newPage();
  await run('최초 로드 — 87개 항목, 읽기 전용', async () => {
    await p.goto(APP);
    await p.waitForSelector('.row');
    const rows = await p.locator('.row').count();
    ok(rows === 87, `행 ${rows}개 (기대 87)`);
    ok(await p.locator('body.read-only').count() === 1, 'body.read-only 적용됨');
    ok(!(await p.locator('#addBtn').isVisible()), '읽기 전용에서 물품추가 버튼 숨김');
    ok((await p.locator('#authBtn').textContent()).includes('로그인'), 'authBtn = "수정하려면 로그인"');
  });

  // ── 2. 로그인: 오답 실패 → 정답 성공 ─────────────────────────
  await run('로그인 — 오답 실패, 정답 성공', async () => {
    await p.click('#authBtn');
    await p.waitForSelector('#loginScrim.open');
    await p.fill('#lgPw', 'wrong-pass');
    await p.click('#lgSubmit');
    await p.waitForSelector('#lgErr.on');
    ok(await p.locator('body.read-only').count() === 1, '오답 후 여전히 읽기 전용');
    await p.fill('#lgPw', PASSWORD);
    await p.click('#lgSubmit');
    await p.waitForSelector('body:not(.read-only)');
    ok(await p.locator('body.read-only').count() === 0, '정답 후 편집 모드');
    ok(await p.locator('#addBtn').isVisible(), '물품추가 버튼 노출');
    ok((await p.locator('#authBtn').textContent()).includes('로그아웃'), 'authBtn = "로그아웃"');
  });

  // ── 3. CRUD: 생성·수정·상태순환·삭제가 DOM+API 반영 ──────────
  await run('생성 — 새 품목 추가', async () => {
    await p.click('#addBtn');
    await p.waitForSelector('#edScrim.open');
    await p.fill('#f-name', '테스트품목');
    await p.fill('#f-qty', '3개');
    await p.click('#edSave');
    await p.waitForSelector('.nm >> text=테스트품목');
    const data = await apiItems();
    ok(data.items.length === 88, `API 항목 ${data.items.length}개 (기대 88)`);
    ok(data.items.some((i) => i.name === '테스트품목'), 'API 에 새 품목 존재');
  });

  await run('수정 — 이름 변경', async () => {
    const row = p.locator('.row', { has: p.locator('.nm', { hasText: '테스트품목' }) });
    await row.locator('[data-act="edit"]').click();
    await p.waitForSelector('#edScrim.open');
    await p.fill('#f-name', '수정된품목');
    await p.click('#edSave');
    await p.waitForSelector('.nm >> text=수정된품목');
    const data = await apiItems();
    ok(data.items.some((i) => i.name === '수정된품목'), 'API 에 수정된 이름 반영');
    ok(!data.items.some((i) => i.name === '테스트품목'), '옛 이름은 사라짐');
  });

  await run('상태 순환 — 미준비 → 구매필요', async () => {
    const row = p.locator('.row', { has: p.locator('.nm', { hasText: '수정된품목' }) });
    const btn = row.locator('.status');
    ok((await btn.getAttribute('class')).includes('todo'), '초기 상태 todo');
    await btn.click();
    await p.waitForSelector('.row:has(.nm:text-is("수정된품목")) .status.buy');
    const data = await apiItems();
    const it = data.items.find((i) => i.name === '수정된품목');
    ok(it && it.status === 'buy', `API 상태 = ${it && it.status} (기대 buy)`);
  });

  await run('삭제 — 항목 제거', async () => {
    const row = p.locator('.row', { has: p.locator('.nm', { hasText: '수정된품목' }) });
    await row.locator('[data-act="del"]').click();
    await p.waitForSelector('#cfScrim.open');
    await p.click('#cfYes');
    await p.waitForSelector('.nm >> text=수정된품목', { state: 'detached' });
    const data = await apiItems();
    ok(data.items.length === 87, `API 항목 ${data.items.length}개 (기대 87)`);
    ok(!data.items.some((i) => i.name === '수정된품목'), 'API 에서 삭제됨');
  });

  // ── 4. 동시 편집: 두 번째 열람자가 폴링 후 변경 감지 ─────────
  await run('동시 편집 — 두 번째 탭이 변경 감지', async () => {
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(APP);
    await p2.waitForSelector('.row');
    ok(await p2.locator('body.read-only').count() === 1, '두 번째 탭은 열람자(읽기 전용)');
    // 편집자(p)가 새 항목 추가
    await p.click('#addBtn');
    await p.waitForSelector('#edScrim.open');
    await p.fill('#f-name', '동시테스트');
    await p.click('#edSave');
    await p.waitForSelector('.nm >> text=동시테스트');
    // 두 번째 탭은 폴링(1초)으로 반영되어야 함
    await p2.waitForSelector('.nm >> text=동시테스트', { timeout: 8000 });
    ok(true, '두 번째 탭에 폴링으로 반영됨');
    await ctx2.close();
  });

  // ── 5. 재시작 후 영속성 ──────────────────────────────────────
  await run('영속성 — dev-server 재시작 후 데이터 유지', async () => {
    const before = await apiItems();
    await stopServer(server);
    server = startServer();
    await waitReady();
    const after = await apiItems();
    ok(after.items.length === before.items.length, `재시작 후 ${after.items.length}개 (이전 ${before.items.length})`);
    ok(after.items.some((i) => i.name === '동시테스트'), '재시작 후 "동시테스트" 유지');
    await p.reload();
    await p.waitForSelector('.nm >> text=동시테스트');
    ok(true, '재로드 화면에도 항목 표시');
  });

} catch (e) {
  failures++;
  console.error('\n치명적 오류:', e);
} finally {
  if (browser) await browser.close().catch(() => {});
  await stopServer(server);
  await rm(STORE, { force: true }).catch(() => {});
}

console.log(`\n${failures === 0 ? '✅ 모든 테스트 통과' : `❌ 실패 ${failures}건`}`);
process.exit(failures === 0 ? 0 : 1);
