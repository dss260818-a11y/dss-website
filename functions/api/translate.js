// POST /api/translate   { text, from: 'ko', to: ['ja','zh','en'] }
//   Cloudflare Workers AI 의 m2m100 으로 옮긴다. 같은 계정 안에서 도는 무료 모델이다.
//
// 번역은 '초안'이다. 결과는 곧바로 저장하지 않고 고치는 창에 채워 넣을 뿐이고,
// 사람이 보고 손본 뒤에야 저장된다. 전문 용어(RF Generator, Matching Box 등)는
// 이 모델이 종종 엉뚱하게 옮기므로 그 확인 단계가 꼭 필요하다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';

const MODEL = '@cf/meta/m2m100-1.2b';

// m2m100 은 언어를 이름으로 받는다.
const NAME = { ko: 'korean', ja: 'japanese', zh: 'chinese', en: 'english' };

const MAX_LEN = 4000;

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, '데이터베이스가 연결되지 않았습니다.');
  if (!env.AI) return fail(503, '번역 기능이 연결되지 않았습니다.');
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  const me = await currentUser(request, env.DB);
  if (!me) return fail(401, '로그인이 필요합니다.');
  if (!canEdit(me)) return fail(403, '아직 승인되지 않았습니다.');

  const body = await request.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  const from = NAME[body?.from] ? body.from : null;
  const to = Array.isArray(body?.to) ? body.to.filter((l) => NAME[l] && l !== from) : [];

  if (!text) return fail(400, '옮길 글이 없습니다.');
  if (text.length > MAX_LEN) return fail(400, `글이 너무 깁니다 (${MAX_LEN}자까지).`);
  if (!from) return fail(400, '어느 말에서 옮길지 알 수 없습니다.');
  if (!to.length) return fail(400, '어느 말로 옮길지 알 수 없습니다.');

  // 세 언어를 동시에 부른다. 하나가 실패해도 나머지는 살린다 —
  // 셋 다 받아야만 쓸 수 있게 만들면, 한 번 실패할 때 아무것도 못 하게 된다.
  const settled = await Promise.allSettled(
    to.map((lang) =>
      env.AI.run(MODEL, { text, source_lang: NAME[from], target_lang: NAME[lang] }).then((r) => [
        lang,
        (r?.translated_text ?? '').trim(),
      ])
    )
  );

  const translations = {};
  const failed = [];
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled' && s.value[1]) translations[s.value[0]] = s.value[1];
    else failed.push(to[i]);
  });

  if (!Object.keys(translations).length) return fail(502, '번역하지 못했습니다. 잠시 후 다시 해보세요.');

  return json({ ok: true, translations, failed });
}
