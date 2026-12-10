// POST /api/auth/logout
//   GET 이 아니라 POST 인 이유: 남의 사이트에 숨겨둔 <img src="/api/auth/logout"> 하나로
//   남을 로그아웃시킬 수 있기 때문이다. 값을 바꾸는 요청은 전부 POST + 출처 확인을 거친다.

import { destroySession, clearSessionCookie, sameOrigin, json, fail } from '../../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, '데이터베이스가 연결되지 않았습니다.');
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  await destroySession(request, env.DB);

  return json({ ok: true }, 200, {
    'Set-Cookie': clearSessionCookie(new URL(request.url).origin),
  });
}
