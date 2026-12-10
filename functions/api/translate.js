// POST /api/translate   { text, from: 'ko', to: ['ja','zh','en'] }
//   Cloudflare Workers AI 의 Qwen 으로 옮긴다. 같은 계정 안에서 돈다.
//
// 왜 m2m100 에서 옮겨왔나:
//   번역 전용 모델이라 빠르고 공짜였지만 중국어가 번체로 나왔다(이 사이트는 간체 zh-CN 이다).
//   m2m100 은 중국어를 'chinese' 하나로만 다뤄 간체를 지정할 방법이 없고,
//   "제품명은 그대로 두라" 같은 지시도 줄 수 없다.
//   Qwen 은 Alibaba 가 만든 모델이라 간체가 기본이고 지시를 알아듣는다.
//
// 왜 언어마다 따로 부르나:
//   한 번에 셋을 JSON 으로 받으면 모델이 형식을 한 번만 어겨도 전부 날아간다.
//   따로 부르면 받는 것이 '옮긴 문장' 하나뿐이라 깨질 자리가 없고,
//   한 언어가 실패해도 나머지는 살아남는다.
//
// 번역은 '초안'이다. 결과는 저장하지 않고 고치는 창에 채워 넣을 뿐이고,
// 사람이 보고 손본 뒤에야 저장된다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';

// Z.ai(중국 智谱AI)의 빠른 다국어 모델. 중국어 간체가 기본이고 지시를 따른다.
//
// Qwen 3.8 27B 을 먼저 썼다가 물렸다. 번역 품질과 무관하게, 답하는 데 12초가 걸려
// Cloudflare 게이트웨이가 먼저 끊고 502 를 내보냈다(로그: wallTime 12176, cpuTime 6,
// exceptions 없음, outcome ok). 예외가 아니라서 try/catch 로는 잡히지도 않는다.
// 추론 단계를 거치는 큰 모델은 이 자리에 맞지 않는다 — '빠른' 모델이어야 한다.
const MODEL = '@cf/zai-org/glm-4.7-flash';

const TARGET = {
  ko: '한국어 (기업 홈페이지 문어체)',
  ja: '日本語 (企業ホームページの丁寧体「です・ます」)',
  zh: '简体中文 (반드시 간체자. 번체자를 쓰지 말 것)',
  en: 'English (concise corporate prose)',
};

const MAX_LEN = 4000;

function systemFor(lang) {
  return `당신은 번역기입니다. 사용자가 보낸 문장을 ${TARGET[lang]}로 옮기고, 옮긴 문장만 출력합니다.

반드시 지킬 것:
- 옮긴 문장 외에는 아무것도 쓰지 않습니다. 설명, 따옴표, 머리말, 꼬리말을 붙이지 않습니다.
- 제품명과 브랜드명은 영문 그대로 둡니다: RF Generator, Matching Box, Cryocooler, Gate Valve, RF/DC Power Supply, KYOSAN, SUZUKI, SEJIN, DSS
- 숫자, 전화번호, 주소의 번지, 사업자등록번호, 연도, 모델번호는 손대지 않습니다.
- 한국 RF/DC 전원장비 회사의 공개 홈페이지 문구입니다. 기업 소개문의 격식을 지키고, 없는 말을 보태거나 있는 말을 빼지 않습니다.${
    lang === 'zh' ? '\n- 중국어는 반드시 간체(简体)로 씁니다. 번체(繁體)는 절대 쓰지 않습니다.' : ''
  }`;
}

// 모델이 그래도 군더더기를 붙이는 경우가 있다. 흔한 몇 가지만 걷어낸다.
function clean(s) {
  let v = String(s || '').trim();
  v = v.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');           // 코드 울타리
  v = v.replace(/^(번역|翻译|翻譯|Translation|訳)\s*[:：]\s*/i, '');      // "번역:" 머리말
  v = v.replace(/^["'「『“]\s*/, '').replace(/\s*["'」』”]$/, '');        // 통째로 감싼 따옴표
  return v.replace(/\s+/g, ' ').trim();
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
  const from = TARGET[body?.from] ? body.from : null;
  const to = Array.isArray(body?.to) ? [...new Set(body.to.filter((l) => TARGET[l] && l !== from))] : [];

  if (!text) return fail(400, '옮길 글이 없습니다.');
  if (text.length > MAX_LEN) return fail(400, `글이 너무 깁니다 (${MAX_LEN}자까지).`);
  if (!from) return fail(400, '어느 말에서 옮길지 알 수 없습니다.');
  if (!to.length) return fail(400, '어느 말로 옮길지 알 수 없습니다.');

  // run() 이 바로 던지는 경우(바인딩·파라미터 문제)도 있어 한 겹 더 감싼다.
  // 여기서 새지 않아야 Pages 가 HTML 오류쪽을 내보내지 않는다 —
  // 화면은 JSON 을 기다리고 있어서, 새는 순간 "Unexpected token '<'" 로 보인다.
  const one = async (lang) => {
    const r = await env.AI.run(MODEL, {
      messages: [
        { role: 'system', content: systemFor(lang) },
        { role: 'user', content: text },
      ],
      max_tokens: 2000,
      temperature: 0.2, // 번역은 매번 같은 답이 나오는 편이 낫다
    });
    return [lang, clean(r?.response ?? r?.result?.response)];
  };

  let settled;
  try {
    settled = await Promise.allSettled(to.map(one));
  } catch (e) {
    return fail(502, '번역을 부르지 못했습니다: ' + String(e?.message || e).slice(0, 200));
  }

  const translations = {};
  const failed = [];
  let why = '';
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled' && s.value[1]) translations[s.value[0]] = s.value[1];
    else {
      failed.push(to[i]);
      if (!why && s.status === 'rejected') why = String(s.reason?.message || s.reason || '').slice(0, 200);
    }
  });

  // 까닭을 그대로 보여 준다. 이 창은 편집자만 보고, 고치려면 무엇이 틀렸는지 알아야 한다.
  if (!Object.keys(translations).length) {
    return fail(502, '번역하지 못했습니다' + (why ? ': ' + why : '. 잠시 후 다시 해보세요.'));
  }

  return json({ ok: true, translations, failed, why: why || undefined });
}
