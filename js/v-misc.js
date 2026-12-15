(function () {
  'use strict';
  var h = App.h;

  // ---------- Casio ----------
  var SIMAPP = { 'casio-quadratic': 'eq', 'casio-system2': 'eq', 'casio-table': 'table', 'casio-vector': 'vec', 'casio-stats-1var': 'stats' };
  App.route('/casio', function (p, q) {
    var u = App.state.user; var model = (u && u.calculatorModel) || 'fx580vnx';
    return App.get('/api/casio').then(function (r) {
      var root = h('div', { class: 'reading' }); root.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Máy tính Casio')));
      root.appendChild(h('div', { class: 'alert warn' }, h('b', null, 'Lưu ý quan trọng: '), r.disclaimer, ' Các bước dưới đây mô tả theo TÊN chế độ/menu (đối chiếu tài liệu giới thiệu của Casio), không đưa chuỗi phím chưa kiểm chứng. Nếu màn hình máy khác, hãy theo máy và sách hướng dẫn kèm theo.'));
      var sel = h('select', { 'aria-label': 'Chọn máy' }, r.models.map(function (m) { return h('option', { value: m.code, selected: m.code === model || null }, m.name); }));
      var filter = h('input', { type: 'text', placeholder: 'Lọc theo tên dạng bài…', 'aria-label': 'Lọc hướng dẫn' });
      root.appendChild(h('div', { class: 'grid g2' }, sel, filter));
      var list = h('div', { class: 'col stag', style: { marginTop: '12px' } }); root.appendChild(list);
      function draw() {
        App.clear(list); var m = sel.value; var f = filter.value.toLowerCase();
        r.guides.filter(function (g) { return g.models[m] && (!f || g.title.toLowerCase().indexOf(f) >= 0 || g.applicable.toLowerCase().indexOf(f) >= 0); }).forEach(function (g) {
          var d = h('details', { class: 'card', open: q.code === g.code || null, id: g.code, style: { padding: '4px 16px' } },
            h('summary', { style: { fontWeight: 700, flexWrap: 'wrap' } }, g.title, ' ', App.casioStatusTag ? App.casioStatusTag(g, m) : h('span', { class: 'tag warn' }, 'chưa thử trên máy thật')),
            h('div', { class: 'col', style: { marginTop: '8px' } },
              h('div', null, h('b', null, 'Dùng khi: '), App.mdInline(g.applicable)), h('div', null, h('b', null, 'Cần nhập: '), App.mdInline(g.input)),
              App.casioPathChips ? App.casioPathChips(g.code, m) : null, h('div', null, h('b', null, 'Các bước (' + r.models.filter(function (x) { return x.code === m; })[0].name + '):'), h('ol', null, g.models[m].map(function (s) { return h('li', null, App.mdInline(s)); }))),
              h('div', null, h('b', null, 'Ý nghĩa kết quả: '), App.mdInline(g.meaning)), h('div', null, h('b', null, 'Dùng kết quả để: '), App.mdInline(g.use)),
              h('div', null, h('b', null, 'Không nên dùng khi: '), App.mdInline(g.notWhen)), h('div', null, h('b', null, 'Cách giải bằng Toán thuần túy: '), App.mdInline(g.pureMath)),
              h('div', { class: 'alert warn small' }, h('b', null, 'Gần đúng/chính xác: '), App.mdInline(g.approx)),
              h('div', { class: 'small muted' }, 'Nguồn đối chiếu: ', h('a', { href: g.sources[m], target: '_blank', rel: 'noopener noreferrer' }, g.sources[m])),
              h('a', { class: 'btn sm pri', href: '#/casio-sim?model=' + m + '&app=' + (SIMAPP[g.code] || 'calc') }, App.icon('play'), 'Thử trong mô phỏng'),
              App.state.user ? h('button', { class: 'btn sm', onclick: function () { var t = h('textarea', { placeholder: 'Bạn thấy sai ở đâu?', 'aria-label': 'Mô tả lỗi hướng dẫn Casio' }); App.modal('Báo sai hướng dẫn Casio', t, [{ label: 'Hủy' }, { label: 'Gửi', cls: 'pri', onclick: function (c) { App.post('/api/reports', { kind: 'casio', message: g.code + ' (' + m + '): ' + t.value }).then(function () { App.toast('Đã gửi', 'ok'); c(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]); } }, App.icon('alert'), 'Báo sai') : null));
          list.appendChild(d);
        });
        if (!list.firstChild) list.appendChild(h('p', { class: 'muted' }, 'Không có hướng dẫn phù hợp.'));
      }
      sel.addEventListener('change', function () { draw(); if (App.state.user) App.api('PATCH', '/api/me', { calculatorModel: sel.value }).then(function (x) { App.state.user = x.user; }).catch(function () {}); });
      filter.addEventListener('input', draw); draw(); return root;
    });
  });

  // ---------- Thống kê ----------
  function barRow(label, acc, extra) { return h('div', { style: { marginBottom: '8px' } }, h('div', { class: 'row sp small' }, h('span', null, label), h('span', null, App.pct(acc) + (extra ? ' · ' + extra : ''))), h('div', { class: 'bar ' + (acc < 0.5 ? 'bad' : acc < 0.7 ? 'warn' : '') }, h('i', { style: { width: Math.round(acc * 100) + '%' } }))); }
  App.route('/stats', function () {
    return App.get('/api/dashboard').then(function (d) {
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Thống kê học tập')));
      root.appendChild(h('div', { class: 'kpis stag' },
        [['Bài đã làm', d.attempts], ['Điểm trung bình (/10)', d.avgScore10 === null ? '–' : String(d.avgScore10).replace('.', ',')], ['Câu đã luyện', d.questionsPracticed], ['Phút làm bài', d.minutes], ['Bài học đã mở', d.lessonsStarted + '/' + d.lessonsTotal]].map(function (x) { return h('div', { class: 'card kpi' }, h('div', { class: 'l' }, x[0]), h('div', { class: 'stat' }, x[1])); })));
      root.appendChild(h('p', { class: 'small muted' }, d.note));
      var g = h('div', { class: 'grid g2', style: { marginTop: '14px' } });
      var c1 = h('div', { class: 'card' }, h('h3', null, 'Độ chính xác theo bài')); if (!d.lessonPerf.length) c1.appendChild(App.empty('chart', 'Chưa có dữ liệu', 'Hãy luyện tập hoặc làm một đề!')); d.lessonPerf.forEach(function (x) { c1.appendChild(barRow(x.name, x.accuracy, x.attempts + ' câu')); });
      var c2 = h('div', { class: 'card' }, h('h3', null, 'Dạng bài hay sai nhất')); if (!d.byType.length) c2.appendChild(h('p', { class: 'muted' }, 'Chưa có dữ liệu.')); d.byType.forEach(function (x) { c2.appendChild(barRow(x.problemType || '(không rõ)', x.accuracy, x.attempts + ' câu')); });
      g.appendChild(c1); g.appendChild(c2); root.appendChild(g);
      var c3 = h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', null, 'Lịch sử điểm'));
      if (d.history.length) {
        var chart = h('div', { class: 'minibars', role: 'img', 'aria-label': 'Biểu đồ cột điểm các bài gần đây' });
        d.history.slice().reverse().forEach(function (x) { chart.appendChild(h('a', { href: '#/result/' + x.id, title: x.name + ': ' + x.score10, 'aria-label': x.name + ': ' + x.score10 + ' điểm' }, h('span', null, String(x.score10).replace('.', ',')), h('i', { style: { height: Math.max(4, x.score10 * 9) + '%' } }))); });
        c3.appendChild(chart);
      } else c3.appendChild(h('p', { class: 'muted' }, 'Chưa có bài nào được nộp.'));
      root.appendChild(c3);
      root.appendChild(h('div', { class: 'row', style: { marginTop: '14px' } }, h('a', { class: 'btn pri', href: '#/plan' }, 'Xem lộ trình cá nhân'), d.weakest.length ? h('a', { class: 'btn', href: '#/exams/new' }, 'Tạo đề từ điểm yếu') : null));
      return root;
    });
  }, { auth: true });

  // ---------- Lộ trình ----------
  App.route('/plan', function () {
    return App.get('/api/plan').then(function (r) {
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Lộ trình cá nhân')));
      root.appendChild(h('p', { class: 'muted' }, 'Gợi ý 7 ngày dựa trên độ chính xác theo bài và quan hệ tiên quyết — chỉ là gợi ý theo quy tắc, không phải đánh giá năng lực.'));
      var box = h('div'); root.appendChild(box);
      function draw(plan) {
        App.clear(box); if (!plan) { box.appendChild(h('p', { class: 'muted' }, 'Bạn chưa có lộ trình.')); return; }
        if (plan.empty) box.appendChild(h('div', { class: 'alert' }, 'Chưa đủ dữ liệu điểm yếu; lộ trình gợi ý các bài chưa học.'));
        var g = h('div', { class: 'grid g3 stag' });
        plan.days.forEach(function (d) { var c = h('div', { class: 'card col' }, h('b', null, 'Ngày ' + d.day)); if (!d.tasks.length) c.appendChild(h('div', { class: 'muted small' }, 'Nghỉ / tự do')); d.tasks.forEach(function (t) { c.appendChild(h('div', { class: 'small' }, h('span', { class: 'tag ' + (t.kind === 'review' ? 'warn' : 'acc') }, ({ review: 'Ôn nền', practice: 'Luyện', learn: 'Học mới', 'review-daily': 'Ôn nhanh' })[t.kind]), ' ', t.lesson ? h('a', { href: (t.kind === 'practice' ? '#/practice/' : '#/lesson/') + t.lesson }, t.name) : t.name, h('div', { class: 'muted' }, t.why))); }); g.appendChild(c); });
        box.appendChild(g); box.appendChild(h('p', { class: 'small muted' }, 'Tạo lúc ' + App.dt(plan.generatedAt) + ' · Cơ sở: ' + plan.basis));
      }
      draw(r.plan);
      var b = h('button', { class: 'btn pri', style: { marginTop: '12px' }, onclick: function () { App.btnBusy(b, function () { return App.post('/api/plan'); }).then(draw).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Tạo / cập nhật lộ trình');
      root.appendChild(b); return root;
    });
  }, { auth: true });

  // ---------- Xác thực ----------
  function authForm(title, fields, submitLabel, onSubmit, footer, sub) {
    if (window.LucianUI && LucianUI.authForm) return LucianUI.authForm(title, fields, submitLabel, onSubmit, footer, sub);
    var inputs = {}, errs = {};
    var form = h('form', { novalidate: true, 'aria-label': title });
    fields.forEach(function (f, i) {
      var id = 'af-' + f.name; var inp = h('input', { id: id, name: f.name, type: f.type, autocomplete: f.ac || 'off', required: true, 'aria-required': 'true', 'aria-describedby': id + '-e', autocapitalize: f.type === 'email' ? 'off' : null, autocorrect: f.type === 'email' ? 'off' : null, inputmode: f.type === 'email' ? 'email' : null, enterkeyhint: i === fields.length - 1 ? 'go' : 'next' });
      inputs[f.name] = inp; var e = h('div', { class: 'err', id: id + '-e', hidden: true });
      errs[f.name] = e;
      var ctl = inp;
      if (f.type === 'password') { var tg = h('button', { type: 'button', 'aria-label': 'Hiện mật khẩu', 'aria-pressed': 'false', onclick: function () { var show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; tg.setAttribute('aria-pressed', String(show)); tg.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'); App.clear(tg).appendChild(App.icon(show ? 'eyeoff' : 'eye')); } }, App.icon('eye')); ctl = h('div', { class: 'pw' }, inp, tg); }
      var fld = h('div', { class: 'fld' }, h('label', { for: id }, f.label), ctl, e); form.appendChild(fld);
      inp.addEventListener('input', function () { if (inp.getAttribute('aria-invalid') === 'true') check(f.name); });
      inp.addEventListener('blur', function () { if (inp.value) check(f.name); });
    });
    function check(name) {
      var inp = inputs[name], e = errs[name], v = inp.value.trim(), msg = '';
      if (!v) msg = 'Vui lòng nhập thông tin này.';
      else if (inp.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'Email chưa đúng định dạng.';
      else if (name === 'password' && /register|new-password/.test(inp.autocomplete) && (v.length < 8 || !/[A-Za-z]/.test(v) || !/\d/.test(v))) msg = 'Mật khẩu cần ít nhất 8 ký tự, gồm chữ và số.';
      inp.setAttribute('aria-invalid', msg ? 'true' : 'false'); e.hidden = !msg; App.clear(e); if (msg) { e.appendChild(App.icon('alert')); e.appendChild(document.createTextNode(msg)); }
      return !msg;
    }
    var err = h('div', { class: 'alert bad', role: 'alert', hidden: true }); form.appendChild(err);
    var btn = h('button', { class: 'btn pri lg block', type: 'submit' }, submitLabel); form.appendChild(btn);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); err.hidden = true; var ok = true, firstBad = null;
      Object.keys(inputs).forEach(function (k) { if (!check(k)) { ok = false; if (!firstBad) firstBad = inputs[k]; } });
      if (!ok) { firstBad.focus(); return; }
      var vals = {}; Object.keys(inputs).forEach(function (k) { vals[k] = inputs[k].value; });
      App.btnBusy(btn, function () { return onSubmit(vals); }).catch(function (er) { err.textContent = er.message; err.hidden = false; });
    });
    var idHead = h('div', { class: 'sc-student-id-head', 'aria-hidden': 'true' },
      h('span', null, 'Thẻ Học Sinh · Khối THPT'),
      h('span', null, 'TOÁN 10·11·12')
    );
    return h('div', { class: 'auth' }, h('div', { class: 'brand' }, h('a', { class: 'logo', href: '#/' }, h('b', { class: 'logo-avt' }, h('img', { src: 'avt.png?v=2', alt: '', width: 34, height: 34 })), h('span', { style: { display: 'inline' } }, 'MathTutor'))), h('h1', null, title), sub ? h('p', { class: 'sub' }, sub) : null,
      h('div', { class: 'card' }, idHead, form), footer ? h('div', { class: 'links small' }, footer) : null);
  }
  /** Đăng nhập/đăng ký xong chuyển về trang đang định truy cập (?next=) hoặc Trang chủ. */
  function afterLogin(q) {
    var nxt = q && q.next ? String(q.next) : '';
    var navReplace = App.replace || App.go;
    if (window.MTMobileShell && MTMobileShell.haptic) MTMobileShell.haptic('success');
    if (nxt && nxt.charAt(0) === '/' && !/^\/(login|register|forgot)/.test(nxt)) {
      navReplace('#' + nxt);
    } else if (location.hash === '#/' || location.hash === '') {
      App.render();
    } else {
      navReplace('#/');
    }
    window.scrollTo(0, 0);
  }
  function fbErr() { return window.MTAuth && MTAuth.error ? h('div', { class: 'alert bad', role: 'alert' }, MTAuth.error, ' ', h('button', { class: 'btn sm', type: 'button', onclick: function () { location.reload(); } }, 'Tải lại')) : null; }
  function googleBtn(q, tos) {
    var c = window.MTCloud && MTCloud.cfg && MTCloud.cfg();
    if (!c || c.enableGoogleLogin === false) return null;
    if (window.LucianUI && LucianUI.googleBtn) {
      return LucianUI.googleBtn(function () {
        if (tos && !tos.input.checked) { tos.show(true); return null; }
        return MTAuth.google().then(function () { tosAccepted(); afterLogin(q); }).catch(function (e) { App.toast(e.message, 'err'); throw e; });
      });
    }
    var b = h('button', { class: 'btn block', type: 'button', onclick: function () {
      if (tos && !tos.input.checked) { tos.show(true); return; }
      App.btnBusy(b, function () { return MTAuth.google(); }).then(function () { tosAccepted(); afterLogin(q); }).catch(function (e) { App.toast(e.message, 'err'); });
    } }, 'Tiếp tục với Google');
    return b;
  }
  /** Ô "Tôi chấp nhận Điều khoản dịch vụ" — bắt buộc tích mới đăng nhập/đăng ký được. */
  var TOS_V = 'v1';
  function tosAccepted() { try { localStorage.setItem('mt_tos', JSON.stringify({ v: TOS_V, at: Date.now() })); } catch (_) {} }
  function tosWasAccepted() { try { var x = JSON.parse(localStorage.getItem('mt_tos') || 'null'); return !!(x && x.v === TOS_V); } catch (_) { return false; } }
  function makeTos(prechecked) {
    var input = h('input', { type: 'checkbox', id: 'af-tos', 'aria-describedby': 'af-tos-e' });
    if (prechecked) input.checked = true;
    var err = h('div', { class: 'err', id: 'af-tos-e', hidden: true });
    var show = function (inline) { if (inline) { err.hidden = false; App.clear(err); err.appendChild(App.icon('alert')); err.appendChild(document.createTextNode('Bạn cần chấp nhận Điều khoản dịch vụ để tiếp tục.')); } input.setAttribute('aria-invalid', 'true'); input.focus(); };
    input.addEventListener('change', function () { if (input.checked) { err.hidden = true; input.removeAttribute('aria-invalid'); } });
    var row = h('div', { class: 'fld tos-row' }, h('label', { class: 'tos', for: 'af-tos' }, input, h('span', null, 'Tôi chấp nhận ', h('a', { href: '#/terms', target: '_blank', rel: 'noopener' }, 'Điều khoản dịch vụ'), '.')), err);
    return { row: row, input: input, show: show };
  }
  function authPage(title, fields, label, onSubmit, links, sub, q, withGoogle, needTos) {
    var box = h('div'); var e = fbErr(); if (e) box.appendChild(e);
    var tos = needTos ? makeTos(needTos === 'pre' && tosWasAccepted()) : null;
    var submit = tos ? function (v) { if (!tos.input.checked) { tos.show(false); return Promise.reject(new Error('Bạn cần chấp nhận Điều khoản dịch vụ để tiếp tục.')); } return onSubmit(v).then(function (r) { tosAccepted(); return r; }); } : onSubmit;
    var card = authForm(title, fields, label, submit, links, sub); box.appendChild(card);
    if (tos) { var form = card.querySelector('form'), anchor = form && form.querySelector('.alert'); if (form) form.insertBefore(tos.row, anchor || null); }
    var g = withGoogle ? googleBtn(q, tos) : null;
    var guestBtn = (withGoogle && window.MTAuth && MTAuth.guest) ? h('button', {
      class: 'btn block',
      type: 'button',
      style: { marginTop: '8px' },
      onclick: function () {
        if (tos && !tos.input.checked) { tos.show(true); return; }
        App.btnBusy(guestBtn, function () { return MTAuth.guest(); })
          .then(function () { tosAccepted(); afterLogin(q); })
          .catch(function (er) { App.toast(er.message, 'err'); });
      }
    }, App.icon('play'), 'Chơi ngay (Tài khoản Khách — Tự lưu Firebase)') : null;
    if (g || guestBtn) {
      var cardInner = card.querySelector('.card');
      var sepWrap = h('div', { class: 'auth-sep' }, h('div', { class: 'or small muted' }, 'hoặc'), g, guestBtn);
      if (cardInner) cardInner.appendChild(sepWrap);
      else box.appendChild(h('div', { class: 'auth', style: { marginTop: '-8px' } }, sepWrap));
    }
    return box;
  }
  App.route('/login', function (p, q) { return authPage('Đăng nhập', [{ name: 'email', type: 'email', label: 'Email', ac: 'username' }, { name: 'password', type: 'password', label: 'Mật khẩu', ac: 'current-password' }], 'Đăng nhập', function (v) { return MTAuth.signIn(v.email.trim(), v.password).then(function () { afterLogin(q); }); }, [h('a', { href: '#/register' }, 'Chưa có tài khoản? Đăng ký'), h('a', { href: '#/forgot' }, 'Quên mật khẩu?')], 'Đăng nhập để vào website luyện thi.', q, true, 'pre'); });
  App.route('/register', function (p, q) { return authPage('Tạo tài khoản', [{ name: 'name', type: 'text', label: 'Tên hiển thị', ac: 'name' }, { name: 'email', type: 'email', label: 'Email', ac: 'username' }, { name: 'password', type: 'password', label: 'Mật khẩu (≥ 8 ký tự, có chữ và số)', ac: 'new-password' }], 'Tạo tài khoản', function (v) { return MTAuth.signUp(v.name.trim(), v.email.trim(), v.password).then(function () { afterLogin(q); }); }, [h('a', { href: '#/login' }, 'Đã có tài khoản? Đăng nhập')], 'Miễn phí, chỉ mất một phút.', q, true, 'yes'); });
  App.route('/forgot', function () { return authPage('Quên mật khẩu', [{ name: 'email', type: 'email', label: 'Email' }], 'Gửi email đặt lại mật khẩu', function (v) { return MTAuth.reset(v.email.trim()).then(function () { App.toast('Nếu email đã đăng ký, bạn sẽ nhận được thư hướng dẫn đặt lại mật khẩu.', 'ok'); }); }, [h('a', { href: '#/login' }, 'Quay lại đăng nhập')], null, {}, false); });
  App.route('/reset', function (p, q) { return authForm('Đặt lại mật khẩu', [{ name: 'password', type: 'password', label: 'Mật khẩu mới', ac: 'new-password' }], 'Đặt lại', function (v) { return App.post('/api/auth/reset', { token: q.token, password: v.password }).then(function () { App.toast('Đã đổi mật khẩu, hãy đăng nhập.', 'ok'); App.go('#/login'); }); }); });

  App.route('/account', function () {
    var u = App.state.user;
    var root = h('div', { class: 'acc-layout' });
    root.appendChild(h('div', { class: 'page-head', style: { marginBottom: 0 } }, h('h1', null, 'Tài khoản')));
    if (window.MTUserPalette) {
      root.appendChild(MTUserPalette.card({ wide: true }));
    }

    var leftCol = h('div', { class: 'acc-col' });
    var rightCol = h('div', { class: 'acc-col' });

    if (window.MTAuth) leftCol.appendChild(MTAuth.avatarCard());
    if (window.MTProfile) leftCol.appendChild(MTProfile.card());
    if (u.isAnonymous && window.MTAuth && MTAuth.linkEmail) {
      var lnName = h('input', { type: 'text', placeholder: 'Họ và tên', value: u.name || '' });
      var lnEmail = h('input', { type: 'email', placeholder: 'email@vidu.com' });
      var lnPw = h('input', { type: 'password', placeholder: 'Mật khẩu mới (≥ 6 ký tự)' });
      var lnBtn = h('button', {
        class: 'btn pri',
        type: 'button',
        onclick: function () {
          App.btnBusy(lnBtn, function () { return MTAuth.linkEmail(lnName.value.trim(), lnEmail.value.trim(), lnPw.value); })
            .then(function () { App.toast('Đã liên kết tài khoản thành công — giữ nguyên 100% tiến trình!', 'ok'); App.render(); })
            .catch(function (er) { App.toast(er.message, 'err'); });
        }
      }, 'Liên kết Email');
      var lnGoogle = h('button', {
        class: 'btn',
        type: 'button',
        onclick: function () {
          App.btnBusy(lnGoogle, function () { return MTAuth.linkGoogle(); })
            .then(function () { App.toast('Đã liên kết Google — giữ nguyên 100% tiến trình!', 'ok'); App.render(); })
            .catch(function (er) { App.toast(er.message, 'err'); });
        }
      }, 'Liên kết Google');
      leftCol.appendChild(h('div', { class: 'card col', style: { gap: '8px' } },
        h('h3', { style: { margin: 0 } }, 'Liên kết tài khoản chính thức (Giữ nguyên tiến trình)'),
        h('p', { class: 'small muted', style: { margin: 0 } }, 'Bạn đang dùng Tài khoản Khách (UID: ' + u.uid.slice(0, 10) + '…). Liên kết ngay để đăng nhập trên nhiều thiết bị mà không mất dữ liệu!'),
        lnName, lnEmail, lnPw,
        h('div', { class: 'row', style: { gap: '8px' } }, lnBtn, lnGoogle)
      ));
    }

    var name = h('input', { type: 'text', value: u.name });
    var grade = h('select', null, h('option', { value: '' }, 'Chưa chọn'), [9, 10, 11, 12].map(function (g) { return h('option', { value: g, selected: u.grade === g || null }, g === 9 ? 'Nền tảng' : 'Lớp ' + g); }));
    var calc = h('select', null, h('option', { value: 'fx580vnx', selected: u.calculatorModel === 'fx580vnx' || null }, 'Casio fx-580VN X'), h('option', { value: 'fx880btg', selected: u.calculatorModel === 'fx880btg' || null }, 'Casio fx-880BTG'));
    var hist = h('input', { type: 'checkbox', checked: u.saveAiHistory || null });
    var save = h('button', { class: 'btn pri', onclick: function () { var body = { name: name.value, grade: grade.value ? Number(grade.value) : null, saveAiHistory: hist.checked }; if (calc.value) body.calculatorModel = calc.value; App.btnBusy(save, function () { return App.api('PATCH', '/api/me', body); }).then(function (r) { App.state.user = r.user; if (window.MT_CUR) window.MT_CUR.name = body.name; if (window.MTCloud && MTCloud.setDisplayName) MTCloud.setDisplayName(body.name).catch(function () {}); var pf = App.state.user && App.state.user.profile; if (window.MTProfile && pf && MTProfile.complete(pf)) MTProfile.save(App.state.user, { name: body.name, className: pf.className, school: pf.school }).catch(function () {}); App.renderHeader(); App.toast('Đã lưu', 'ok'); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Lưu');
    rightCol.appendChild(h('div', { class: 'card' }, h('p', { class: 'muted' }, u.email, ' ', u.role === 'admin' ? h('span', { class: 'tag ok' }, 'Quản trị viên') : null), App.field('Tên hiển thị', name), App.field('Lớp', grade), App.field('Máy Casio', calc), h('label', null, hist, ' Lưu lịch sử trò chuyện với gia sư AI (đồng ý lưu)'), h('div', { style: { marginTop: '12px' } }, save)));

    if (window.MTCloudUI) rightCol.appendChild(MTCloudUI.accountCard());

    var pb = h('button', { class: 'btn', onclick: function () { App.btnBusy(pb, function () { return MTAuth.reset(u.email); }).then(function () { App.toast('Đã gửi email đổi mật khẩu tới ' + u.email, 'ok'); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Gửi email đổi mật khẩu');
    rightCol.appendChild(h('div', { class: 'card' }, h('h3', null, 'Mật khẩu'), h('p', { class: 'small muted' }, 'Tài khoản được bảo vệ bởi Firebase. Bấm nút dưới để nhận email đổi mật khẩu.'), pb));

    root.appendChild(h('div', { class: 'acc-grid' }, leftCol, rightCol));
    return root;
  }, { auth: true });

  App.route('/status', function () {
    return App.get('/api/status').then(function (s) {
      App.state.status = s; App.renderHeader();
      var root = h('div', { class: 'reading' }); root.appendChild(h('h1', null, 'Trạng thái chức năng')); root.appendChild(h('p', { class: 'muted' }, 'Chúng tôi ghi rõ chức năng nào đã chạy thật, chức năng nào cần cấu hình hoặc chưa làm.'));
      var L = { ok: ['ok', 'Hoạt động'], 'needs-config': ['warn', 'Cần cấu hình'], draft: ['warn', 'Bản nháp'], untested: ['warn', 'Chưa thử nghiệm'], 'not-implemented': ['bad', 'Chưa triển khai'] };
      s.features.forEach(function (f) { var l = L[f.status] || ['', f.status]; root.appendChild(h('div', { class: 'card', style: { marginBottom: '8px' } }, h('div', { class: 'row sp' }, h('b', null, f.name), h('span', { class: 'tag ' + l[0] }, l[1])), f.note ? h('div', { class: 'small muted' }, f.note) : null)); });
      return root;
    });
  });
})();
