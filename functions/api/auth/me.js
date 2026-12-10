// GET /api/auth/me
//   지금 이 브라우저가 누구인지 알려준다. 화면에서 [수정] 단추를 보일지 정하는 근거.
//   로그인 안 했으면 user: null 이고, 이것도 정상 응답(200)이다.

import { currentUser, canEdit, isAdmin, json } from '../../../lib/auth.js';

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, error: '데이터베이스가 연결되지 않았습니다.' }, 500);

  const user = await currentUser(request, env.DB);
  if (!user) return json({ ok: true, user: null });

  // 세션 id 는 돌려주지 않는다 — 화면에서 쓸 일이 없고, 새어 나가면 그대로 로그인이 된다.
  return json({
    ok: true,
    user: {
      nickname: user.nickname,
      role: user.role,
      canEdit: canEdit(user),
      isAdmin: isAdmin(user),
    },
  });
}
