// POST /api/auth/logout
//   GET 이 아니라 POST 인 이유: 남의 사이트에 숨겨둔 <img src="/api/auth/logout"> 하나로
//   남을 로그아웃시킬 수 있기 때문이다. 값을 바꾸는 요청은 전부 POST + 출처 확인을 거친다.

import {
  destroySession,
  clearSessionCookie,
  setCookie,
  sameOrigin,
  fail,
  RELOGIN_COOKIE,
} from '../../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, '데이터베이스가 연결되지 않았습니다.');
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  await destroySession(request, env.DB);

  const { origin } = new URL(request.url);

  // 쿠키를 두 장 보낸다. 객체로 묶으면 뒤의 것이 앞의 것을 덮으므로 append 로 각각 붙인다.
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  headers.append('Set-Cookie', clearSessionCookie(origin));
  // 다음 로그인에서 카카오가 다시 확인하게 한다. 이게 없으면 카카오가 그냥 통과시켜서
  // 로그아웃 버튼을 누른 의미가 사라진다. 한 시간이 지나면 저절로 사라진다.
  headers.append('Set-Cookie', setCookie(RELOGIN_COOKIE, '1', origin, 3600));

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}
