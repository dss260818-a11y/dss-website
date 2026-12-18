// DSS 웹사이트 빌드 스크립트 (외부 의존성 없음)
//   node build.mjs   → dist/ 생성
// 언어 추가: src/i18n/<lang>.json 과 src/pages/<lang>/ 를 만들면 dist/<lang>/ 가 자동 생성된다.
// 데이터(src/data/*.json)의 문자열 값은 "모든 언어 공통" 문자열 또는 { "ko": …, "zh": …, "ja": …, "en": … } 객체.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// CSS·JS 주소에 내용 해시를 붙인다(?v=…). Cloudflare Pages 는 정적 파일을 브라우저에 4시간 붙들어 두게 해서,
// 파일 이름이 그대로면 새 HTML 이 옛 CSS 와 함께 보인다. 내용이 바뀌면 주소가 바뀌어 바로 새 파일을 받는다.
const assetVer = (rel) => crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 8);
const CSS_V = assetVer('assets/css/site.css');
const JS_V = assetVer('assets/js/site.js');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 언어 순서 = 헤더 언어 메뉴 순서. src/i18n + src/pages 가 모두 있는 언어만 빌드된다.
const LANG_ORDER = ['ko', 'ja', 'zh', 'en'];
const DEFAULT_LANG = 'ko';
// 메뉴에 '준비중'으로만 노출할 언어 (페이지가 아직 없는 언어를 예고할 때 사용)
const PLANNED = []; // 예: [{ lang: 'en', htmlLang: 'en', label: 'English' }]
const LANGS = LANG_ORDER.filter(l =>
  fs.existsSync(path.join(SRC, 'i18n', l + '.json')) && fs.existsSync(path.join(SRC, 'pages', l)));
const I18N = Object.fromEntries(LANGS.map(l => [l, readJSON(path.join(SRC, 'i18n', l + '.json'))]));

const site = readJSON(path.join(SRC, 'data', 'site.json'));
const products = readJSON(path.join(SRC, 'data', 'products.json'));
const resources = readJSON(path.join(SRC, 'data', 'resources.json'));
const careers = readJSON(path.join(SRC, 'data', 'careers.json'));

// 다국어 값 해석: 문자열이면 공통, 객체면 해당 언어 → 기본 언어 순
const L = (v, lang) => (v && typeof v === 'object' && !Array.isArray(v)) ? (v[lang] ?? v[DEFAULT_LANG] ?? '') : (v ?? '');

// 페이지 정의: file = URL 파일명, nav = i18n nav 키. 배열 순서가 메뉴 순서.
// header: false → 헤더 메뉴에서만 빼고 푸터·본문 링크는 유지 (레드팀 07)
const PAGES = [
  { file: 'index', nav: null },
  { file: 'about', nav: 'about' },
  { file: 'products', nav: 'products' },
  { file: 'inquiry', nav: 'inquiry' }, // 2026-11-25 자료실 → 온라인 문의 (resources.json·renderResources 는 남겨 둠)
  { file: 'careers', nav: 'careers' },
  { file: 'contact', nav: 'contact' },
];

const hasAsset = (rel) => !!rel && fs.existsSync(path.join(ROOT, 'assets', rel));
const findImg = (slot) => ['jpg', 'jpeg', 'png', 'webp'].map(e => `img/${slot}.${e}`).find(hasAsset);

// ---------- 공통 조각 ----------
const FOUNDED = 2006;
// 회사 로고 이미지 (assets/img/logo.png). 파일이 없으면 글자 워드마크로 대체.
const wordmark = (t, base, cls = '') => hasAsset('img/logo.png')
  ? `<span class="wordmark ${cls}"><img class="wm-img" src="${base}assets/img/logo.png" alt="${esc(t.footer.company)} DSS Co., Ltd." width="230" height="62"></span>`
  : `<span class="wordmark ${cls}"><span class="wm-main">DSS</span><span class="wm-sub">${esc(t.footer.company)} · Since ${FOUNDED}</span></span>`;
const ICON_GLOBE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>';
const ICON_CHEV = '<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

// relPath: 언어 폴더 기준 현재 페이지 경로 (예: 'repair', 'careers/field-engineer') → 언어 전환 시 같은 페이지로 이동
function header(t, cur, base, lang, relPath) {
  const items = PAGES.filter(p => p.nav && p.header !== false).map(p =>
    `<li><a href="${base}${lang}/${p.file}.html"${cur === p.file ? ' aria-current="page"' : ''}>${esc(t.nav[p.nav])}</a></li>`).join('');
  // 2026-11-30 언어 선택 = 국기 (assets/img/flags/<lang>.svg). 누르면 같은 페이지의 그 언어판으로 이동
  const flags = LANGS.map(l => `<a class="flag" href="${base}${l}/${relPath}.html" hreflang="${I18N[l].htmlLang}" lang="${I18N[l].htmlLang}" data-set-lang="${l}" title="${esc(I18N[l].label)}" aria-label="${esc(I18N[l].label)}"${l === lang ? ' aria-current="true"' : ''}><img src="${base}assets/img/flags/${l}.svg" alt="" width="27" height="18"></a>`).join('');
  return `<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand-link" href="${base}${lang}/index.html" aria-label="${esc(t.ui.homeAria)}">${wordmark(t, base)}</a>
    <nav class="gnb" id="gnb" aria-label="${esc(t.ui.gnbAria)}"><ul>${items}</ul></nav>
    <nav class="lang-flags" aria-label="${esc(t.langSwitch.label)}">${flags}</nav>
    <button class="menu-btn" type="button" aria-controls="gnb" aria-expanded="false"><span class="bars" aria-hidden="true"></span><span class="sr">${esc(t.menu)}</span></button>
  </div>
</header>`;
}

