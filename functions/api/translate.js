// POST /api/translate   { text, from: 'ko', to: ['ja','zh','en'] }
//
// 언어마다 다른 길을 쓴다.
//   일본어·영어 → m2m100 (번역 전용). 빠르고 가볍고(한 번에 5 뉴런 남짓) 결과도 쓸 만했다.
//   중국어      → GLM Flash (대화형). m2m100 이 중국어를 번체로 내놓는데, 이 사이트는
//                 간체(zh-CN)다. m2m100 은 중국어를 'chinese' 하나로만 다뤄 간체를
//                 지정할 길이 없다. "반드시 간체로" 라고 이를 수 있는 쪽이 대화형 모델뿐이다.
//
// 대화형 모델은 stream: true 로 부른다. 그냥 부르면 모델이 돌고 뉴런까지 쓰는데도
// 응답이 502 로 돌아왔다(Worker 로그는 outcome ok, exceptions 없음).
// Cloudflare 공식 예제가 전부 스트리밍인 것이 단서였다.
//
// 중국어가 실패하면 m2m100 으로라도 내려받는다. 번체가 나오지만, 사람이 손볼 바탕은 된다.
//
// 번역은 '초안'이다. 결과는 저장하지 않고 고치는 창에 채워 넣을 뿐이고,
// 사람이 보고 손본 뒤에야 저장된다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';

const M2M = '@cf/meta/m2m100-1.2b';
const LLM = '@cf/zai-org/glm-4.7-flash';

// m2m100 은 언어를 이름으로 받는다.
const M2M_NAME = { ko: 'korean', ja: 'japanese', zh: 'chinese', en: 'english' };
const LABEL = { ko: '한국어', ja: '일본어', zh: '중국어', en: '영어' };

const MAX_LEN = 4000;

const ZH_SYSTEM = `당신은 번역기입니다. 사용자가 보낸 문장을 중국어로 옮기고, 옮긴 문장만 출력합니다.

반드시 지킬 것:
- 반드시 간체자(简体)로 씁니다. 번체자(繁體)는 절대 쓰지 않습니다.
- 옮긴 문장 외에는 아무것도 쓰지 않습니다. 설명, 따옴표, 머리말을 붙이지 않습니다.
- 제품명과 브랜드명은 영문 그대로 둡니다: RF Generator, Matching Box, Cryocooler, Gate Valve, RF/DC Power Supply, KYOSAN, SUZUKI, SEJIN, DSS
- 숫자, 전화번호, 주소의 번지, 사업자등록번호, 연도, 모델번호는 손대지 않습니다.
- 한국 RF/DC 전원장비 회사의 공개 홈페이지 문구입니다. 기업 소개문의 격식을 지키고, 없는 말을 보태거나 있는 말을 빼지 않습니다.`;

// 모델이 그래도 군더더기를 붙이는 경우가 있다. 흔한 몇 가지만 걷어낸다.
function clean(s) {
  let v = String(s || '').trim();
  v = v.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');          // 코드 울타리
  v = v.replace(/^(번역|翻译|翻譯|Translation|訳)\s*[:：]\s*/i, '');     // "번역:" 머리말
  v = v.replace(/^["'「『“]\s*/, '').replace(/\s*["'」』”]$/, '');       // 통째로 감싼 따옴표
  return v.replace(/\s+/g, ' ').trim();
}

// 스트리밍 응답(SSE)을 모아 한 덩어리 글로 만든다.
async function readStream(stream) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? ''; // 잘린 마지막 줄은 다음 조각과 붙여 읽는다
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith('data:')) continue;
      const d = s.slice(5).trim();
      if (!d || d === '[DONE]') continue;
      try {
        out += JSON.parse(d).response ?? '';
      } catch {
        // 조각이 아직 온전한 JSON 이 아닐 수 있다. 그런 줄은 흘려보낸다.
      }
    }
  }
  return out;
}

const viaM2M = async (env, text, from, to) =>
  clean((await env.AI.run(M2M, { text, source_lang: M2M_NAME[from], target_lang: M2M_NAME[to] }))?.translated_text);

async function viaLLM(env, text, to) {
  const stream = await env.AI.run(LLM, {
    messages: [
      { role: 'system', content: to === 'zh' ? ZH_SYSTEM : '' },
      { role: 'user', content: text },
    ],
    stream: true,
    // 궁리를 끈다. 이 모델은 답하기 전에 '궁리'를 먼저 토해내는데, 그 궁리가
    // max_tokens 를 함께 써서 긴 글에서는 정작 번역문이 비어 돌아왔다(로그로 확인).
    // 번역에 궁리는 필요 없다. 끄면 빈 응답도, 40초씩 걸리던 것도 함께 풀린다.
    chat_template_kwargs: { enable_thinking: false },
    max_tokens: 4000,
    temperature: 0.2, // 번역은 부를 때마다 답이 달라지지 않는 편이 낫다
  });
  const raw = await readStream(stream);
  const v = clean(raw);
  if (!v) console.log('[zh] 스트림은 받았으나 쓸 글이 없다. 받은 길이:', raw.length);
  return v;
}

async function one(env, text, from, lang) {
  if (lang === 'zh') {
    try {
      const v = await viaLLM(env, text, lang);
      if (v) return [lang, v];
      // 빈 결과도 실패다. 왜 비었는지 알아야 고칠 수 있다.
      console.log('[zh] 대화형 모델이 빈 결과를 돌려줌');
    } catch (e) {
      // 폴백이 까닭을 삼키지 않도록 남긴다 (실시간 로그에서 본다).
      console.log('[zh] 대화형 모델 실패:', String(e?.name || ''), String(e?.message || e).slice(0, 300));
    }
  }
  return [lang, await viaM2M(env, text, from, lang)];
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
