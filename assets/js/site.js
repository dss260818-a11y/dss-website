// DSS — site.js (모바일 메뉴, 목록 필터/검색)
(function () {
  // 모바일 메뉴
  var btn = document.querySelector('.menu-btn');
  var gnb = document.getElementById('gnb');
  if (btn && gnb) {
    var setOpen = function (open) {
      btn.setAttribute('aria-expanded', String(open));
      gnb.classList.toggle('is-open', open);
      document.body.classList.toggle('nav-open', open);
    };
    btn.addEventListener('click', function () { setOpen(btn.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    window.matchMedia('(min-width: 1025px)').addEventListener('change', function (m) { if (m.matches) setOpen(false); });
  }

  // 목록 필터: [data-filter-root] 의 chip(data-filter-<group>) + 선택적 검색창(data-search)
  // 항목은 [data-list] 의 자식 중 data-<group> 속성을 가진 요소
  document.querySelectorAll('[data-filter-root]').forEach(function (root) {
    var scope = root.parentElement;
    var list = scope.querySelector('[data-list]');
    var empty = scope.querySelector('[data-empty]');
    var search = root.querySelector('[data-search]');
    var state = {};
    root.querySelectorAll('.chip').forEach(function (chip) {
      var attr = Array.prototype.find.call(chip.attributes, function (a) { return a.name.indexOf('data-filter-') === 0; });
      if (!attr) return;
      var group = attr.name.slice('data-filter-'.length);
      state[group] = state[group] || 'all';
      chip.addEventListener('click', function () {
        state[group] = attr.value;
        root.querySelectorAll('[data-filter-' + group + ']').forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
        apply();
      });
    });
    if (search) search.addEventListener('input', apply);

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : '';
      var shown = 0;
      Array.prototype.forEach.call(list.children, function (item) {
        if (item.classList.contains('res-head')) return;
        var ok = Object.keys(state).every(function (g) { return state[g] === 'all' || item.getAttribute('data-' + g) === state[g]; });
        if (ok && q) ok = (item.getAttribute('data-text') || item.textContent.toLowerCase()).indexOf(q) !== -1;
        item.hidden = !ok;
        if (ok) shown++;
      });
      if (empty) empty.hidden = shown > 0;
    }
  });

  // 언어 드롭다운: 바깥 클릭·Esc 로 닫기, 고른 언어 기억 (루트 주소 접속 시 사용)
  var lang = document.querySelector('details.lang');
  if (lang) {
    document.addEventListener('click', function (e) { if (lang.open && !lang.contains(e.target)) lang.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lang.open) { lang.open = false; lang.querySelector('summary').focus(); } });
    lang.querySelectorAll('[data-set-lang]').forEach(function (a) {
      a.addEventListener('click', function () { try { localStorage.setItem('dss-lang', a.getAttribute('data-set-lang')); } catch (err) {} });
    });
  }

  // 페이지 안 목차(탭): 지금 보고 있는 섹션의 탭을 강조
  var tabs = document.querySelectorAll('.subnav a[href^="#"]');
  if (tabs.length) {
    var targets = Array.prototype.map.call(tabs, function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    var markTab = function () {
      var y = window.scrollY + 160, cur = 0;
      targets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top + window.scrollY <= y) cur = i; });
      tabs.forEach(function (a, i) { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    window.addEventListener('scroll', markTab, { passive: true });
    markTab();
  }

  // 검토 모드: 미확정 [ ] 표시를 차분하게 — 이 PC의 미리보기(localhost)에서만 버튼 표시
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    var root = document.documentElement, calm = false;
    try { calm = localStorage.getItem('dss-calm') === '1'; } catch (err) {}
    root.classList.toggle('calm', calm);
    var tb = document.createElement('button');
    tb.type = 'button'; tb.className = 'review-toggle'; tb.textContent = '검토 모드';
    tb.title = '미확정 [ ] 표시를 차분하게 보기 (미리보기 전용)';
    tb.setAttribute('aria-pressed', String(calm));
    tb.addEventListener('click', function () {
      calm = !calm; root.classList.toggle('calm', calm); tb.setAttribute('aria-pressed', String(calm));
      try { localStorage.setItem('dss-calm', calm ? '1' : '0'); } catch (err) {}
    });
    document.body.appendChild(tb);
  }

  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
