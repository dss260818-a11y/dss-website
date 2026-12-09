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
  // 제품명 한 줄 맞춤(products.json oneLine): 칸 폭에 들어갈 때까지 17px 에서 0.5px 씩 줄임. CSS 의 어림값은 스크립트가 꺼졌을 때용
  function fitOneLine() {
    document.querySelectorAll('.pc-name.is-one-line').forEach(function (el) {
      if (!el.clientWidth) return;
      var fs = 17;
      el.style.fontSize = fs + 'px';
      while (el.scrollWidth > el.clientWidth && fs > 10) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    });
  }
  fitOneLine();
  window.addEventListener('resize', fitOneLine);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitOneLine);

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
      fitOneLine();
      // 품목 칩별 안내문 (products.json categories[].note): 그 품목을 골랐을 때만 표시
      scope.querySelectorAll("[data-cat-note]").forEach(function (n) { n.hidden = !(shown > 0 && (state.cat || (state.bc || "").split("|")[1]) === n.getAttribute("data-cat-note")); });
    }
  });

  // 홈: 파트너사 로고 클릭 → 아래 "취급 제품" 칸을 그 브랜드 제품으로 바꾸고 그 칸으로 이동 (2026-12-01)
  var lineGrid = document.querySelector('[data-line-grid]');
  if (lineGrid) {
    var lineBrand = document.querySelector('[data-line-brand]');
    var marks = document.querySelectorAll('.brand-mark[data-brand]');
    marks.forEach(function (m) {
      m.addEventListener('click', function (e) {
        e.preventDefault();
        var id = m.getAttribute('data-brand');
        Array.prototype.forEach.call(lineGrid.children, function (c) { c.hidden = c.getAttribute('data-brand') !== id; });
        marks.forEach(function (o) { if (o === m) o.setAttribute('aria-current', 'true'); else o.removeAttribute('aria-current'); });
        if (lineBrand) lineBrand.textContent = m.getAttribute('data-brand-name');
        m.blur();
        var sec = document.getElementById('lines') || lineGrid;
        if (!document.documentElement.classList.contains('fp-on')) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); // 풀페이지 홈에서는 같은 화면 안이라 이동 안 함
      });
    });
  }

  // 언어 선택(국기·푸터 링크): 고른 언어를 기억
  document.querySelectorAll('[data-set-lang]').forEach(function (a) {
    a.addEventListener('click', function () { try { localStorage.setItem('dss-lang', a.getAttribute('data-set-lang')); } catch (err) {} });
  });


  // 페이지 안 목차(탭): 누른 탭의 섹션 하나만 보여 줌 (2026-11-30, 회사소개). 주소 #해시로 바로 열기 가능.
  var tabs = document.querySelectorAll('.subnav a[href^="#"]');
  if (tabs.length) {
    var panels = Array.prototype.map.call(tabs, function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    var subnav = document.querySelector('.subnav');
    document.documentElement.classList.add('subnav-tabs-on');
    panels.forEach(function (p) { if (p) p.setAttribute('data-tab-panel', ''); });
    var showTab = function (id, scroll) {
      var idx = 0;
      panels.forEach(function (p, i) { if (p && p.id === id) idx = i; });
      panels.forEach(function (p, i) { if (p) p.hidden = i !== idx; });
      tabs.forEach(function (a, i) { if (i === idx) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      if (scroll && subnav) {
        var top = subnav.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(subnav).top) || 0);
        if (window.scrollY > top) window.scrollTo({ top: top });
      }
    };
    tabs.forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var id = a.getAttribute('href').slice(1);
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        showTab(id, true);
      });
    });
    window.addEventListener('hashchange', function () { showTab(location.hash.slice(1), true); });
    showTab(location.hash.slice(1), false);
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

  // 온라인 문의 양식: FormSubmit(ajax)로 보내고 결과를 양식 아래에 표시. 스크립트가 없으면 일반 POST 로 전송됨.
  document.querySelectorAll('form[data-inquiry]').forEach(function (form) {
    var status = form.querySelector('.form-status');
    var btn = form.querySelector('button[type="submit"]');
    var show = function (msg, kind) { status.hidden = false; status.textContent = msg; status.className = 'form-status is-' + kind; };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.querySelector('.hp').value) return; // 스팸 봇
      if (!form.reportValidity()) return;
      var data = {};
      new FormData(form).forEach(function (v, k) { if (k !== '_honey') data[k] = v; });
      if (data['문의유형']) data._subject = '[DSS 홈페이지] 온라인 문의 - ' + data['문의유형'];
      btn.disabled = true; show(form.dataset.msgSending, 'sending');
      fetch(form.dataset.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return r.ok && String(j.success) !== 'false'; }); })
        .then(function (ok) { if (ok) { form.reset(); show(form.dataset.msgOk, 'ok'); } else { show(form.dataset.msgFail, 'fail'); } })
        .catch(function () { show(form.dataset.msgFail, 'fail'); })
        .then(function () { btn.disabled = false; });
    });
  });
