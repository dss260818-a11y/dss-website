// 카카오 로그인 호출 — Cloudflare Workers 런타임에서 돈다 (fetch 만 쓴다).
//
// 키는 코드에 두지 않는다. 이 저장소는 공개라 들어가면 그대로 공개된다.
// Cloudflare Pages 의 환경변수(Secret)로 넣고 env 로 받는다.

const AUTH_HOST = 'https://kauth.kakao.com';
const API_HOST = 'https://kapi.kakao.com';

export class KakaoError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = 'KakaoError';
    this.status = status;
    this.detail = detail;
  }
}

// 로그인한 뒤 카카오가 돌아올 자리. 카카오 콘솔에 등록된 값과 글자 하나까지 같아야 한다.
// 다르면 카카오가 KOE006 을 띄운다.
export const redirectUri = (origin) => `${origin}/api/auth/kakao/callback`;

export function authorizeUrl({ clientId, origin, state, forceLogin }) {
  const u = new URL('/oauth/authorize', AUTH_HOST);
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri(origin));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('state', state);
  // 로그아웃한 직후에만 붙인다. 카카오가 이미 로그인된 사람도 다시 확인하게 만든다.
  // 늘 붙이면 평소 로그인에도 매번 비밀번호를 쳐야 해서 쓰기 어려워진다.
  if (forceLogin) u.searchParams.set('prompt', 'login');
  return u.toString();
}

// 돌아올 때 받은 code 를 토큰으로 바꾼다. 토큰은 프로필 한 번 읽는 데만 쓰고 버린다.
export async function exchangeCode({ clientId, clientSecret, origin, code }) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    redirect_uri: redirectUri(origin),
    code,
  });
  if (clientSecret) body.set('client_secret', clientSecret);

  const res = await fetch(new URL('/oauth/token', AUTH_HOST), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    // data.error_description 에는 토큰이 담기지 않는다 — 그대로 남겨도 된다.
    throw new KakaoError('카카오 토큰 발급 실패', res.status, data?.error_description ?? null);
  }
  return data.access_token;
}

// 닉네임은 콘솔에서 '필수 동의'로 두었으므로 비어 있을 일이 없다.
// 그래도 카카오가 빈 값을 줄 때를 대비해 호출하는 쪽에서 한 번 더 막는다.
export async function fetchProfile(accessToken) {
  const res = await fetch(new URL('/v2/user/me', API_HOST), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || data?.id == null) {
    throw new KakaoError('카카오 프로필 조회 실패', res.status, data?.msg ?? null);
  }

  return {
    kakaoId: String(data.id),
    nickname: (data.properties?.nickname ?? data.kakao_account?.profile?.nickname ?? '').trim(),
  };
}