// 푸터 (레드팀 14): 워드마크 + Since 2006 / 메뉴 / 회사정보 한두 줄 / 언어 링크
function footer(t, base, lang, relPath) {
  const f = t.footer;
  // 값을 span 으로 한 겹 감싼다. 감싸는 태그가 없으면 tagTexts 가 번호를 붙일 자리가 없어
  // 주소·전화번호 같은 것을 고칠 수 없다(이름표인 <em>상호</em> 만 고쳐졌다).
  // 모양은 그대로다 — 구분선을 그리는 `.f-info span + span::before` 는 형제 span 에만
  // 걸리는데, 이 span 은 <em> 뒤에 오는 첫 자식이라 해당되지 않는다.
  const item = (k, v) => `<span><em>${esc(k)}</em> <span>${esc(v)}</span></span>`;
  const links = PAGES.filter(p => p.nav).map(p => `<li><a href="${base}${lang}/${p.file}.html">${esc(t.nav[p.nav])}</a></li>`).join('');
  const langs = LANGS.map(l => `<a href="${base}${l}/${relPath}.html" hreflang="${I18N[l].htmlLang}" lang="${I18N[l].htmlLang}" data-set-lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${esc(I18N[l].label)}</a>`).join('');
  return `<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="f-brand">${wordmark(t, base, 'on-dark')}<p class="f-tag">${esc(t.tagline)}</p></div>
    <ul class="f-nav">${links}</ul>
  </div>
  <div class="wrap f-info">
    <p>${item(f.companyLabel, f.company)}${item(f.ceo, L(site.ceo, lang))}${item(f.bizNo, L(site.bizNo, lang))}</p>
    <p>${item(f.address, L(site.address, lang))}${item(f.tel, L(site.tel, lang))}${item(f.email, L(site.email, lang))}</p>
  </div>
  <div class="wrap f-bottom"><span>© <span data-year>2026</span> DSS. ${esc(f.copy)}</span><span class="f-lang">${langs}</span></div>
</footer>`;
}

// ---------- 매크로 ----------
// {{img:slot|설명|비율}} → assets/img/<slot>.(jpg|png|webp) 가 있으면 사진, 없으면 아무것도 표시하지 않음 (레드팀 04).
// 사진 파일을 해당 이름으로 넣고 다시 빌드하면 그 자리에 자동으로 나타난다.
function imgSlot(slot, label, ratio, base) {
  const [w, h] = ratio.split(':');
  const found = findImg(slot);
  if (found) return `<figure class="photo" style="aspect-ratio:${w}/${h}"><img src="${base}assets/${found}" alt="${esc(label)}" loading="lazy"></figure>`;
  return `<!-- photo slot: assets/img/${esc(slot)}.jpg (${esc(ratio)}) -->`;
}

// 취급 브랜드 띠 (레드팀 18): products.json 의 브랜드. assets/img/brand-<id>.(png|svg|jpg) 로고가 있으면 로고, 없으면 글자 로고
function renderBrands(t, base, lang) {
  // 2026-12-09 홈 2화면: 로고만 표시(클릭·팝업 없음). 브랜드 전환은 아래 제품 칸의 파트너 탭(renderProductLines)
  const logos = products.brands.filter(b => !b.own).map(b => { // own = 자사 브랜드(DSS): 파트너사 띠에서 제외
    const file = ['png', 'svg', 'jpg', 'webp'].map(e => `img/brand-${b.id}.${e}`).find(hasAsset);
    const name = L(b.name, lang);
    const mark = file ? `<img src="${base}assets/${file}" alt="${esc(name)}">` : `<span class="brand-word">${esc(name)}</span>`;
    return `<li class="brand-item"><span class="brand-mark">${mark}</span></li>`;
  }).join('');
  return `<section class="brand-strip" aria-label="${esc(t.ui.brandsTitle)}"><div class="wrap">
    <p class="brand-strip-label">${esc(t.ui.brandsTitle)}</p>
    <ul class="brand-logos">${logos}</ul>
  </div></section>`;
}

