import { canEdit, login, logout, passwordConfigured, throttle, throttleClear } from '../lib/auth.js';
import { readBody } from './_body.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const method = req.method || 'GET';

  if (method === 'GET') {
    return res.status(200).json({
      canEdit: canEdit(req),
      passwordConfigured: passwordConfigured(),
    });
  }

  if (method === 'POST') {
    if (!passwordConfigured()) {
      return res.status(503).json({
        error: 'EDIT_PASSWORD 환경변수가 아직 설정되지 않았습니다. Vercel 프로젝트 설정에서 추가한 뒤 다시 배포해주세요.',
        code: 'no_password',
      });
    }
    const ip =
      (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const wait = throttle(ip);
    if (wait) {
      return res
        .status(429)
        .json({ error: `비밀번호를 여러 번 틀렸습니다. ${wait}초 후에 다시 시도해주세요.` });
    }

    let body;
    try {
      body = await readBody(req);
    } catch {
      return res.status(400).json({ error: '요청을 읽지 못했습니다.' });
    }

    if (!login(req, res, body.password)) {
      return res.status(401).json({ error: '비밀번호가 맞지 않습니다.' });
    }
    throttleClear(ip);
    return res.status(200).json({ canEdit: true });
  }

  if (method === 'DELETE') {
    logout(res);
    return res.status(200).json({ canEdit: false });
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ error: '지원하지 않는 방식입니다.' });
}
