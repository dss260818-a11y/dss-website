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
      '.dss-box{background:#fff;color:#1a1a1a;border-radius:12px;padding:22px;width:min(560px,100%);' +
      'font:15px/1.6 system-ui,-apple-system,"Malgun Gothic",sans-serif}' +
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

  function editor(node) {
    var key = node.getAttribute('data-t');
    var part = key.split(':');
    var m = modal('문구 고치기');

    // 어디까지 바뀌는지 미리 알려 준다. 전화번호를 한국어판에서만 고치고
    // 영·중·일판에 옛 번호가 남는 사고가 가장 흔하다.
    var note = el('p', 'key');
    note.appendChild(
      document.createTextNode(
        (part[1] === '_' ? '머리말·꼬리말 — 24쪽이 함께 바뀝니다' : '이 쪽에서만 바뀝니다') +
          ' · ' + (LANGNAME[part[0]] || part[0]) + '판만 (다른 언어는 각각 고쳐야 합니다)'
      )
    );
    note.appendChild(el('br'));
    note.appendChild(document.createTextNode(key));
    m.box.appendChild(note);

    var ta = el('textarea');
    ta.value = node.textContent;
    m.box.appendChild(ta);

    var err = el('p', 'err');
    var row = el('div', 'row');

    var save = el('button', 'go', '저장');
    save.onclick = function () {
      err.textContent = '';
      save.disabled = true;
      post('/api/text', { key: key, value: ta.value })
        .then(function (d) {
          // 같은 번호가 이 쪽에 여러 번 나올 수 있다 (꼬리말이 특히 그렇다).
          var all = document.querySelectorAll('[data-t="' + key.replace(/"/g, '\\"') + '"]');
          for (var i = 0; i < all.length; i++) all[i].textContent = d.value;
          m.back.remove();
        })
        .catch(function (e) {
          err.textContent = e.message;
          save.disabled = false;
        });
    };

    var back = el('button', null, '원문으로 되돌리기');
    back.onclick = function () {
      err.textContent = '';
      back.disabled = true;
      post('/api/text', { key: key, value: null })
        .then(function () {
          location.reload(); // 원문이 무엇이었는지는 화면이 모른다. 다시 받아 온다
        })
        .catch(function (e) {
          err.textContent = e.message;
          back.disabled = false;
        });
    };

    var cancel = el('button', null, '취소');
    cancel.onclick = function () {
      m.back.remove();
    };

    row.appendChild(save);
    row.appendChild(cancel);
    row.appendChild(el('span', 'sp'));
    row.appendChild(back);
    m.box.appendChild(row);
    m.box.appendChild(err);
    ta.focus();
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
      if (!me) return; // 쿠키는 남았는데 로그인이 풀린 경우 — 조용히 아무것도 하지 않는다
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