// 제품 카드의 품목 아이콘 (레드팀 12) — 선 아이콘, 품목별 색조는 CSS (data-cat)
const CAT_ICON = {
  'rf-generator': '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="10" width="36" height="28" rx="3"/><path d="M12 24c2-5 4-5 6 0s4 5 6 0 4-5 6 0 4 5 6 0"/><path d="M14 38v4M34 38v4"/></svg>',
  'matching-box': '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="8" width="32" height="32" rx="3"/><path d="M4 24h8M36 24h8"/><path d="M16 24c0-4 3-4 3 0s3 4 3 0 3-4 3 0 3 4 3 0"/></svg>',
  'tc': '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="10" width="32" height="28" rx="3"/><circle cx="20" cy="24" r="6"/><path d="M20 24l3-3"/><path d="M31 19h4M31 24h4M31 29h4"/></svg>',
  default: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 6l16 9v18l-16 9-16-9V15z"/><path d="M8 15l16 9 16-9M24 24v18"/></svg>',
};

// 글자 폭 어림(em): 한글·한자·가나·전각 1, 대문자 0.68, 그 밖의 반각 0.55 — oneLine 제품명의 글자 크기 맞춤용
const emWidth = str => [...str].reduce((w, ch) => w + (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 1 : /[A-Z]/.test(ch) ? 0.68 : 0.55), 0) * 1.04;

function renderProducts(t, base, lang) {
  const brandName = Object.fromEntries(products.brands.map(b => [b.id, L(b.name, lang)]));
  const catName = Object.fromEntries(products.categories.map(c => [c.id, L(c.name, lang)]));
  const chip = (group, id, name, on) => `<button type="button" class="chip" data-filter-${group}="${esc(id)}" aria-pressed="${on}">${esc(name)}</button>`;
  // 필터는 한 줄 "브랜드 · 품목": 제품에 있는 브랜드+품목 조합마다 칩 하나, 칩 안에 브랜드명(위)·품목명(아래) 두 줄 (2026-12-08)
  const bcKey = p => `${p.brand || ""}|${p.category}`;
  const combos = [...new Map(products.items.map(p => [bcKey(p), p])).values()];
  const filters = `<div class="filters" data-filter-root>
    <div class="filter-row"><span class="filter-label">${esc(t.ui.brandCategory)}</span>${chip("bc", "all", t.common.all, true)}${combos.map(p => `<button type="button" class="chip chip-bc" data-filter-bc="${esc(bcKey(p))}" aria-pressed="false">${p.brand ? `<span class="chip-brand">${esc(brandName[p.brand])}</span>` : ""}<span class="chip-cat">${esc(catName[p.category])}</span></button>`).join("")}</div>
  </div>`;
  // 카드 위 줄 (2026-12-09): 브랜드만. products.json 브랜드에 showCategory: true 면(세진) "브랜드 · 품목"
  const cards = products.items.map(p => {
    const ok = hasAsset(p.image);
    const name = L(p.name, lang);
    const media = ok
      ? `<div class="pc-media"><img src="${base}assets/${esc(p.image)}" alt="${esc(name)}" loading="lazy"></div>`
      : `<div class="pc-media pc-noimg" aria-hidden="true"><span class="pc-noimg-icon">${CAT_ICON[p.category] || CAT_ICON.default}</span><span class="pc-noimg-cat">${esc(catName[p.category])}</span>${p.brand ? `<span class="pc-noimg-brand">${esc(brandName[p.brand])}</span>` : ''}</div>`;
    return `<article class="product-card${ok ? '' : ' is-noimg'}" data-bc="${esc(bcKey(p))}" data-brand="${esc(p.brand || '')}" data-cat="${esc(p.category)}">
      ${media}
      <div class="pc-body">
        <p class="pc-meta">${p.brand && !products.brands.find(b => b.id === p.brand)?.showCategory ? esc(brandName[p.brand]) : (p.brand ? esc(brandName[p.brand]) + ' · ' : '') + esc(catName[p.category])}</p>
        <h3 class="pc-name${p.oneLine ? ' is-one-line' : ''}"${p.oneLine ? ` style="--fit:${emWidth(name).toFixed(2)}"` : ''}>${esc(name)}</h3>
        ${L(p.spec, lang) ? `<p class="pc-spec">${esc(L(p.spec, lang))}</p>` : ''}
        ${p.repair ? `<span class="pc-tag">${esc(t.ui.repairTarget)}</span>` : ''}
      </div>
    </article>`;
  }).join('');
  const brandIntro = products.brands.filter(b => !b.own).map(b =>
    `<div class="brand-row">${['png', 'svg', 'jpg', 'webp'].map(e => `img/brand-${b.id}.${e}`).filter(hasAsset).slice(0, 1).map(f => `<img class="brand-row-logo" src="${base}assets/${f}" alt="">`).join('')}<h3>${esc(brandName[b.id])}</h3><p>${esc(L(b.desc, lang))}</p>${b.url ? `<p class="brand-row-link"><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(t.ui.website)} ↗</a></p>` : ''}</div>`).join('');
  return `<section class="section"><div class="wrap">
    <h2 class="sec-title">${esc(t.ui.brandsTitle)}</h2>
    <div class="brand-list">${brandIntro}</div>
    <h2 class="sec-title">${esc(t.ui.productsTitle)}</h2>
    ${combos.length > 1 ? filters : ''}
    ${products.categories.filter(c => c.note).map(c => `<p class="cat-note" data-cat-note="${esc(c.id)}" hidden>${esc(L(c.note, lang))}</p>`).join("")}
    <div class="product-grid" data-list>${cards}</div>
    <p class="empty" data-empty hidden>${esc(t.common.noResult)}</p>
  </div></section>`;
}

