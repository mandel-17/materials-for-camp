import { readAll, createItem, updateItem, deleteItem, saveMeta, resetAll, usingRedis } from '../lib/store.js';
import { canEdit, passwordConfigured } from '../lib/auth.js';
import { readBody } from './_body.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const url = new URL(req.url, 'http://localhost');
  const q = url.searchParams;
  const method = req.method || 'GET';

  try {
    /* ── 조회: 누구나 ─────────────────────────────────── */
    if (method === 'GET') {
      const data = await readAll();
      return res.status(200).json({
        ...data,
        canEdit: canEdit(req),
        passwordConfigured: passwordConfigured(),
        persistent: usingRedis(),
      });
    }

    /* ── 아래부터는 수정 권한 필요 ───────────────────── */
    if (!passwordConfigured()) {
      return res.status(503).json({
        error: 'EDIT_PASSWORD 환경변수가 설정되지 않아 수정할 수 없습니다. Vercel 프로젝트 설정에서 추가한 뒤 다시 배포해주세요.',
        code: 'no_password',
      });
    }
    if (!canEdit(req)) {
      return res.status(401).json({ error: '수정하려면 비밀번호를 입력해주세요.', code: 'unauthorized' });
    }

    if (method === 'POST') {
      const action = q.get('action');

      if (action === 'meta') {
        const body = await readBody(req);
        const out = await saveMeta(body.meta ?? body);
        return res.status(200).json(out);
      }

      if (action === 'reset') {
        const out = await resetAll();
        const data = await readAll();
        return res.status(200).json({ ...data, ...out });
      }

      const body = await readBody(req);
      if (!String(body.name || '').trim()) {
        return res.status(400).json({ error: '품목명을 입력해주세요.' });
      }
      const out = await createItem(body);
      return res.status(201).json(out);
    }

    if (method === 'PATCH' || method === 'PUT') {
      const body = await readBody(req);
      const id = Number(q.get('id') || body.id);
      if (!id) return res.status(400).json({ error: 'id가 필요합니다.' });
      if (body.name !== undefined && !String(body.name).trim()) {
        return res.status(400).json({ error: '품목명은 비울 수 없습니다.' });
      }
      const out = await updateItem(id, body);
      if (!out) return res.status(404).json({ error: '이미 삭제된 항목입니다.', code: 'gone' });
      return res.status(200).json(out);
    }

    if (method === 'DELETE') {
      const id = Number(q.get('id'));
      if (!id) return res.status(400).json({ error: 'id가 필요합니다.' });
      const out = await deleteItem(id);
      if (!out) return res.status(404).json({ error: '이미 삭제된 항목입니다.', code: 'gone' });
      return res.status(200).json(out);
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ error: '지원하지 않는 방식입니다.' });
  } catch (err) {
    console.error('[items]', err);
    return res.status(500).json({ error: '서버에서 문제가 생겼습니다. 잠시 후 다시 시도해주세요.' });
  }
}
