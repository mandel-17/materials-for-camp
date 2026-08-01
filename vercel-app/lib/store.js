/**
 * 데이터 저장소.
 *
 * 배포 환경에서는 Upstash Redis(REST)를 씁니다. Vercel의 Storage 연결이
 * 주입해 주는 환경변수 이름이 상황에 따라 다르므로(UPSTASH_… / KV_… / REDIS_…)
 * 셋 중 아무거나 있으면 인식하도록 했습니다.
 *
 * 접속 정보가 하나도 없으면 임시 파일 기반 저장소로 떨어집니다.
 * 로컬 개발·테스트 전용이며, 배포 환경에서는 절대 이 경로를 타면 안 됩니다.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SEED = require('./seed.json');

const NS = process.env.NAMESPACE || 'retreat2026';
const K = {
  items: `${NS}:items`,
  meta: `${NS}:meta`,
  cats: `${NS}:cats`,
  seq: `${NS}:seq`,
  rev: `${NS}:rev`,
};

function credentials() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    process.env.REDIS_REST_URL ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.REDIS_REST_TOKEN ||
    '';
  return url && token ? { url, token } : null;
}

export const usingRedis = () => credentials() !== null;

let clientPromise = null;
async function redis() {
  if (!clientPromise) {
    const creds = credentials();
    clientPromise = import('@upstash/redis').then(({ Redis }) => new Redis(creds));
  }
  return clientPromise;
}

/* ── 로컬 개발용 파일 저장소 ─────────────────────────────── */

const LOCAL_FILE = process.env.LOCAL_STORE_FILE || path.join(os.tmpdir(), `${NS}-local.json`);

async function localRead() {
  try {
    return JSON.parse(await fs.readFile(LOCAL_FILE, 'utf8'));
  } catch {
    return null;
  }
}
async function localWrite(db) {
  await fs.writeFile(LOCAL_FILE, JSON.stringify(db), 'utf8');
}

/* ── 공통 ───────────────────────────────────────────────── */

function freshSeed() {
  return {
    items: SEED.items.map((it) => ({ ...it })),
    cats: SEED.cats.slice(),
    meta: { ...SEED.meta },
    seq: SEED.items.reduce((m, i) => Math.max(m, i.id), 0),
    rev: 1,
  };
}

/** 저장소가 비어 있으면 기본 목록(87개)을 한 번 심습니다. */
async function ensureSeeded() {
  if (!usingRedis()) {
    let db = await localRead();
    if (!db) {
      db = freshSeed();
      await localWrite(db);
    }
    return db;
  }
  const r = await redis();
  const exists = await r.exists(K.items);
  if (!exists) {
    const s = freshSeed();
    const entries = {};
    for (const it of s.items) entries[String(it.id)] = JSON.stringify(it);
    // 동시에 두 요청이 들어와도 한 쪽만 심도록: 이미 생겼으면 덮지 않음
    const claimed = await r.setnx(`${K.items}:seeding`, '1');
    if (claimed) {
      await r.hset(K.items, entries);
      await r.set(K.cats, JSON.stringify(s.cats));
      await r.set(K.meta, JSON.stringify(s.meta));
      await r.set(K.seq, s.seq);
      await r.set(K.rev, s.rev);
    }
  }
  return null;
}

function normalize(raw, fallbackId) {
  const STATUSES = ['todo', 'buy', 'done'];
  const s = String(raw?.status || 'todo');
  return {
    id: Number(raw?.id) || fallbackId,
    cat: String(raw?.cat || '기타').slice(0, 40),
    name: String(raw?.name || '').slice(0, 120),
    qty: String(raw?.qty || '').slice(0, 60),
    owner: String(raw?.owner || '').slice(0, 40),
    place: String(raw?.place || '').slice(0, 80),
    note: String(raw?.note || '').slice(0, 500),
    status: STATUSES.includes(s) ? s : 'todo',
    sug: raw?.sug ? 1 : 0,
  };
}

/* ── 공개 API ───────────────────────────────────────────── */