// 홈의 제품 분야 카드: products.json 의 categories 순서, 분야별 첫 제품 사진 + 품목명 목록
function renderProductLines(t, base, lang) {
  // products.json 의 homeBrands 가 있으면 홈에는 그 브랜드 제품만 제품별 카드로 (2026-12-01 교산만).
  // 다른 브랜드 제품 카드도 hidden 으로 함께 넣어 두고, 파트너 탭을 클릭하면 그 브랜드 제품으로 바뀜 (site.js)
  if (products.homeBrands?.length) {
    const order = products.brands.map(b => b.id);
    const branded = products.items.filter(p => p.brand && !products.brands.find(b => b.id === p.brand)?.own).sort((a, b) => order.indexOf(a.brand) - order.indexOf(b.brand));
    const first = products.brands.find(b => b.id === products.homeBrands[0]);
    // 2026-12-09: 브랜드 이름 칸을 파트너 탭 줄로 (같은 모양의 칸을 옆에 나란히, 클릭하면 그 브랜드 제품으로 바뀜, site.js)
    const tabs = products.brands.filter(b => !b.own && branded.some(p => p.brand === b.id));
    return `<div class="line-brands" role="group" aria-label="${esc(t.ui.brandsTitle)}">${tabs.map(b => `<button type="button" class="line-brand" data-line-tab="${esc(b.id)}" aria-pressed="${b.id === first?.id}">${esc(L(b.name, lang))}</button>`).join('')}</div>
    <div class="line-grid" data-line-grid>${branded.map(p => `<a class="line-card" href="products.html" data-brand="${esc(p.brand)}"${products.homeBrands.includes(p.brand) ? "" : " hidden"}>
      ${hasAsset(p.image) ? `<span class="line-media"><img src="${base}assets/${esc(p.image)}" alt="${esc(L(p.name, lang))}" loading="lazy"></span>` : ""}
      <span class="line-body"><span class="line-name">${esc(L(p.name, lang))}</span>
      ${L(p.spec, lang) ? `<span class="line-desc">${esc(L(p.spec, lang))}</span>` : ""}</span>
    </a>`).join("")}</div>`;
  }
  if (products.categories.length === 1) {
    return `<div class="line-grid">${products.items.map(p => `<a class="line-card" href="products.html">
      ${hasAsset(p.image) ? `<span class="line-media"><img src="${base}assets/${esc(p.image)}" alt="${esc(L(p.name, lang))}" loading="lazy"></span>` : ''}
      <span class="line-body"><span class="line-name">${esc(L(p.name, lang))}</span>
      ${L(p.spec, lang) ? `<span class="line-desc">${esc(L(p.spec, lang))}</span>` : ''}</span>
    </a>`).join('')}</div>`;
  }
  const cards = products.categories.map(c => {
    const items = products.items.filter(p => p.category === c.id);
    const pic = items.find(p => hasAsset(p.image));
    return `<a class="line-card" href="products.html">
      ${pic ? `<span class="line-media"><img src="${base}assets/${esc(pic.image)}" alt="" loading="lazy"></span>` : ''}
      <span class="line-body"><span class="line-name">${esc(L(c.name, lang))}</span>
      ${c.desc ? `<span class="line-desc">${esc(L(c.desc, lang))}</span>` : ''}
      <span class="line-items">${items.map(p => esc(L(p.name, lang))).join(' · ')}</span></span>
    </a>`;
  }).join('');
  return `<div class="line-grid">${cards}</div>`;
}

