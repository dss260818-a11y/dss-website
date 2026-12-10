// 문구 편집 도구 — 로그인한 사람에게만 내려간다 (functions/_middleware.js 가 붙인다).
// 손님은 이 파일을 받지도 않는다.
//
// 바깥 라이브러리를 쓰지 않는다. 이 저장소의 다른 코드와 같은 규칙이다.
(function () {
  'use strict';

  var BRAND = '#1487CC';
  var me = null;
  var editing = false;

  // ---------- 작은 도구들 ----------

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // 항상 textContent — 남의 글을 태그로 심지 않는다
    return n;
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok || !d.ok) throw new Error(d.error || '실패했습니다.');
        return d;
      });
    });
  }

  function style() {
    var css =
      '.dss-bar{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#1a1a1a;color:#fff;' +
      'font:14px/1.5 system-ui,-apple-system,"Malgun Gothic",sans-serif;display:flex;gap:10px;' +
      'align-items:center;padding:9px 14px;box-shadow:0 -1px 6px rgba(0,0,0,.25)}' +
      '.dss-bar .sp{flex:1}' +
      '.dss-bar button{font:inherit;border:0;border-radius:6px;padding:6px 13px;cursor:pointer;' +
      'background:#3a3a3a;color:#fff}' +
      '.dss-bar button.on{background:' + BRAND + '}' +
      '.dss-bar .who{opacity:.75}' +
      'body.dss-editing [data-t]{outline:1px dashed rgba(20,135,204,.75);outline-offset:2px;cursor:pointer}' +
      'body.dss-editing [data-t]:hover{outline-style:solid;background:rgba(20,135,204,.1)}' +
      'body.dss-editing{padding-bottom:52px}' +
      '.dss-back{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:grid;' +
      'place-items:center;padding:20px}' +
      '.dss-box{background:#fff;color:#1a1a1a;border-radius:12px;padding:22px;width:min(680px,100%);' +
      'max-height:86vh;overflow:auto;font:15px/1.6 system-ui,-apple-system,"Malgun Gothic",sans-serif}' +
      '.dss-lang{margin-top:12px}' +
      '.dss-lang b{display:block;font-size:13px;font-weight:600;color:#555;margin-bottom:4px}' +
      '.dss-lang b i{font-style:normal;font-weight:400;color:#aaa;margin-left:6px}' +
      '.dss-lang textarea{min-height:58px}' +
      '.dss-lang.src textarea{min-height:88px;border-color:' + BRAND + ';border-width:2px}' +
      '.dss-wait{color:#888;font-size:14px;padding:14px 0}' +
      '.dss-box h2{margin:0 0 4px;font-size:16px}' +
      '.dss-box .key{font:12px/1.4 ui-monospace,monospace;color:#888;margin:0 0 14px;word-break:break-all}' +
      '.dss-box textarea{width:100%;min-height:110px;font:inherit;padding:10px;border:1px solid #ccc;' +
      'border-radius:7px;resize:vertical;box-sizing:border-box}' +
      '.dss-box .row{display:flex;gap:8px;margin-top:14px;align-items:center}' +
      '.dss-box button{font:inherit;border:0;border-radius:7px;padding:9px 16px;cursor:pointer;background:#eee}' +
      '.dss-box button.go{background:' + BRAND + ';color:#fff}' +
      '.dss-box .err{color:#c00;font-size:13px;margin-top:10px;min-height:1.4em}' +
      '.dss-list{max-height:52vh;overflow:auto;margin:10px 0 0}' +
      '.dss-list div{display:flex;gap:8px;align-items:center;padding:9px 0;border-top:1px solid #eee}' +
      '.dss-list .nm{flex:1}' +
      '.dss-list .rl{font-size:12px;color:#fff;background:#999;border-radius:4px;padding:2px 7px}' +
      '.dss-list .rl.admin{background:' + BRAND + '}' +
      '.dss-list .rl.pending{background:#e08c00}' +
      '.f-admin{margin-left:10px;opacity:.6}';
    document.head.appendChild(el('style', null, css));
  }

  // 꼬리말 맨 아랫줄의 〈관리자〉 입구. 평소에는 미들웨어가 넣어 주지만,
  // 쿠키는 남았는데 로그인이 풀린 때(다른 기기에서 로그인했거나 하루가 지났다)에는
  // 미들웨어가 '로그인한 사람'으로 보고 빼버린다 — 그 자리를 여기서 메운다.
  function adminLink() {
    var bottom = document.querySelector('.f-bottom');
    if (!bottom || bottom.querySelector('.f-admin')) return;
    var span = el('span', 'f-admin');
    var a = el('a', null, '관리자');
    a.href = '/api/auth/kakao/login?next=' + encodeURIComponent(location.pathname + location.search);
    a.rel = 'nofollow';
    span.appendChild(a);
    bottom.appendChild(span);
  }

  // ---------- 아래 띠 ----------

  function bar() {
    var b = el('div', 'dss-bar');
    b.appendChild(el('span', 'who', me.nickname + '님'));

    var toggle = el('button', null, '문구 수정');
    toggle.onclick = function () {
      editing = !editing;
      document.body.classList.toggle('dss-editing', editing);
      toggle.className = editing ? 'on' : '';
      toggle.textContent = editing ? '수정 끝내기' : '문구 수정';
    };
    b.appendChild(toggle);

    if (me.isAdmin) {
      var mg = el('button', null, '사람 관리');
      mg.onclick = people;
      b.appendChild(mg);
    }

    b.appendChild(el('span', 'sp'));

    var out = el('button', null, '로그아웃');
    out.onclick = function () {
      post('/api/auth/logout', {}).then(function () {
        location.reload();
      });
    };
    b.appendChild(out);

    document.body.appendChild(b);

    // 편집 모드일 때만 문구 클릭을 받는다. 한 곳에서 받아 두면
    // 문구가 1200개여도 이벤트는 하나다.
    document.addEventListener(
      'click',
      function (e) {
        if (!editing) return;
        var t = e.target.closest('[data-t]');
        if (!t || t.closest('.dss-bar, .dss-back')) return;
        e.preventDefault();
        e.stopPropagation();
        editor(t);
      },
      true
    );
  }

  // ---------- 바탕 창 ----------

  function modal(title) {
    var back = el('div', 'dss-back');
    var box = el('div', 'dss-box');
    box.appendChild(el('h2', null, title));
    back.appendChild(box);
    back.onclick = function (e) {
      if (e.target === back) back.remove();
    };
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') {
        back.remove();
        document.removeEventListener('keydown', esc);
      }
    });
    document.body.appendChild(back);
    return { back: back, box: box };
  }

  // ---------- 문구 고치기 ----------

  var LANGNAME = { ko: '한국어', ja: '日本語', zh: '中文', en: 'English' };

  var tidy = function (s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  };

  function editor(node) {
    var key = node.getAttribute('data-t');
    var part = key.split(':');
    var myLang = part[0];
    var m = modal('문구 고치기');

    m.box.appendChild(
      el('p', 'key', part[1] === '_' ? '머리말·꼬리말 — 24쪽이 함께 바뀝니다' : '이 쪽에서만 바뀝니다')
    );

    var area = el('div');
    var wait = el('p', 'dss-wait', '네 언어를 불러오는 중…');
    area.appendChild(wait);
    m.box.appendChild(area);

    var err = el('p', 'err');
    var rows = {}; // lang → { key, original, current, ta }

    // 네 언어를 한꺼번에 받아 온다. 짝은 build.mjs 가 구워 둔 textmap.json 이 알고 있다.
    fetch('/api/text?key=' + encodeURIComponent(key), { credentials: 'same-origin' })
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (!d.ok) throw new Error(d.error || '불러오지 못했습니다.');
        build(d);
      })
      .catch(function (e) {
        wait.textContent = '';
        err.textContent = e.message || '불러오지 못했습니다.';
      });

    function build(d) {
      area.textContent = '';

      // 지금 보고 있는 언어를 맨 위에 둔다.
      var items = d.items.slice().sort(function (a, b) {
        return (a.lang === myLang ? -1 : 0) - (b.lang === myLang ? -1 : 0);
      });

      items.forEach(function (it) {
        var box = el('div', 'dss-lang' + (it.lang === myLang ? ' src' : ''));
        var cap = el('b', null, LANGNAME[it.lang] || it.lang);
        if (it.current != null) cap.appendChild(el('i', null, '고쳐진 상태'));
        box.appendChild(cap);

        var ta = el('textarea');
        ta.value = it.current != null ? it.current : it.original || '';
        box.appendChild(ta);
        area.appendChild(box);

        rows[it.lang] = { key: it.key, original: it.original, current: it.current, ta: ta };
      });

      if (!d.paired) {
        err.textContent = '이 자리는 언어끼리 짝이 맞지 않아 이 언어판만 고칠 수 있습니다.';
      }

      m.box.appendChild(buttons(d.paired));
      m.box.appendChild(err);
      rows[myLang].ta.focus();
    }

    function buttons(paired) {
      var row = el('div', 'row');

      var tr = el('button', null, '나머지 언어로 번역');
      tr.onclick = function () {
        err.textContent = '';
        var targets = Object.keys(rows).filter(function (l) {
          return l !== myLang;
        });
        if (!targets.length) return;
        tr.disabled = true;
        tr.textContent = '옮기는 중…';
        post('/api/translate', { text: rows[myLang].ta.value, from: myLang, to: targets })
          .then(function (d) {
            for (var l in d.translations) if (rows[l]) rows[l].ta.value = d.translations[l];
            if (d.failed && d.failed.length) {
              err.textContent =
                d.failed
                  .map(function (l) {
                    return LANGNAME[l] || l;
                  })
                  .join('·') + '은(는) 옮기지 못했습니다. 직접 적어 주세요.';
            }
          })
          .catch(function (e) {
            err.textContent = e.message;
          })
          .then(function () {
            tr.disabled = false;
            tr.textContent = '나머지 언어로 번역';
          });
      };
      if (paired) row.appendChild(tr);

      var save = el('button', 'go', '저장');
      save.onclick = function () {
        err.textContent = '';
        var items = [];
        for (var l in rows) {
          var r = rows[l];
          var v = tidy(r.ta.value);
          if (!v) {
            err.textContent = (LANGNAME[l] || l) + ' 칸이 비어 있습니다.';
            return;
          }
          if (v === tidy(r.original)) {
            // 원문과 같아졌다 → 저장된 수정본이 있으면 지운다(되돌리기와 같은 뜻).
            if (r.current != null) items.push({ key: r.key, value: null });
          } else if (v !== tidy(r.current)) {
            items.push({ key: r.key, value: v });
          }
        }
        if (!items.length) {
          m.back.remove();
          return;
        }
        save.disabled = true;
        post('/api/text', { items: items })
          .then(function () {
            // 되돌린 자리가 있으면 원문이 무엇이었는지 화면이 모른다 — 다시 받아 온다.
            if (
              items.some(function (i) {
                return i.value == null;
              })
            ) {
              location.reload();
              return;
            }
            var mine = tidy(rows[myLang].ta.value);
            var all = document.querySelectorAll('[data-t="' + key.replace(/"/g, '\\"') + '"]');
            for (var i = 0; i < all.length; i++) all[i].textContent = mine;
            m.back.remove();
          })
          .catch(function (e) {
            err.textContent = e.message;
            save.disabled = false;
          });
      };
      row.appendChild(save);

      var cancel = el('button', null, '취소');
      cancel.onclick = function () {
        m.back.remove();
      };
      row.appendChild(cancel);

      row.appendChild(el('span', 'sp'));

      var back = el('button', null, '전부 원문으로');
      back.onclick = function () {
        err.textContent = '';
        back.disabled = true;
        var items = [];
        for (var l in rows) if (rows[l].current != null) items.push({ key: rows[l].key, value: null });
        if (!items.length) {
          m.back.remove();
          return;
        }
        post('/api/text', { items: items })
          .then(function () {
            location.reload();
          })
          .catch(function (e) {
            err.textContent = e.message;
            back.disabled = false;
          });
      };
      row.appendChild(back);

      return row;
    }
  }

  // ---------- 사람 관리 ----------

  var LABEL = { admin: '관리자', editor: '편집자', pending: '대기' };

  function people() {
    var m = modal('사람 관리');
    var list = el('div', 'dss-list');
    var err = el('p', 'err');
    m.box.appendChild(list);
    m.box.appendChild(err);

    function draw() {
      fetch('/api/admin/users', { credentials: 'same-origin' })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          list.textContent = '';
          d.users.forEach(function (u) {
            var row = el('div');
            row.appendChild(el('span', 'nm', u.nickname));
            row.appendChild(el('span', 'rl ' + u.role, LABEL[u.role] || u.role));

            if (u.kakaoId === d.me.kakaoId) {
              row.appendChild(el('span', 'rl', '나'));
            } else {
              var acts = [];
              if (u.role === 'pending') acts.push(['approve', '승인']);
              if (u.role === 'editor') acts.push(['promote', '관리자로']);
              if (u.role === 'admin') acts.push(['demote', '편집자로']);
              acts.push(['remove', u.role === 'pending' ? '거부' : '내보내기']);

              acts.forEach(function (a) {
                var b = el('button', null, a[1]);
                b.onclick = function () {
                  err.textContent = '';
                  b.disabled = true;
                  post('/api/admin/users', { action: a[0], kakaoId: u.kakaoId })
                    .then(draw)
                    .catch(function (e) {
                      err.textContent = e.message;
                      b.disabled = false;
                    });
                };
                row.appendChild(b);
              });
            }
            list.appendChild(row);
          });
          if (!d.users.length) list.appendChild(el('p', null, '아직 아무도 없습니다.'));
        })
        .catch(function () {
          err.textContent = '목록을 불러오지 못했습니다.';
        });
    }
    draw();
  }

  // ---------- 시작 ----------

  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(function (r) {
      return r.json();
    })
    .then(function (d) {
      me = d.user;
      if (!me) {
        // 쿠키는 남았는데 로그인이 풀렸다. 들어갈 길을 되돌려 놓는다.
        style();
        adminLink();
        return;
      }
      style();
      if (me.canEdit || me.isAdmin) {
        bar();
      } else {
        // 승인 대기 중. 왜 아무것도 못 하는지 알려 준다.
        var b = el('div', 'dss-bar');
        b.appendChild(el('span', 'who', me.nickname + '님 — 관리자 승인을 기다리는 중입니다'));
        b.appendChild(el('span', 'sp'));
        var out = el('button', null, '로그아웃');
        out.onclick = function () {
          post('/api/auth/logout', {}).then(function () {
            location.reload();
          });
        };
        b.appendChild(out);
        document.body.appendChild(b);
      }
    })
    .catch(function () {});
})();
