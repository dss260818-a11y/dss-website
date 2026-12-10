// GET /api/auth/me
//   지금 이 브라우저가 누구인지 알려준다. 화면에서 [수정] 단추를 보일지 정하는 근거.
//   로그인 안 했으면 user: null 이고, 이것도 정상 응답(200)이다.

import { currentUser, canEdit, isAdmin, json, clearSessionCookie } from '../../../lib/auth.js';

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, error: '데이터베이스가 연결되지 않았습니다.' }, 500);

  const user = await currentUser(request, env.DB);
  if (!user) {
    // 쿠키는 남았는데 세션이 없는 경우가 있다 — 다른 기기에서 로그인했거나 하루가 지났다.
    // 쓸모없어진 쿠키를 여기서 지운다. 그대로 두면 미들웨어가 쿠키만 보고 '로그인한 사람'
    // 으로 판단해 꼬리말의 〈관리자〉 입구를 빼버리고, 다시 들어갈 길이 사라진다.
    return json({ ok: true, user: null }, 200, {
      'Set-Cookie': clearSessionCookie(new URL(request.url).origin),
    });
  }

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