function renderResources(t, base, lang) {
  const cat = Object.fromEntries(resources.categories.map(c => [c.id, L(c.name, lang)]));
  const chips = [`<button type="button" class="chip" data-filter-cat="all" aria-pressed="true">${esc(t.common.all)}</button>`,
    ...resources.categories.map(c => `<button type="button" class="chip" data-filter-cat="${esc(c.id)}" aria-pressed="false">${esc(cat[c.id])}</button>`)].join('');
  const rows = resources.items.map(r => {
    const rel = 'files/' + L(r.file, lang);
    const ok = hasAsset(rel);
    const title = L(r.title, lang), brand = L(r.brand, lang);
    let size = '';
    if (ok) {
      const b = fs.statSync(path.join(ROOT, 'assets', rel)).size;
      size = b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.ceil(b / 1024) + ' KB';
    }
    const btn = ok
      ? `<a class="btn btn-sm" href="${base}assets/${esc(rel)}" download>${esc(t.common.download)} <small>PDF · ${size}</small></a>`
      : `<span class="btn btn-sm is-disabled" aria-disabled="true">${esc(t.common.fileSoon)}</span>`;
    return `<li class="res-row" data-cat="${esc(r.category)}" data-text="${esc((title + ' ' + brand + ' ' + cat[r.category]).toLowerCase())}">
      <span class="res-cat">${esc(cat[r.category])}</span>
      <span class="res-title">${esc(title)}</span>
      <span class="res-brand">${esc(brand)}</span>
      <span class="res-date">${esc(L(r.date, lang))}</span>
      <span class="res-act">${btn}</span>
    </li>`;
  }).join('');
  const h = t.ui.resHead;
  return `<section class="section"><div class="wrap">
    <div class="filters filters-inline" data-filter-root>
      <div class="filter-row">${chips}</div>
      <label class="search"><span class="sr">${esc(t.common.search)}</span><input type="search" placeholder="${esc(t.ui.resSearch)}" data-search></label>
    </div>
    <ul class="res-list" data-list>
      <li class="res-row res-head" aria-hidden="true"><span>${esc(h[0])}</span><span>${esc(h[1])}</span><span>${esc(h[2])}</span><span>${esc(h[3])}</span><span></span></li>
      ${rows}
    </ul>
    <p class="empty" data-empty hidden>${esc(t.common.noResult)}</p>
  </div></section>`;
}

const STATUS_CLS = { open: 'is-open', always: 'is-always', closed: 'is-closed' };
const status = (c, t) => [t.ui.status[c.status] || t.ui.status.open, STATUS_CLS[c.status] || STATUS_CLS.open];

function renderCareerList(t, lang) {
  const rows = careers.items.map(c => {
    const [s, cls] = status(c, t);
    return `<li><a class="job-row${c.status === 'closed' ? ' is-closed' : ''}" href="careers/${esc(c.id)}.html">
      <span class="badge ${cls}">${esc(s)}</span>
      <span class="job-title">${esc(L(c.title, lang))}</span>
      <span class="job-meta">${esc(L(c.team, lang))} · ${esc(L(c.type, lang))} · ${esc(L(c.location, lang))}</span>
      <span class="job-period">${esc(c.status === 'always' ? t.ui.always : L(c.period, lang))}</span>
    </a></li>`;
  }).join('');
  return careers.items.length ? `<ul class="job-list">${rows}</ul>` : `<p class="empty-note">${esc(t.ui.noJobs)}</p>`;
}

function renderCareerDetail(c, t, lang) {
  const [s, cls] = status(c, t);
  const secs = c.sections.map(x => `<section class="job-sec"><h2>${esc(L(x.h, lang))}</h2><p>${esc(L(x.body, lang))}</p></section>`).join('');
  return `<section class="page-head"><div class="wrap">
    <p class="eyebrow"><a href="../careers.html">${esc(t.nav.careers)}</a></p>
    <span class="badge ${cls}">${esc(s)}</span>
    <h1>${esc(L(c.title, lang))}</h1>
    <p class="lead">${esc(L(c.team, lang))} · ${esc(L(c.type, lang))} · ${esc(L(c.location, lang))}${c.status === 'always' ? '' : ' · ' + esc(L(c.period, lang))}</p>
  </div></section>
  <section class="section"><div class="wrap job-detail">
    <div class="job-body">${secs}</div>
    <aside class="apply-box">
      <h2>${esc(t.ui.applyTitle)}</h2>
      <p>${esc(t.ui.applyBody)}</p>
      <p class="apply-mail">${esc(L(site.recruitEmail, lang))}</p>
      <p class="note">${esc(t.ui.applyNote)}</p>
      <a class="btn btn-ghost" href="../careers.html">${esc(t.ui.back)}</a>
    </aside>
  </div></section>`;
}

// ---------- 렌더링 ----------
// 텍스트 노드 안의 [ ... ] 를 '미확정 항목' 표기로 감싼다 (속성값은 건드리지 않음).
const markTBD = (html, t) => html.replace(/>([^<]*)</g, (m, txt) =>
  '>' + txt.replace(/\[([^\]\n]{1,120})\]/g, `<span class="tbd" title="${esc(t.ui.tbdTitle)}">[$1]</span>`) + '<');

