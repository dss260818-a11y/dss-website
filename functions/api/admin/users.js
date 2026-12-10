// 사람 관리 — 관리자만.
//
//   GET  /api/admin/users           사람 목록
//   POST /api/admin/users           { action, kakaoId }
//
//   action  approve  대기 → 편집자 (문구를 고칠 수 있게 된다)
//           promote  편집자 → 관리자
//           demote   관리자 → 편집자
//           remove   아예 지운다 (대기자 거부도 이것으로)
//
// 자기 자신은 바꿀 수 없다. 이 규칙 하나로 '관리자가 0명이 되는' 사고가 막힌다 —
// 관리자가 한 명뿐이면 아무도 그를 내릴 수 없고, 두 명 이상이어야 내릴 수 있으니
// 내려도 최소 한 명은 남는다.

import { currentUser, isAdmin, sameOrigin, destroyAllSessions, json, fail } from '../../../lib/auth.js';

const ACTIONS = {
  approve: { from: ['pending'], to: 'editor' },
  promote: { from: ['editor'], to: 'admin' },
  demote: { from: ['admin'], to: 'editor' },
  remove: { from: ['pending', 'editor', 'admin'], to: null },
};

async function requireAdmin(request, env) {
  if (!env.DB) return { error: fail(500, '데이터베이스가 연결되지 않았습니다.') };
  const me = await currentUser(request, env.DB);
  if (!me) return { error: fail(401, '로그인이 필요합니다.') };
  if (!isAdmin(me)) return { error: fail(403, '관리자만 쓸 수 있습니다.') };
  return { me };
}

export async function onRequestGet({ request, env }) {
  const { me, error } = await requireAdmin(request, env);
  if (error) return error;

  const { results } = await env.DB.prepare(
    `SELECT kakao_id AS kakaoId, nickname, role, created_at AS createdAt, decided_at AS decidedAt
       FROM users
      ORDER BY CASE role WHEN 'pending' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, created_at`
  ).all();

  // 대기자가 맨 위로 온다 — 관리자가 들어오자마자 할 일이 보이도록.
  return json({ ok: true, me: { kakaoId: me.kakaoId }, users: results ?? [] });
}

export async function onRequestPost({ request, env }) {
  const { me, error } = await requireAdmin(request, env);
  if (error) return error;
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  const body = await request.json().catch(() => null);
  const action = ACTIONS[body?.action];
  const kakaoId = body?.kakaoId != null ? String(body.kakaoId) : null;

  if (!action || !kakaoId) return fail(400, '알 수 없는 요청입니다.');
  if (kakaoId === me.kakaoId) return fail(400, '자기 자신은 바꿀 수 없습니다.');

  const target = await env.DB.prepare('SELECT nickname, role FROM users WHERE kakao_id = ?')
    .bind(kakaoId)
    .first();
  if (!target) return fail(404, '그런 사람이 없습니다.');
  if (!action.from.includes(target.role)) {
    return fail(409, `지금 상태(${target.role})에서는 할 수 없습니다.`);
  }

  if (action.to === null) {
    // 스키마에 ON DELETE CASCADE 가 있지만 거기에 기대지 않는다.
    // 외래키 강제가 꺼져 있으면 지운 사람의 로그인만 살아남는다 — 가장 나쁜 쪽으로 틀린다.
    // batch 는 한 덩어리로 처리되므로 둘 중 하나만 지워지는 일도 없다.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE kakao_id = ?').bind(kakaoId),
      env.DB.prepare('DELETE FROM users WHERE kakao_id = ?').bind(kakaoId),
    ]);
  } else {
    await env.DB.prepare(
      `UPDATE users SET role = ?, decided_at = datetime('now'), decided_by = ? WHERE kakao_id = ?`
    )
      .bind(action.to, me.kakaoId, kakaoId)
      .run();

    // 권한이 내려갔으면 그 사람이 열어둔 창까지 끊는다.
    // 안 끊으면 이미 로그인해 둔 브라우저가 한동안 예전 권한으로 남는다.
    if (action.to === 'editor' && target.role === 'admin') {
      await destroyAllSessions(env.DB, kakaoId);
    }
  }

  return json({ ok: true, nickname: target.nickname });
}
