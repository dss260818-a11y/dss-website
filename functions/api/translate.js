// POST /api/translate   { text, from: 'ko', to: ['ja','zh','en'] }
//
// Cloudflare Workers AI 의 m2m100(번역 전용)으로 옮긴다. 같은 계정 안에서 돌고
// 한 번에 5 뉴런 남짓으로 가볍다. 일본어·영어 결과는 쓸 만했다.
//
// 중국어만 한 단계를 더 거친다. m2m100 은 중국어를 'chinese' 하나로만 다뤄
// 간체를 지정할 길이 없고 번체를 내놓는데, 이 사이트의 중국어판은 간체(zh-CN)다.
// 받은 글을 번체→간체로 바꿔서 돌려준다 (lib/zh-simplify.js).
//
// 대화형 모델(Qwen 3.8 27B, GLM 4.7 Flash)로 "간체로 써라"고 이르는 길을 먼저
// 시도했다가 접었다. 짧은 문장은 됐지만 긴 문장에서 빈 응답이 돌아왔고
// (궁리가 max_tokens 를 다 써버렸다. enable_thinking: false 로 속도는 42초→6초가
// 됐지만 빈 응답은 남았다), 그 사이 한 번 부를 때마다 수백 뉴런이 나갔다.
// 글자 변환은 실패할 자리가 없고 즉시 끝난다.
//
// 남는 한계: 글자는 간체가 되지만 어휘·어순의 어색함은 그대로다
// ('全區進行' → '全区进行'). 그래서 사람이 보고 손보는 단계를 그대로 둔다.
//
// 번역은 '초안'이다. 결과는 저장하지 않고 고치는 창에 채워 넣을 뿐이고,
// 사람이 보고 손본 뒤에야 저장된다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';
import { toSimplified } from '../../lib/zh-simplify.js';

const M2M = '@cf/meta/m2m100-1.2b';

// m2m100 은 언어를 이름으로 받는다.
const M2M_NAME = { ko: 'korean', ja: 'japanese', zh: 'chinese', en: 'english' };
const LABEL = { ko: '한국어', ja: '일본어', zh: '중국어', en: '영어' };

const MAX_LEN = 4000;

// 모델이 군더더기를 붙이는 경우가 있다. 흔한 몇 가지만 걷어낸다.
function clean(s) {
  let v = String(s || '').trim();
  v = v.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');          // 코드 울타리
  v = v.replace(/^(번역|翻译|翻譯|Translation|訳)\s*[:：]\s*/i, '');     // "번역:" 머리말
  v = v.replace(/^["'「『“]\s*/, '').replace(/\s*["'」』”]$/, '');       // 통째로 감싼 따옴표
  return v.replace(/\s+/g, ' ').trim();
}

async function one(env, text, from, lang) {
  const r = await env.AI.run(M2M, { text, source_lang: M2M_NAME[from], target_lang: M2M_NAME[lang] });
  const v = clean(r?.translated_text);
  return [lang, lang === 'zh' ? toSimplified(v) : v];
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, '데이터베이스가 연결되지 않았습니다.');
  if (!env.AI) return fail(503, '번역 기능이 연결되지 않았습니다.');
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  const me = await currentUser(request, env.DB);
  if (!me) return fail(401, '로그인이 필요합니다.');
  if (!canEdit(me)) return fail(403, '아직 승인되지 않았습니다.');

  const body = await request.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  const from = M2M_NAME[body?.from] ? body.from : null;
  const to = Array.isArray(body?.to) ? [...new Set(body.to.filter((l) => M2M_NAME[l] && l !== from))] : [];

  if (!text) return fail(400, '옮길 글이 없습니다.');
  if (text.length > MAX_LEN) return fail(400, `글이 너무 깁니다 (${MAX_LEN}자까지).`);
  if (!from) return fail(400, '어느 말에서 옮길지 알 수 없습니다.');
  if (!to.length) return fail(400, '어느 말로 옮길지 알 수 없습니다.');

  // 셋을 동시에 부르되 하나가 실패해도 나머지는 살린다.
  let settled;
  try {
    settled = await Promise.allSettled(to.map((lang) => one(env, text, from, lang)));
  } catch (e) {
    return fail(502, '번역을 부르지 못했습니다: ' + String(e?.message || e).slice(0, 200));
  }

  const translations = {};
  const failed = [];
  let why = '';
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled' && s.value[1]) translations[s.value[0]] = s.value[1];
    else {
      failed.push(LABEL[to[i]] || to[i]);
      if (!why && s.status === 'rejected') why = String(s.reason?.message || s.reason || '').slice(0, 200);
    }
  });

  if (!Object.keys(translations).length) {
    return fail(502, '번역하지 못했습니다' + (why ? ': ' + why : '. 잠시 후 다시 해보세요.'));
  }

  return json({ ok: true, translations, failed });
}
