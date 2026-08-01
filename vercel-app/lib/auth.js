/**
 * 공통 비밀번호 방식 인증.
 *
 * 목록 조회는 누구나 가능하고, 수정은 EDIT_PASSWORD 를 아는 사람만 가능합니다.
 * 비밀번호 자체는 쿠키에 담지 않고, 비밀번호를 키로 만든 HMAC 값만 담습니다.
 * 따라서 쿠키가 새어나가도 비밀번호는 드러나지 않고, 비밀번호를 바꾸면
 * 기존에 발급된 쿠키는 전부 무효가 됩니다.
 */
import crypto from 'node:crypto';

const COOKIE = 'retreat_edit';
const STAMP = 'retreat-editor-v1';
const MAX_AGE = 60 * 60 * 24 * 30; // 30일

export const passwordConfigured = () => Boolean(process.env.EDIT_PASSWORD);

function tokenFor(password) {
  return crypto.createHmac('sha256', password).update(STAMP).digest('base64url');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function readCookies(req) {
  if (req.cookies && typeof req.cookies === 'object') return req.cookies;
  const out = {};
  const raw = req.headers?.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** 이 요청이 수정 권한을 가졌는지 */
export function canEdit(req) {
  const pw = process.env.EDIT_PASSWORD;
  if (!pw) return false;
  const got = readCookies(req)[COOKIE];
  if (!got) return false;
  return safeEqual(got, tokenFor(pw));
}

/** 비밀번호가 맞으면 쿠키를 심고 true */
export function login(req, res, password) {
  const pw = process.env.EDIT_PASSWORD;
  if (!pw) return false;
  if (!safeEqual(String(password ?? ''), pw)) return false;
  const secure = (req.headers?.['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${tokenFor(pw)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`
  );
  return true;
}

export function logout(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/**
 * 비밀번호 무차별 대입을 늦추는 아주 단순한 제한.
 * 서버리스라 인스턴스마다 따로 세지만, 없는 것보다는 낫습니다.
 */
const attempts = new Map();
export function throttle(key) {
  const now = Date.now();
  const rec = attempts.get(key) || { n: 0, until: 0 };
  if (rec.until > now) return Math.ceil((rec.until - now) / 1000);
  rec.n += 1;
  if (rec.n >= 5) {
    rec.n = 0;
    rec.until = now + 60_000;
    attempts.set(key, rec);
    return 60;
  }
  attempts.set(key, rec);
  return 0;
}
export function throttleClear(key) {
  attempts.delete(key);
}
