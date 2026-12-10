// POST /api/text   { key, value }        문구를 고친다
// POST /api/text   { key, value: null }  원문으로 되돌린다
//
// 편집자·관리자만. 대기 중인 사람은 로그인했어도 막힌다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';

// build.mjs 가 붙이는 번호의 생김새. 여기서 막지 않으면 아무 문자열이나 표에 쌓인다.
//   ko:about:xK9d2abcDe  /  ko:_:xK9d2abcDe-2  /  ja:careers/eng-1:xK9d2abcDe
const KEY_RE = /^(ko|ja|zh|en):(_|[a-z0-9][a-z0-9/-]{0,60}):[A-Za-z0-9_-]{10}(-\d{1,2})?$/;

const MAX_LEN = 4000; // 한 문구가 이보다 길 일은 없다. 사고와 장난을 함께 막는다

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, '데이터베이스가 연결되지 않았습니다.');
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  const me = await currentUser(request, env.DB);
  if (!me) return fail(401, '로그인이 필요합니다.');
  if (!canEdit(me)) return fail(403, '아직 승인되지 않았습니다. 관리자에게 요청하세요.');

  const body = await request.json().catch(() => null);
  const key = typeof body?.key === 'string' ? body.key : '';
  if (!KEY_RE.test(key)) return fail(400, '고칠 수 없는 자리입니다.');

  // value 가 null 이면 되돌리기 — 줄을 지우면 원문이 그대로 나온다.
  if (body.value == null) {
    await env.DB.prepare('DELETE FROM text_overrides WHERE key = ?').bind(key).run();
    return json({ ok: true, reverted: true });
  }

  if (typeof body.value !== 'string') return fail(400, '글자가 아닙니다.');

  // 줄바꿈과 앞뒤 공백을 정리한다. 글자만 고치는 단계라 줄바꿈은 담을 자리가 없다.
  const value = body.value.replace(/\s+/g, ' ').trim();
  if (!value) return fail(400, '빈 문구로는 바꿀 수 없습니다. 되돌리기를 쓰세요.');
  if (value.length > MAX_LEN) return fail(400, `문구가 너무 깁니다 (${MAX_LEN}자까지).`);

  await env.DB.prepare(
    `INSERT INTO text_overrides (key, value, updated_by)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE
       SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
  )
    .bind(key, value, me.kakaoId)
    .run();

  return json({ ok: true, value });
}
