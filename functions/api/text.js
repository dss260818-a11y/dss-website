// GET  /api/text?key=ko:index:abc   그 문구의 네 언어판을 한꺼번에 가져온다
// POST /api/text  { items: [{key, value}, ...] }   여러 언어를 한 번에 저장한다
//        value 가 null 이면 그 자리는 원문으로 되돌린다
//
// 편집자·관리자만. 대기 중인 사람은 로그인했어도 막힌다.

import { currentUser, canEdit, sameOrigin, json, fail } from '../../lib/auth.js';

// build.mjs 가 붙이는 번호의 생김새. 여기서 막지 않으면 아무 문자열이나 표에 쌓인다.
//   ko:about:xK9d2abcDe  /  ko:_:xK9d2abcDe-2  /  ja:careers/eng-1:xK9d2abcDe
const KEY_RE = /^(ko|ja|zh|en):(_|[a-z0-9][a-z0-9/-]{0,60}):[A-Za-z0-9_-]{10}(-\d{1,2})?$/;

const MAX_LEN = 4000; // 한 문구가 이보다 길 일은 없다. 사고와 장난을 함께 막는다
const MAX_ITEMS = 8;  // 네 언어면 충분하다

// 언어 사이 짝 목록은 build.mjs 가 구워 둔 정적 파일이다.
// 서버에서 자기 사이트의 파일을 그대로 가져온다 — 배포본과 항상 같은 내용이 보장된다.
async function loadMap(request) {
  const res = await fetch(new URL('/textmap.json', request.url), {
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!res.ok) throw new Error('textmap');
  return res.json();
}

async function requireEditor(request, env) {
  if (!env.DB) return { error: fail(500, '데이터베이스가 연결되지 않았습니다.') };
  const me = await currentUser(request, env.DB);
  if (!me) return { error: fail(401, '로그인이 필요합니다.') };
  if (!canEdit(me)) return { error: fail(403, '아직 승인되지 않았습니다. 관리자에게 요청하세요.') };
  return { me };
}

export async function onRequestGet({ request, env }) {
  const { error } = await requireEditor(request, env);
  if (error) return error;

  const key = new URL(request.url).searchParams.get('key') || '';
  if (!KEY_RE.test(key)) return fail(400, '고칠 수 없는 자리입니다.');

  const [lang, page, id] = key.split(':');

  let map;
  try {
    map = await loadMap(request);
  } catch {
    return fail(503, '언어 짝 목록을 읽지 못했습니다.');
  }

  const entries = map.pages?.[page];
  // 짝이 없는 쪽(언어별 문구 수가 어긋나 build 에서 빠진 쪽)이면 그 언어만 돌려준다.
  const idx = entries?.[lang]?.findIndex((e) => e[0] === id) ?? -1;
  if (idx < 0) return json({ ok: true, paired: false, items: [{ lang, key, original: null }] });

  const items = map.langs
    .map((l) => {
      const e = entries[l]?.[idx];
      return e ? { lang: l, key: `${l}:${page}:${e[0]}`, original: e[1] } : null;
    })
    .filter(Boolean);

  // 지금 저장돼 있는 값을 얹는다.
  const keys = items.map((i) => i.key);
  const { results } = await env.DB.prepare(
    `SELECT key, value FROM text_overrides WHERE key IN (${keys.map(() => '?').join(',')})`
  )
    .bind(...keys)
    .all();

  const saved = new Map((results || []).map((r) => [r.key, r.value]));
  for (const it of items) it.current = saved.get(it.key) ?? null;

  return json({ ok: true, paired: true, items });
}

export async function onRequestPost({ request, env }) {
  const { me, error } = await requireEditor(request, env);
  if (error) return error;
  if (!sameOrigin(request)) return fail(403, '잘못된 요청입니다.');

  const body = await request.json().catch(() => null);
  // 예전 모양({key, value})도 받아 준다 — 배포가 엇갈리는 동안 화면이 깨지지 않도록.
  const items = Array.isArray(body?.items) ? body.items : body?.key ? [body] : null;
  if (!items || !items.length) return fail(400, '보낼 것이 없습니다.');
  if (items.length > MAX_ITEMS) return fail(400, '한 번에 너무 많습니다.');

  const stmts = [];
  for (const it of items) {
    const key = typeof it?.key === 'string' ? it.key : '';
    if (!KEY_RE.test(key)) return fail(400, '고칠 수 없는 자리입니다.');

    if (it.value == null) {
      // 줄을 지우면 원문이 그대로 나온다.
      stmts.push(env.DB.prepare('DELETE FROM text_overrides WHERE key = ?').bind(key));
      continue;
    }
    if (typeof it.value !== 'string') return fail(400, '글자가 아닙니다.');

    // 줄바꿈과 앞뒤 공백을 정리한다. 글자만 고치는 단계라 줄바꿈은 담을 자리가 없다.
    const value = it.value.replace(/\s+/g, ' ').trim();
    if (!value) return fail(400, '빈 문구로는 바꿀 수 없습니다. 되돌리기를 쓰세요.');
    if (value.length > MAX_LEN) return fail(400, `문구가 너무 깁니다 (${MAX_LEN}자까지).`);

    stmts.push(
      env.DB.prepare(
        `INSERT INTO text_overrides (key, value, updated_by)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE
           SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
      ).bind(key, value, me.kakaoId)
    );
  }

  // 한 덩어리로 처리한다 — 네 언어 중 둘만 바뀌는 어중간한 상태가 생기지 않는다.
  await env.DB.batch(stmts);

  return json({ ok: true, saved: items.length });
}