// 회사연혁: 스크롤하면 선이 자라고 항목이 차례로 나타남 (IntersectionObserver 없으면 그대로 보임)
  document.querySelectorAll('[data-reveal]').forEach(function (list) {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    list.classList.add('reveal-ready');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-in');
        if (en.target === list) list.classList.add('is-in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    io.observe(list);
    Array.prototype.forEach.call(list.children, function (li, i) { li.style.transitionDelay = (Math.min(i, 3) * 0.06) + 's'; io.observe(li); });
  });

  // 홈 풀페이지 (2026-12-09): [data-fullpage] 의 .fp-sec 화면들 + 마지막 푸터를 휠 한 번·스와이프 한 번·키 한 번에 한 칸씩 이동.
  // 내용이 화면에 다 들어가지 않으면(낮은 가로 화면 등) html.fp-on 을 빼서 보통 스크롤로 둠. 화면이 열릴 때 data-fp-seq 요소가 차례로 나타남.
  var fpRoot = document.querySelector('[data-fullpage]');
  if (fpRoot) (function () {
    var html = document.documentElement;
    var secs = Array.prototype.slice.call(fpRoot.querySelectorAll('.fp-sec'));
    var footerEl = document.querySelector('.site-footer');
    var headerEl = document.querySelector('.site-header');
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stops = secs.length + (footerEl ? 1 : 0);
    var cur = 0, busy = false, lastWheel = 0, wheelUsed = false;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };

    // 차례로 나타날 요소와 순서별 지연
    secs.forEach(function (sec) {
      var sel = sec.getAttribute('data-fp-seq');
      if (!sel) return;
      Array.prototype.forEach.call(sec.querySelectorAll(sel), function (el, i) {
        el.classList.add('fp-item');
        el.style.setProperty('--fp-delay', (0.15 + i * 0.13).toFixed(2) + 's');
      });
    });
    if (!reduce) html.classList.add('fp-anim');

    // 오른쪽 화면 번호(01·02) + 왼쪽 아래 01 / 02
    var nav = document.createElement('nav');
    nav.className = 'fp-nav';
    nav.setAttribute('aria-label', 'Sections');
    var navBtns = secs.map(function (sec, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = pad(i + 1);
      b.setAttribute('aria-label', pad(i + 1) + ' ' + (sec.getAttribute('data-fp-label') || ''));
      b.addEventListener('click', function () { go(i); });
      nav.appendChild(b);
      return b;
    });
    var count = document.createElement('div');
    count.className = 'fp-count'; count.setAttribute('aria-hidden', 'true');
    document.body.appendChild(nav); document.body.appendChild(count);

    var enabled = function () { return html.classList.contains('fp-on'); };
    var blocked = function () { return !enabled() || document.body.classList.contains('nav-open') || !!document.querySelector('dialog[open]'); };
    // i번째 칸의 스크롤 위치: 화면은 머리글 바로 아래에 맞춤, 마지막 칸(푸터)은 페이지 맨 아래
    var topOf = function (i) {
      if (i >= secs.length) return Math.max(0, html.scrollHeight - window.innerHeight);
      return Math.max(0, Math.round(secs[i].getBoundingClientRect().top + window.scrollY - (headerEl ? headerEl.offsetHeight : 0)));
    };
    var playVideo = function (v, on) {
      if (!v) return;
      if (on && !reduce) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
    };
    var setActive = function (i) {
      cur = i;
      var a = Math.min(i, secs.length - 1);
      secs.forEach(function (s, k) {
        var on = !enabled() || k === a; // 보통 스크롤일 때는 모두 보이게
        s.classList.toggle('is-active', on);
        playVideo(s.querySelector('video'), on);
      });
      navBtns.forEach(function (b, k) { if (k === a) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      count.innerHTML = '<b>' + pad(a + 1) + '</b> / ' + pad(secs.length);
      var atFooter = i >= secs.length;
      nav.classList.toggle('is-off', atFooter); count.classList.toggle('is-off', atFooter);
    };
    var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
    var animTo = function (y, done) {
      var start = window.scrollY, dist = y - start, t0 = null, dur = 900;
      if (reduce || Math.abs(dist) < 2) { window.scrollTo(0, y); done(); return; }
      var frame = function (ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur);
        window.scrollTo(0, Math.round(start + dist * ease(p)));
        if (p < 1) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    };
    var go = function (i) {
      i = Math.max(0, Math.min(stops - 1, i));
      if (busy || (i === cur && Math.abs(window.scrollY - topOf(i)) < 2)) return;
      busy = true;
      setActive(i);
      animTo(topOf(i), function () { setTimeout(function () { busy = false; }, 120); });
    };

    // 휠: 한 번의 휠 동작(이벤트 사이 0.2초 이내로 이어지는 묶음, 트랙패드 관성 포함)마다 한 칸
    window.addEventListener('wheel', function (e) {
      if (blocked() || e.ctrlKey) return;
      e.preventDefault();
      var now = Date.now(), gap = now - lastWheel;
      lastWheel = now;
      if (gap > 200) wheelUsed = false;
      if (wheelUsed || busy || Math.abs(e.deltaY) < 2) return;
      wheelUsed = true;
      go(cur + (e.deltaY > 0 ? 1 : -1));
    }, { passive: false });

    // 터치: 40px 넘게 밀면 한 칸
    var touchY = null;
    window.addEventListener('touchstart', function (e) { touchY = !blocked() && e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
    window.addEventListener('touchmove', function (e) { if (touchY !== null && e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener('touchend', function (e) {
      if (touchY === null) return;
      var dy = touchY - e.changedTouches[0].clientY;
      touchY = null;
      if (Math.abs(dy) > 40) go(cur + (dy > 0 ? 1 : -1));
    });

    // 키보드: ↓ PageDown Space / ↑ PageUp Shift+Space / Home End
    document.addEventListener('keydown', function (e) {
      if (blocked() || e.altKey || e.ctrlKey || e.metaKey) return;
      var tg = e.target, k = e.key, d = 0;
      if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
      if (k === ' ' && tg && /^(A|BUTTON)$/.test(tg.tagName)) return;
      if (k === 'Home') d = -stops; else if (k === 'End') d = stops;
      else if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) d = 1;
      else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) d = -1;
      if (!d) return;
      e.preventDefault();
      go(cur + d);
    });

    // 화면 안 링크(#products 등) → 그 화면으로
    Array.prototype.forEach.call(fpRoot.querySelectorAll('a[href^="#"]'), function (a) {
      var idx = secs.findIndex(function (s) { return '#' + s.id === a.getAttribute('href'); });
      if (idx < 0) return;
      a.addEventListener('click', function (e) { if (!enabled()) return; e.preventDefault(); go(idx); });
    });

    // 스크롤바·Tab 이동 등으로 위치가 바뀐 뒤에는 가장 가까운 칸으로 표시만 갱신
    var nearest = function () {
      var y = window.scrollY, best = 0, bd = Infinity;
      for (var i = 0; i < stops; i++) { var dd = Math.abs(topOf(i) - y); if (dd < bd) { bd = dd; best = i; } }
      return best;
    };
    var idle;
    window.addEventListener('scroll', function () {
      if (busy) return;
      clearTimeout(idle);
      idle = setTimeout(function () { var n = nearest(); if (n !== cur || !enabled()) setActive(n); }, 150);
    }, { passive: true });

    // 내용이 화면 안에 다 들어가는지 확인 → 들어가면 풀페이지, 아니면 보통 스크롤
    var fits = function () {
      return secs.every(function (s) {
        var r = s.getBoundingClientRect();
        var body = s.querySelector('.fp-body');
        if (body && body.lastElementChild && body.lastElementChild.offsetTop + body.lastElementChild.offsetHeight > body.clientHeight + 1) return false;
        var tx = s.querySelector('.fp-hero-text'), cue = s.querySelector('.scroll-cue');
        if (tx) {
          var t = tx.getBoundingClientRect();
          var limit = cue ? cue.offsetTop + r.top : r.bottom; // offsetTop: 나타나기 이동(transform)과 무관한 위치
          if (t.top < r.top - 1 || t.bottom > limit - 4) return false;
        }
        return true;
      });
    };
    var layout = function () {
      html.classList.add('fp-on');
      if (!fits()) html.classList.remove('fp-on');
      if (enabled() && !busy) window.scrollTo(0, topOf(cur));
      setActive(cur);
    };
    var rt;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(layout, 150); });
    if (reduce) secs.forEach(function (s) { var v = s.querySelector('video'); if (v) { v.removeAttribute('autoplay'); v.pause(); } });
    html.classList.add('fp-on');
    var startIdx = secs.findIndex(function (s) { return location.hash === '#' + s.id; });
    cur = startIdx > 0 ? startIdx : nearest();
    layout();
    window.addEventListener('load', function () { layout(); });
  })();

  // 이미지 크게 보기 (dialog). 배경을 눌러도 닫힘
  document.querySelectorAll('[data-dialog]').forEach(function (btn) {
    var dlg = document.getElementById(btn.getAttribute('data-dialog'));
    if (!dlg || typeof dlg.showModal !== 'function') { btn.hidden = true; return; }
    btn.addEventListener('click', function () { dlg.showModal(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  });
})();
