// 모든 요청이 여기를 지난다. 하는 일은 둘이다.
//
//   1. 고친 문구를 '서버에서' 갈아끼운다.
//      화면에서 자바스크립트로 바꾸지 않는 이유: 글자가 한 번 깜빡이고, 무엇보다
//      검색엔진과 링크 미리보기가 옛 문구를 그대로 가져간다.
//   2. 꼬리말에 관리자 입구를 넣거나(손님), 편집 도구를 올린다(로그인한 사람).
//
// 손대지 않는 것: /api/* 와 HTML 이 아닌 모든 것(사진·CSS·동영상).

const SCOPE_RE = /^\/(ko|ja|zh|en)\/(.*)$/;

// 주소에서 번호의 앞부분을 뽑는다. build.mjs 가 붙인 것과 같은 모양이어야 한다.
//   /ko/          → ko:index
//   /ko/about     → ko:about      (Cloudflare 가 .html 을 떼고 넘겨준다)
//   /ko/careers/x → ko:careers/x
function pageScope(pathname) {
  const m = SCOPE_RE.exec(pathname);
  if (!m) return null; // 루트 '/' 등 — 번호가 붙은 쪽이 아니다
  const rel = m[2].replace(/\.html$/, '').replace(/\/+$/, '') || 'index';
  return { lang: m[1], rel };
}

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) return next();

  // 검토용 시안(레드팀 검토표·채택되지 않은 디자인안)은 손님에게 보일 것이 아니다.
  // build.mjs 가 배포에서 빼긴 했지만, 그것만으로는 부족했다 — 중간 캐시에 남은 사본이
  // 이레(s-maxage=604800) 동안 계속 나갔고 캐시를 비워도 사라지지 않았다.
  // 여기는 캐시보다 앞이라 확실히 끊긴다. 내 PC 미리보기에는 그대로 있다.
  if (url.pathname === '/preview' || url.pathname.startsWith('/preview/')) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const res = await next();
  if (!(res.headers.get('Content-Type') || '').includes('text/html')) return res;

  const scope = pageScope(url.pathname);
  if (!scope) return res;

  // 세션 쿠키가 '있는지'만 본다. 진짜인지는 /api/auth/me 가 확인한다 —
  // 여기서 매번 DB 로 세션을 조회하면 손님이 보는 쪽까지 느려진다.
  const loggedIn = /(?:^|;\s*)dss_session=/.test(request.headers.get('Cookie') || '');

  let overrides = new Map();
  try {
    if (env.DB) {
      const { results } = await env.DB.prepare(
        'SELECT key, value FROM text_overrides WHERE key LIKE ? OR key LIKE ?'
      )
        .bind(`${scope.lang}:${scope.rel}:%`, `${scope.lang}:_:%`)
        .all();
      overrides = new Map((results || []).map((r) => [r.key, r.value]));
    }
  } catch {
    // DB 가 잠깐 안 되더라도 원문은 보여야 한다. 사이트가 통째로 죽는 것보다 낫다.
  }

  let rw = new HTMLRewriter();

  if (overrides.size) {
    rw = rw.on('[data-t]', {
      element(el) {
        const v = overrides.get(el.getAttribute('data-t'));
        // setInnerContent 는 기본이 '글자'다. 넣은 값에 <script> 가 섞여 있어도
        // 태그가 아니라 글자로 들어간다 — 고친 문구로 장난칠 길이 막힌다.
        if (v != null) el.setInnerContent(v);
      },
    });
  }

  if (loggedIn) {
    // 주소에 배포 번호를 붙인다. 편집 도구는 앞으로도 자주 고치는데 파일 이름이 고정이라,
    // 그냥 두면 브라우저가 옛 판을 네 시간 동안 붙들고 있어 고친 것이 반영되지 않는다.
    // (Cache-Control 을 no-cache 로 바꾸는 길은 막혀 있다 — 미들웨어에서도 _headers 에서도
    //  Pages 가 정적 파일 캐시를 자기 값으로 덮어쓴다. 그래서 주소를 바꾸는 쪽을 쓴다.)
    const build = (env.CF_PAGES_COMMIT_SHA || '').slice(0, 8);
    const src = '/assets/js/edit.js' + (build ? '?v=' + build : '');
    rw = rw.on('body', {
      element(el) {
        el.append(`<script src="${src}" defer></script>`, { html: true });
      },
    });
  } else {
    // 손님에게는 꼬리말 맨 아랫줄에 작은 글자 하나만.
    rw = rw.on('.f-bottom', {
      element(el) {
        el.append(
          `<span class="f-admin"><a href="/api/auth/kakao/login?next=${encodeURIComponent(
            url.pathname + url.search
          )}" rel="nofollow">관리자</a></span>`,
          { html: true }
        );
      },
    });
  }

  // 본문을 바꿨으므로 원본 ETag 를 떼어낸다.
  // 그대로 두면 브라우저가 "안 바뀌었다(304)"는 답을 받아 옛 문구를 계속 쓴다.
  const headers = new Headers(res.headers);
  headers.delete('ETag');

  return rw.transform(new Response(res.body, { status: res.status, statusText: res.statusText, headers }));
}
