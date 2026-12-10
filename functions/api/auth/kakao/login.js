// GET /api/auth/kakao/login?next=/ko/about
//   카카오 로그인 화면으로 보낸다. 돌아올 자리는 callback.js.

import { authorizeUrl } from '../../../../lib/kakao.js';
import { setCookie, clearCookie, readCookie, RELOGIN_COOKIE, DEVICE_COOKIE } from '../../../../lib/auth.js';

const STATE_COOKIE = 'dss_oauth';
const STATE_MAX_AGE = 600; // 10분. 로그인하다 만 흔적을 오래 남기지 않는다

// 로그인 뒤 돌아갈 곳. 바깥 주소로 튕겨 보내지 못하도록 우리 사이트 안의 경로만 받는다.
// '//evil.com' 은 브라우저가 다른 사이트로 읽으므로 반드시 막아야 한다.
function safeNext(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/ko/';
  return raw;
}

export async function onRequestGet({ request, env }) {
  if (!env.KAKAO_REST_API_KEY) {
    return new Response('카카오 키가 설정되지 않았습니다 (KAKAO_REST_API_KEY).', { status: 500 });
  }

  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get('next'));
  const state = crypto.randomUUID();

  // 카카오에게 다시 확인해 달라고 청해야 하는 두 경우.
  //   1) 직전에 로그아웃했다 — 안 그러면 로그아웃한 티가 나지 않는다
  //   2) 이 기기에서 전에 로그인한 적이 없다 — 브라우저가 이미 카카오에 로그인돼 있으면
  //      카카오가 묻지 않고 되돌려보내서, 처음 쓰는 컴퓨터에서도 클릭 한 번에 들어와진다
  const justLoggedOut = readCookie(request, RELOGIN_COOKIE) === '1';
  const knownDevice = !!readCookie(request, DEVICE_COOKIE);
  const forceLogin = justLoggedOut || !knownDevice;

  // state 는 "이 로그인을 시작한 게 정말 이 브라우저인가"를 확인하는 표식이다.
  // 돌아올 때 쿠키의 값과 주소의 값을 맞춰 본다 (callback.js).
  const headers = new Headers({
    Location: authorizeUrl({ clientId: env.KAKAO_REST_API_KEY, origin: url.origin, state, forceLogin }),
    'Cache-Control': 'no-store',
  });
  headers.append('Set-Cookie', setCookie(STATE_COOKIE, `${state}|${next}`, url.origin, STATE_MAX_AGE));
  // 로그아웃 표식은 한 번 쓰고 버린다 — 다음부터는 평소대로 눌러서 들어온다.
  if (justLoggedOut) headers.append('Set-Cookie', clearCookie(RELOGIN_COOKIE, url.origin));

  return new Response(null, { status: 302, headers });
}
