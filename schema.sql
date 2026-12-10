-- DSS 홈페이지 로그인·편집 권한 (Cloudflare D1 / SQLite)
--   적용: Cloudflare 대시보드 → D1 → dss-website-db → Console 에 붙여넣고 실행
--   몇 번을 다시 실행해도 안전하다 (IF NOT EXISTS).

-- 로그인한 사람.
--   role = admin   관리자. 문구 수정 + 사람 승인 + 관리자 지정·해제
--          editor  편집자. 문구 수정만
--          pending 대기. 로그인은 됐지만 아직 아무것도 못 한다
--   맨 처음 로그인한 사람은 가입 시점에 admin 이 된다 (callback.js).
CREATE TABLE IF NOT EXISTS users (
  kakao_id    TEXT PRIMARY KEY,           -- 카카오 회원번호. 숫자지만 커질 수 있어 문자로 둔다
  nickname    TEXT NOT NULL,              -- 로그인할 때마다 카카오 쪽 값으로 갱신된다
  role        TEXT NOT NULL DEFAULT 'pending'
              CHECK (role IN ('admin', 'editor', 'pending')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at  TEXT,                       -- 승인/거부한 시각
  decided_by  TEXT                        -- 승인/거부한 관리자의 kakao_id
);

-- 로그인 상태.
--   쿠키에는 id 만 담는다. 관리자가 권한을 거두면 다음 요청부터 바로 막히도록
--   매번 users 와 함께 읽는다 (서명 토큰 대신 DB 를 쓰는 이유).
CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,           -- crypto.randomUUID()
  kakao_id    TEXT NOT NULL REFERENCES users(kakao_id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL               -- UTC. datetime() 비교용 'YYYY-MM-DD HH:MM:SS'
);

CREATE INDEX IF NOT EXISTS idx_sessions_kakao   ON sessions(kakao_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
