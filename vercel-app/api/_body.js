/**
 * 요청 본문을 JSON으로 읽습니다.
 * Vercel은 보통 req.body 를 미리 파싱해 주지만, 런타임이나 로컬 환경에
 * 따라 문자열이거나 비어 있을 수 있어서 세 경우를 모두 처리합니다.
 *
 * 파일 이름이 _ 로 시작하므로 Vercel이 이 파일을 함수로 취급하지 않습니다.
 */
export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error('본문이 너무 큽니다');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}