export async function readAll() {
  const local = await ensureSeeded();
  if (local) {
    return { items: local.items, cats: local.cats, meta: local.meta, rev: local.rev };
  }
  const r = await redis();
  const [rawItems, cats, meta, rev] = await Promise.all([
    r.hgetall(K.items),
    r.get(K.cats),
    r.get(K.meta),
    r.get(K.rev),
  ]);
  const items = Object.values(rawItems || {}).map((v) =>
    typeof v === 'string' ? JSON.parse(v) : v
  );
  items.sort((a, b) => a.id - b.id);
  return {
    items,
    cats: parse(cats) || SEED.cats.slice(),
    meta: parse(meta) || { ...SEED.meta },
    rev: Number(rev) || 1,
  };
}

function parse(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

export async function createItem(raw) {
  if (!usingRedis()) {
    const db = (await localRead()) || freshSeed();
    const item = normalize(raw, ++db.seq);
    item.id = db.seq;
    db.items.push(item);
    if (item.cat && !db.cats.includes(item.cat)) db.cats.push(item.cat);
    db.rev++;
    await localWrite(db);
    return { item, rev: db.rev };
  }
  const r = await redis();
  const id = await r.incr(K.seq);
  const item = normalize(raw, id);
  item.id = id;
  await r.hset(K.items, { [String(id)]: JSON.stringify(item) });
  await addCat(item.cat);
  const rev = await r.incr(K.rev);
  return { item, rev };
}

export async function updateItem(id, raw) {
  id = Number(id);
  if (!usingRedis()) {
    const db = (await localRead()) || freshSeed();
    const idx = db.items.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    const item = normalize({ ...db.items[idx], ...raw, id }, id);
    db.items[idx] = item;
    if (item.cat && !db.cats.includes(item.cat)) db.cats.push(item.cat);
    db.rev++;
    await localWrite(db);
    return { item, rev: db.rev };
  }
  const r = await redis();
  const cur = await r.hget(K.items, String(id));
  if (cur == null) return null;
  const prev = typeof cur === 'string' ? JSON.parse(cur) : cur;
  const item = normalize({ ...prev, ...raw, id }, id);
  await r.hset(K.items, { [String(id)]: JSON.stringify(item) });
  await addCat(item.cat);
  const rev = await r.incr(K.rev);
  return { item, rev };
}

export async function deleteItem(id) {
  id = Number(id);
  if (!usingRedis()) {
    const db = (await localRead()) || freshSeed();
    const idx = db.items.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    db.items.splice(idx, 1);
    db.rev++;
    await localWrite(db);
    return { rev: db.rev };
  }
  const r = await redis();
  const removed = await r.hdel(K.items, String(id));
  if (!removed) return null;
  const rev = await r.incr(K.rev);
  return { rev };
}

export async function saveMeta(raw) {
  const meta = {
    date: String(raw?.date || '').slice(0, 60),
    place: String(raw?.place || '').slice(0, 60),
    count: String(raw?.count || '').slice(0, 30),
    lead: String(raw?.lead || '').slice(0, 30),
  };
  if (!usingRedis()) {
    const db = (await localRead()) || freshSeed();
    db.meta = meta;
    db.rev++;
    await localWrite(db);
    return { meta, rev: db.rev };
  }
  const r = await redis();
  await r.set(K.meta, JSON.stringify(meta));
  const rev = await r.incr(K.rev);
  return { meta, rev };
}

async function addCat(cat) {
  if (!cat) return;
  const r = await redis();
  const cats = parse(await r.get(K.cats)) || SEED.cats.slice();
  if (!cats.includes(cat)) {
    cats.push(cat);
    await r.set(K.cats, JSON.stringify(cats));
  }
}

/** 기본 목록으로 되돌리기 (수정 권한 필요) */
export async function resetAll() {
  const s = freshSeed();
  if (!usingRedis()) {
    const db = (await localRead()) || freshSeed();
    s.rev = db.rev + 1;
    await localWrite(s);
    return { rev: s.rev };
  }
  const r = await redis();
  const entries = {};
  for (const it of s.items) entries[String(it.id)] = JSON.stringify(it);
  await r.del(K.items);
  await r.hset(K.items, entries);
  await r.set(K.cats, JSON.stringify(s.cats));
  await r.set(K.meta, JSON.stringify(s.meta));
  await r.set(K.seq, s.seq);
  const rev = await r.incr(K.rev);
  return { rev };
}
