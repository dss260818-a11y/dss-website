// 로그인 상태와 권한 — functions/ 아래 모든 API 가 여기를 거친다.
//
// functions/ 밖에 두는 이유: Cloudflare Pages 는 functions/ 안의 .js 를 전부
// 주소로 노출한다. 공용 코드가 /api/... 로 열리면 안 되므로 바깥에 두고 import 한다.

const COOKIE = 'dss_session';
const SESSION_HOURS = 24; // 하루가 지나면 다시 로그인한다

// 로그아웃한 사람이 남기는 표식. 다음 로그인에서 카카오에게 "다시 확인해 달라"고 청한다.
// 이게 없으면 카카오가 "이미 로그인돼 있다"며 그냥 통과시켜, 로그아웃이 안 된 것처럼 보인다.
export const RELOGIN_COOKIE = 'dss_relogin';

// '이 기기에서 전에 로그인한 적이 있다'는 표식. 한 해 간다.
//   이것이 없으면 처음 보는 기기이므로 카카오에 재확인을 청한다.
//   브라우저가 이미 카카오에 로그인돼 있으면 카카오는 묻지 않고 되돌려보내는데,
//   그러면 새 컴퓨터에서도 클릭 한 번에 들어와져 로그인한 것 같지가 않다.
//   값은 보지 않는다 — 있고 없고만 본다.
export const DEVICE_COOKIE = 'dss_device';
const DEVICE_DAYS = 365;

// ---------- 권한 ----------

export const isAdmin = (user) => user?.role === 'admin';
export const canEdit = (user) => user?.role === 'admin' || user?.role === 'editor';

// ---------- 응답 ----------

// 로그인 정보는 어디에도 캐시되면 안 된다. 중간 캐시가 남의 응답을 물려주면
// 다른 사람이 편집자로 보일 수 있다.
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

export const fail = (status, message) => json({ ok: false, error: message }, status);

// ---------- 쿠키 ----------

export function readCookie(request, name) {
  const raw = request.headers.get('Cookie');
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

// localhost 로 개발할 때는 Secure 를 빼야 쿠키가 붙는다. 운영(https)에서는 항상 붙는다.
const cookieAttrs = (origin, maxAge) =>
  [
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    origin.startsWith('https://') ? 'Secure' : null,
    `Max-Age=${maxAge}`,
  ]
    .filter(Boolean)
    .join('; ');

export const setCookie = (name, value, origin, maxAge) =>
  `${name}=${encodeURIComponent(value)}; ${cookieAttrs(origin, maxAge)}`;

export const clearCookie = (name, origin) => `${name}=; ${cookieAttrs(origin, 0)}`;

export const sessionCookie = (id, origin) => setCookie(COOKIE, id, origin, SESSION_HOURS * 3600);
export const clearSessionCookie = (origin) => clearCookie(COOKIE, origin);

// 값은 쓰지 않는다. 있고 없고만 본다 — '전에 여기서 로그인한 적이 있는가'.
export const deviceCookie = (origin) =>
  setCookie(DEVICE_COOKIE, crypto.randomUUID(), origin, DEVICE_DAYS * 86400);

// ---------- 세션 ----------

export async function createSession(db, kakaoId) {
  const id = crypto.randomUUID();
  await db
    .prepare(`INSERT INTO sessions (id, kakao_id, expires_at) VALUES (?, ?, datetime('now', ?))`)
    .bind(id, kakaoId, `+${SESSION_HOURS} hours`)
    .run();
  return id;
}

// 지금 요청을 보낸 사람. 로그인 안 했거나 세션이 끊겼으면 null.
// 세션과 users 를 함께 읽으므로, 관리자가 권한을 거두면 다음 요청부터 바로 반영된다.
export async function currentUser(request, db) {
  const id = readCookie(request, COOKIE);
  if (!id) return null;

  const row = await db
    .prepare(
      `SELECT u.kakao_id AS kakaoId, u.nickname, u.role
         FROM sessions s
         JOIN users u ON u.kakao_id = s.kakao_id
        WHERE s.id = ? AND s.expires_at > datetime('now')`
    )
    .bind(id)
    .first();

  return row ? { ...row, sessionId: id } : null;
}

export async function destroySession(request, db) {
  const id = readCookie(request, COOKIE);
  if (id) await db.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
}

// 한 사람의 모든 로그인을 끊는다 — 편집 권한을 거둘 때 쓴다.
export const destroyAllSessions = (db, kakaoId) =>
  db.prepare('DELETE FROM sessions WHERE kakao_id = ?').bind(kakaoId).run();

// 만료된 세션 청소. 로그인할 때 슬쩍 돌린다 (따로 돌릴 일정이 없으므로).
export const sweepExpired = (db) =>
  db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();

// ---------- CSRF ----------

// 쿠키가 SameSite=Lax 라 남의 사이트에서 보낸 POST 에는 애초에 쿠키가 안 실린다.
// 이건 그 위에 한 겹 더 두는 것이다 — 값을 바꾸는 요청은 전부 여기를 통과해야 한다.
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return false; // 브라우저는 POST 에 Origin 을 반드시 붙인다
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