// 정리 단계:
//  - data-hide 가 붙은 섹션은 빼고 빌드 (예: 인증 목록 확정 전의 '보유 인증')
//  - data-photo-section 섹션은 실제 사진(<img>)이 하나도 없으면 통째로 뺌 (사진을 넣으면 자동으로 다시 나타남)
//  - 페이지 안 목차(.subnav)에서 가리키는 섹션이 사라진 링크는 함께 뺌
function tidy(html) {
  html = html.replace(/<section\b[^>]*\bdata-hide\b[^>]*>[\s\S]*?<\/section>\s*/g, '');
  html = html.replace(/<section\b[^>]*\bdata-photo-section\b[^>]*>[\s\S]*?<\/section>\s*/g, (m) => /<img\b/.test(m) ? m : '');
  html = html.replace(/(<nav class="subnav"[\s\S]*?<\/nav>)/, (nav) =>
    nav.replace(/\s*<li><a href="#([\w-]+)">[^<]*<\/a><\/li>/g, (li, id) => new RegExp(`id="${id}"`).test(html) ? li : ''));
  return html;
}

function expand(body, t, base, lang) {
  return tidy(body
    .replace(/\{\{img:([^|}]+)\|([^|}]+)(?:\|([^}]+))?\}\}/g, (m, s, l, r) => imgSlot(s.trim(), l.trim(), (r || '4:3').trim(), base))
    .replace(/\{\{brands\}\}/g, () => renderBrands(t, base, lang))
    .replace(/\{\{products\}\}/g, () => renderProducts(t, base, lang))
    .replace(/\{\{productLines\}\}/g, () => renderProductLines(t, base, lang))
    .replace(/\{\{resources\}\}/g, () => renderResources(t, base, lang))
    .replace(/\{\{careers\}\}/g, () => renderCareerList(t, lang))
    .replace(/\{\{site\.(\w+)\}\}/g, (m, k) => esc(L(site[k], lang)))
    .replace(/\{\{mapEmbed\}\}/g, () => site.mapEmbedUrl
      ? `<div class="map-wrap"><iframe class="map-frame" src="${esc(L(site.mapEmbedUrl, lang))}" title="${esc(t.ui.mapIframe)}" loading="lazy"></iframe>${site.mapStation ? `<span class="map-station" style="left:calc(50% + ${site.mapStation.dx}px);top:calc(50% + ${site.mapStation.dy}px)" aria-hidden="true"><svg viewBox="0 0 16 16"><rect x="3" y="1.5" width="10" height="10" rx="2.5"/><path d="M5.5 14.5l1.5-3M10.5 14.5l-1.5-3M5 7.5h6"/></svg>${esc(L(site.mapStation.label, lang))}</span>` : ""}</div>`
      : `<div class="map-frame photo-slot"><figcaption><strong>${esc(t.ui.mapTitle)}</strong><span>${esc(t.ui.mapHelp)}</span></figcaption></div>`));
}

// ---------- 문구마다 번호 붙이기 ----------
// 로그인한 편집자가 문구를 고칠 수 있도록, 글자만 들어 있는 요소에 보이지 않는 번호를 단다.
//
// 번호는 '원문 그 자체'에서 뽑는다(해시). src/pages/*.html 에 번호를 적어 넣지 않으므로
// 페이지 파일을 건드릴 일이 없다 — 이 저장소는 둘이 나눠 쓰고 있어서 그게 중요하다.
// 순서가 바뀌어도 번호가 밀리지 않는 것도 같은 이유다.
//
// 대신 원문을 고치면 번호가 바뀌어 그 자리의 수정본이 자동으로 버려진다. 그게 맞는 동작이다 —
// 한국어 원문이 바뀌었는데 예전 수정본이 남아 있는 쪽이 훨씬 나쁘다.
//
// 자식 태그가 섞인 문구(<h1>…<em>…</em>…</h1>)는 일부러 건너뛴다. 통째로 바꾸게 두면
// 링크나 줄바꿈이 사라지고, 걸러내는 장치도 필요해진다. 글자만 있는 것부터 시작한다.
const EDITABLE = 'h1|h2|h3|h4|h5|h6|p|li|dt|dd|th|td|figcaption|blockquote|a|span';
const TAG_RE = new RegExp(`<(${EDITABLE})\\b([^>]*)>([^<>]+)</\\1>`, 'g');
const textKey = (s) => crypto.createHash('sha1').update(s).digest('base64url').slice(0, 10);
let tagged = 0;

// 언어 사이의 짝 목록. 한국어를 고쳤을 때 영·중·일판의 어느 자리에 넣을지 알려면
// 이게 있어야 한다 — 번호가 원문 해시라서 'ko:index:abc' 만 보고는 영어판 자리를 알 수 없다.
// 네 언어의 쪽 구조가 같다는 점을 이용해 '같은 쪽의 같은 순번'끼리 묶는다.
const textmap = {};

