// GET /api/auth/kakao/callback?code=...&state=...
//   카카오가 로그인을 마치고 돌아오는 자리.
//
//   맨 처음 로그인한 사람은 관리자가 된다. 그다음부터는 '대기' 상태로 들어가고,
//   관리자가 승인해야 문구를 고칠 수 있다.

import { exchangeCode, fetchProfile } from '../../../../lib/kakao.js';
import {
  createSession,
  destroyAllSessions,
  sessionCookie,
  deviceCookie,
  clearCookie,
  readCookie,
  sweepExpired,
  DEVICE_COOKIE,
} from '../../../../lib/auth.js';

const STATE_COOKIE = 'dss_oauth';

// 로그인에 실패했을 때 보여줄 간단한 안내. 속사정(토큰 오류 따위)은 적지 않는다.
function errorPage(message, status = 400) {
  const body = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>로그인하지 못했습니다 | DSS</title>
<style>
  body{font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif;background:#f6f7f9;
       margin:0;display:grid;place-items:center;min-height:100vh;padding:24px;color:#1a1a1a}
  .box{background:#fff;border-radius:12px;padding:40px;max-width:420px;text-align:center;
       box-shadow:0 1px 3px rgba(0,0,0,.1)}
  h1{font-size:19px;margin:0 0 12px}
  p{color:#555;line-height:1.7;margin:0 0 24px;font-size:15px}
  a{display:inline-block;background:#1487CC;color:#fff;text-decoration:none;
    padding:11px 22px;border-radius:7px;font-size:15px}
</style>
<div class="box"><h1>로그인하지 못했습니다</h1><p>${message}</p><a href="/ko/">홈으로</a></div>`;
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const drop = clearCookie(STATE_COOKIE, url.origin);

  if (!env.KAKAO_REST_API_KEY || !env.DB) {
    return errorPage('서버 설정이 끝나지 않았습니다. 관리자에게 알려주세요.', 500);
  }

  // 사용자가 카카오 화면에서 '취소'를 눌렀을 때도 여기로 돌아온다.
  if (url.searchParams.get('error')) {
    return errorPage('로그인을 취소하셨습니다.');
  }

  // state 확인 — 이 로그인을 시작한 게 정말 이 브라우저인지 본다.
  const raw = readCookie(request, STATE_COOKIE);
  const [savedState, next = '/ko/'] = raw ? raw.split('|') : [];
  const code = url.searchParams.get('code');

  if (!code || !savedState || savedState !== url.searchParams.get('state')) {
    // 쿠키가 만료됐거나(10분), 주소를 직접 열었거나, 남이 끼어든 경우.
    return errorPage('로그인 요청이 만료되었습니다. 처음부터 다시 시도해 주세요.');
  }

  let profile;
  try {
    const token = await exchangeCode({
      clientId: env.KAKAO_REST_API_KEY,
      clientSecret: env.KAKAO_CLIENT_SECRET,
      origin: url.origin,
      code,
    });
    profile = await fetchProfile(token);
  } catch {
    return errorPage('카카오와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', 502);
  }

  // 닉네임은 콘솔에서 '필수 동의'다. 그래도 빈 값이 오면 들여보내지 않는다 —
  // 누가 누군지 구분할 수 없는 채로 권한을 주게 되기 때문이다.
  if (!profile.nickname) {
    return errorPage('카카오 닉네임을 가져오지 못했습니다. 동의 화면에서 닉네임을 허용해 주세요.');
  }

  // 한 문장으로 끝내는 이유: 두 사람이 같은 순간에 첫 로그인을 해도
  // 관리자가 둘이 되지 않는다. COUNT 를 따로 세고 INSERT 하면 그 틈이 생긴다.
  await env.DB.prepare(
    `INSERT INTO users (kakao_id, nickname, role, decided_at)
     VALUES (
       ?, ?,
       CASE WHEN (SELECT COUNT(*) FROM users) = 0 THEN 'admin' ELSE 'pending' END,
       CASE WHEN (SELECT COUNT(*) FROM users) = 0 THEN datetime('now') ELSE NULL END
     )
     ON CONFLICT(kakao_id) DO UPDATE SET nickname = excluded.nickname`
  )
    .bind(profile.kakaoId, profile.nickname)
    .run();

  // 한 곳에서만 로그인되게 한다. 새로 들어오면 그 사람의 기존 로그인을 전부 끊는다 —
  // 먼저 쓰던 기기는 다음 클릭부터 막힌다(세션을 DB 에서 읽으므로 즉시 반영된다).
  await destroyAllSessions(env.DB, profile.kakaoId);

  const sessionId = await createSession(env.DB, profile.kakaoId);
  sweepExpired(env.DB).catch(() => {}); // 청소는 실패해도 로그인을 막지 않는다

  // Set-Cookie 를 여러 장 보낸다. 객체로 한 번에 넘기면 뒤의 것이 앞의 것을 덮으므로
  // append 로 각각 붙인다.
  const headers = new Headers({ Location: next, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', sessionCookie(sessionId, url.origin));
  headers.append('Set-Cookie', drop);
  // 이 기기에 '전에 로그인한 적 있다'는 표식을 남긴다. 다음부터는 카카오에 다시 묻지 않는다.
  if (!readCookie(request, DEVICE_COOKIE)) headers.append('Set-Cookie', deviceCookie(url.origin));

  return new Response(null, { status: 302, headers });
}