// used(순번 카운터)를 밖에서 받는 이유: 머리말과 꼬리말은 따로 호출되지만 번호가 ko:_ 로 같다.
// 카운터를 안에서 새로 만들면 양쪽에 다 있는 '회사소개' 가 같은 번호를 받아 함께 바뀐다.
function tagTexts(html, scope, used, collect) {
  return html.replace(TAG_RE, (m, tag, attrs, text) => {
    if (!text.trim()) return m;                    // 공백뿐
    if (/\bdata-t=/.test(attrs)) return m;         // 이미 달렸다
    if (/\bclass="[^"]*\btbd\b/.test(attrs)) return m; // 미확정 표시는 고칠 대상이 아니다
    const body = text.trim();
    const base = textKey(body);
    const n = (used.get(base) ?? 0) + 1;           // 같은 글이 한 쪽에 여러 번 나오면 순번을 붙인다
    used.set(base, n);
    const id = base + (n > 1 ? '-' + n : '');
    collect.push([id, body]);                      // 원문도 함께 — 고치는 창에서 네 언어를 나란히 보여준다
    tagged++;
    return `<${tag}${attrs} data-t="${scope}:${id}">${text}</${tag}>`;
  });
}

function page({ t, lang, relPath, title, desc, body, depth, cur }) {
  const base = '../'.repeat(depth);

  // 머리말·꼬리말은 번호가 ko:_ 로 같으므로 카운터를 함께 쓴다.
  const commonUsed = new Map(), commonKeys = [];
  const pageUsed = new Map(), pageKeys = [];
  const headHtml = tagTexts(header(t, cur, base, lang, relPath), `${lang}:_`, commonUsed, commonKeys);
  const bodyHtml = tagTexts(markTBD(expand(body, t, base, lang), t), `${lang}:${relPath}`, pageUsed, pageKeys);
  const footHtml = tagTexts(markTBD(footer(t, base, lang, relPath), t), `${lang}:_`, commonUsed, commonKeys);

  // '_' 는 어느 쪽에서 적어도 같은 값이다 — 덮어써도 된다.
  (textmap['_'] ??= {})[lang] = commonKeys;
  (textmap[relPath] ??= {})[lang] = pageKeys;

  const alt = [...LANGS.map(l => `<link rel="alternate" hreflang="${I18N[l].htmlLang}" href="${base}${l}/${relPath}.html">`),
    `<link rel="alternate" hreflang="x-default" href="${base}${DEFAULT_LANG}/${relPath}.html">`].join('\n');
  return `<!doctype html>
<html lang="${t.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${alt}
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${base}assets/css/site.css?v=${CSS_V}">
</head>
<body data-page="${cur}">
${headHtml}
<main id="main">
${bodyHtml}
</main>
${footHtml}
<script src="${base}assets/js/site.js?v=${JS_V}" defer></script>
</body>
</html>
`;
}

// ---------- 없는 페이지(404) ----------
// Cloudflare Pages 는 요청 경로에서 가장 가까운 404.html 을 찾아 404 상태로 돌려준다.
// 이 파일이 없으면 루트 index.html 을 200 으로 내주기 때문에, 오타 주소가 전부
// '정상 페이지'가 되어 검색엔진에 그대로 색인된다. (Render 에서는 404 가 나왔다)
const NOT_FOUND = {
  ko: { title: '페이지를 찾을 수 없습니다', lead: '주소가 바뀌었거나 삭제된 페이지입니다.', home: '홈으로' },
  ja: { title: 'ページが見つかりません', lead: 'アドレスが変更されたか、削除されたページです。', home: 'ホームへ' },
  zh: { title: '找不到页面', lead: '该页面可能已移动或被删除。', home: '返回首页' },
  en: { title: 'Page not found', lead: 'This page may have moved or been removed.', home: 'Go to home' },
};
const notFound = (lang) => NOT_FOUND[lang] ?? NOT_FOUND[DEFAULT_LANG];

// 페이지 파일 첫 줄: <!-- title: ... | desc: ... -->
function parsePage(src) {
  const m = src.match(/^<!--\s*title:\s*(.*?)\s*\|\s*desc:\s*(.*?)\s*-->\s*/);
  return m ? { title: m[1], desc: m[2], body: src.slice(m[0].length) } : { title: 'DSS', desc: '', body: src };
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
// 디자인 시안 등 검토용 페이지 (사이트 메뉴에는 연결되지 않음) → dist/preview/
//
// 인터넷 배포에는 넣지 않는다. 메뉴에 링크가 없을 뿐 주소를 치면 누구나 열 수 있었고,
// 레드팀 검토표('고칠 부분')와 채택되지 않은 시안이 손님에게 그대로 보였다.
// 회사 얼굴인 사이트에 둘 것이 아니다.
//
// 내 PC 미리보기(node serve.mjs)에서는 그대로 둔다 — 검토하던 길까지 막을 이유는 없다.
// Cloudflare 빌드에는 CF_PAGES 가 설정돼 있어 그것으로 가른다.
const DEPLOYING = !!process.env.CF_PAGES;
if (!DEPLOYING && fs.existsSync(path.join(SRC, 'preview'))) {
  copyDir(path.join(SRC, 'preview'), path.join(DIST, 'preview'));
}
let count = 0;
for (const lang of LANGS) {
  const t = I18N[lang];
  const out = path.join(DIST, lang);
  fs.mkdirSync(path.join(out, 'careers'), { recursive: true });
  for (const p of PAGES) {
    const src = path.join(SRC, 'pages', lang, p.file + '.html');
    if (!fs.existsSync(src)) { console.warn(`! 누락: src/pages/${lang}/${p.file}.html`); continue; }
    const { title, desc, body } = parsePage(fs.readFileSync(src, 'utf8'));
    fs.writeFileSync(path.join(out, p.file + '.html'), page({ t, lang, relPath: p.file, title, desc, body, depth: 1, cur: p.file }));
    count++;
  }
  for (const c of careers.items) {
    const title = L(c.title, lang);
    fs.writeFileSync(path.join(out, 'careers', c.id + '.html'),
      page({ t, lang, relPath: 'careers/' + c.id, title: `${title} | ${t.nav.careers} | DSS`, desc: title, body: renderCareerDetail(c, t, lang), depth: 2, cur: 'careers' }));
    count++;
  }
  // 언어별 404. /ko/없는주소 는 dist/ko/404.html 이 받는다.
  // count 에는 넣지 않는다 — 메뉴로 갈 수 있는 쪽수가 아니다.
  const nf = notFound(lang);
  fs.writeFileSync(path.join(out, '404.html'), page({
    t, lang, relPath: '404', title: `${nf.title} | DSS`, desc: nf.lead, depth: 1, cur: '404',
    body: `<section class="section">
  <div class="wrap">
    <p class="eyebrow">404</p>
    <h1 class="sec-title">${esc(nf.title)}</h1>
    <p class="sec-lead">${esc(nf.lead)}</p>
    <p class="more-link"><a href="index.html">${esc(nf.home)} →</a></p>
  </div>
</section>`,
  }));
}

// 루트: 사용자가 고른 언어(저장값) → 브라우저 언어 → 기본 언어 순으로 이동
fs.writeFileSync(path.join(DIST, 'index.html'), `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>DSS</title>
<script>
(function () {
  var langs = ${JSON.stringify(LANGS)}, pick = null;
  try { pick = localStorage.getItem('dss-lang'); } catch (e) {}
  if (langs.indexOf(pick) < 0) {
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    pick = nav.toLowerCase().slice(0, 2);
  }
  location.replace((langs.indexOf(pick) >= 0 ? pick : '${DEFAULT_LANG}') + '/index.html');
})();
</script>
<noscript><meta http-equiv="refresh" content="0; url=${DEFAULT_LANG}/index.html"></noscript>
</head><body><a href="${DEFAULT_LANG}/index.html">DSS</a></body></html>
`);
// 루트 404 — 언어 폴더 밖의 없는 주소(예: /foo, /api/오타)가 여기로 온다.
// 어느 깊이에서 열릴지 모르므로 링크를 절대경로로 쓴다. 상대경로였다면
// /a/b/c 같은 주소에서 /a/b/ko/... 를 가리켜 깨진다.
// 어느 언어를 보여줄지도 알 수 없으므로 넷을 나란히 둔다.
fs.writeFileSync(path.join(DIST, '404.html'), `<!doctype html>
<html lang="${I18N[DEFAULT_LANG].htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(notFound(DEFAULT_LANG).title)} | DSS</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/assets/css/site.css?v=${CSS_V}">
</head>
<body data-page="404">
<main id="main">
  <section class="section">
    <div class="wrap">
      <p class="eyebrow">404</p>
${LANGS.map(l => `      <p class="sec-lead"><strong>${esc(notFound(l).title)}</strong> &nbsp;<a href="/${l}/index.html">${esc(notFound(l).home)} →</a></p>`).join('\n')}
    </div>
  </section>
</main>
</body>
</html>
`);
// 언어 사이 짝 목록. 고치는 창이 이것을 읽어 네 언어를 나란히 보여주고,
// 저장할 때 각 언어의 어느 자리인지 찾는다.
// 짝은 '같은 쪽의 같은 순번'이다 — 네 언어의 쪽 구조가 같아야 성립한다.
// 구조가 어긋나면 엉뚱한 자리에 번역이 들어가므로, 어긋난 쪽은 아예 빼고 경고한다.
let dropped = 0;
for (const [p, byLang] of Object.entries(textmap)) {
  const counts = LANGS.map((l) => byLang[l]?.length ?? 0);
  if (new Set(counts).size > 1) {
    console.warn(`! 언어별 문구 수가 다르다 → 자동번역에서 제외: ${p} (${LANGS.map((l, i) => `${l} ${counts[i]}`).join(' / ')})`);
    delete textmap[p];
    dropped++;
  }
}
fs.writeFileSync(path.join(DIST, 'textmap.json'), JSON.stringify({ langs: LANGS, pages: textmap }));

console.log(
  `built ${count} pages + 404 → dist/ (langs: ${LANGS.join(', ')}), 고칠 수 있는 문구 ${tagged}개` +
    (dropped ? `, 짝이 안 맞아 제외한 쪽 ${dropped}개` : '')
);
