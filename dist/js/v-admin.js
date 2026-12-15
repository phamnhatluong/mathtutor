(function () {
  'use strict';

  // ---- Quản lý AI: admin dán khóa Gemini + cấp mã truy cập (gọi cổng /ai/admin trên Vercel, xác thực bằng ADMIN_TOKEN) ----
  function aiPanel() {
    var base = (window.MTAi ? window.MTAi.url() : 'ai').replace(/\/+$/, '');
    var tok = ''; try { tok = sessionStorage.getItem('mt_admin_token') || ''; } catch (_) {}
    var box = h('div', { class: 'col' }), out = h('div');
    function call(method, path, body) {
      return fetch(base + '/admin/' + path, { method: method, headers: Object.assign({ 'x-admin-token': tok }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('Lỗi ' + r.status)); e.code = j.code; throw e; } return j; }); });
    }
    function draw() {
      App.clear(out);
      if (!tok) return;
      out.appendChild(App.loading(1));
      call('GET', 'status').then(function (s) {
        App.clear(out);
        out.appendChild(h('div', { class: 'alert ' + (s.hasKey ? 'good' : 'warn') }, s.hasKey ? 'Khóa Gemini: đã có (' + s.keyHint + ', nguồn ' + (s.keySource === 'kv' ? 'dán ở đây' : 'biến môi trường') + '), model ' + s.model + '.' : 'Chưa có khóa Gemini: người dùng chưa dùng được AI.'));
        var key = h('input', { type: 'password', placeholder: 'Dán khóa Gemini mới (không hiển thị lại)', autocomplete: 'off' });
        var model = h('input', { type: 'text', value: s.model || '', placeholder: 'gemini-flash-latest' });
        var kmsg = h('div', { class: 'small', role: 'status' });
        out.appendChild(h('div', { class: 'card col', style: { marginTop: '12px' } }, h('h3', null, 'Khóa và model Gemini'),
          h('p', { class: 'small muted' }, 'Khóa được lưu ở máy chủ (Upstash Redis trên Vercel), không gửi xuống người dùng và không hiển thị lại sau khi lưu.'),
          App.field('Khóa Gemini', key), App.field('Model', model),
          h('div', { class: 'row' }, h('button', { class: 'btn pri', type: 'button', onclick: function () { var b = { model: model.value.trim() }; if (key.value.trim()) b.key = key.value.trim(); call('POST', 'key', b).then(function () { key.value = ''; App.toast('Đã lưu.', 'ok'); draw(); }).catch(function (e) { kmsg.textContent = e.message; }); } }, 'Lưu'),
            s.keySource === 'kv' ? h('button', { class: 'btn bad', type: 'button', onclick: function () { App.modal('Xóa khóa Gemini?', h('p', null, 'Người dùng sẽ không dùng được Gia sư AI cho tới khi dán khóa mới.'), [{ label: 'Hủy' }, { label: 'Xóa khóa', cls: 'bad', onclick: function (c) { c(); call('DELETE', 'key').then(draw).catch(function (e) { kmsg.textContent = e.message; }); } }]); } }, 'Xóa khóa') : null), kmsg));
        var label = h('input', { type: 'text', placeholder: 'Tên người được cấp, ví dụ: Lớp 12A – Minh', maxlength: 60 });
        var lim = h('input', { type: 'number', value: 40, min: 1, max: 1000 });
        var cmsg = h('div', { class: 'small', role: 'status' });
        var list = h('div', { class: 'col' });
        if (!s.codes.length) list.appendChild(h('p', { class: 'small muted' }, 'Chưa cấp mã nào. Chưa có mã thì không ai dùng được AI.'));
        s.codes.forEach(function (c) {
          list.appendChild(h('div', { class: 'row sp', style: { borderTop: '1px solid var(--line)', paddingTop: '8px' } },
            h('div', null, h('b', null, c.label), c.disabled ? h('span', { class: 'tag bad', style: { marginLeft: '8px' } }, 'Đã thu hồi') : null, h('div', { class: 'small muted' }, 'Hôm nay: ' + c.usedToday + '/' + c.dailyLimit + ' lượt · tạo ' + new Date(c.created).toLocaleDateString('vi-VN') + ' · id ' + c.id)),
            h('div', { class: 'row' },
              h('button', { class: 'btn sm', type: 'button', onclick: function () { call('PATCH', 'codes/' + c.id, { disabled: !c.disabled }).then(draw).catch(function (e) { App.toast(e.message, 'err'); }); } }, c.disabled ? 'Cấp lại' : 'Thu hồi'),
              h('button', { class: 'btn sm bad', type: 'button', onclick: function () { App.modal('Xóa mã truy cập?', h('p', null, 'Xóa hẳn mã AI của "' + c.label + '"? Thao tác này không hoàn tác.'), [{ label: 'Hủy' }, { label: 'Xóa', cls: 'bad', onclick: function (cl) { cl(); call('DELETE', 'codes/' + c.id).then(draw).catch(function (e) { App.toast(e.message, 'err'); }); } }]); } }, 'Xóa'))));
        });
        out.appendChild(h('div', { class: 'card col', style: { marginTop: '12px' } }, h('h3', null, 'Người dùng được phép dùng AI'),
          h('p', { class: 'small muted' }, 'Mỗi người nhận một mã riêng, có hạn mức lượt hỏi mỗi ngày. Mã chỉ hiện MỘT lần khi tạo; gửi cho họ qua kênh riêng.'),
          h('div', { class: 'row' }, label, lim, h('button', { class: 'btn pri', type: 'button', onclick: function () {
            call('POST', 'codes', { label: label.value.trim(), dailyLimit: Number(lim.value) || 40 }).then(function (r) {
              App.modal('Mã truy cập cho ' + r.label, h('div', { class: 'col' }, h('p', null, 'Gửi mã này cho người dùng. Mã sẽ KHÔNG hiện lại.'), h('pre', { style: { fontSize: '1.3em', padding: '12px', background: 'var(--surface2)', borderRadius: '8px', userSelect: 'all' } }, r.code), h('button', { class: 'btn', type: 'button', onclick: function () { try { navigator.clipboard.writeText(r.code); App.toast('Đã chép.', 'ok'); } catch (_) {} } }, 'Chép mã')), [{ label: 'Đã lưu mã' }]); label.value = ''; draw();
            }).catch(function (e) { cmsg.textContent = e.message; });
          } }, 'Tạo mã')), cmsg, list));
      }).catch(function (e) { App.clear(out); out.appendChild(h('div', { class: 'alert bad', role: 'alert' }, e.message + (e.code === 'KV_MISSING' ? ' (Vercel: Project → Storage → Create → Upstash Redis, rồi Redeploy.)' : e.code === 'ADMIN_NOT_CONFIGURED' ? ' (Vercel: Settings → Environment Variables → thêm ADMIN_TOKEN, rồi Redeploy.)' : ''))); });
    }
    var tin = h('input', { type: 'password', placeholder: 'ADMIN_TOKEN (biến môi trường bạn đặt trên Vercel)', autocomplete: 'off', value: tok });
    box.appendChild(h('div', { class: 'card col' }, h('h3', null, 'Quản lý AI (Gemini)'),
      h('p', { class: 'small muted' }, 'Chỉ chủ website có ADMIN_TOKEN mới thay được khóa và cấp mã. Token chỉ giữ trong phiên trình duyệt này (đóng tab là mất).'),
      h('div', { class: 'row' }, tin, h('button', { class: 'btn pri', type: 'button', onclick: function () { tok = tin.value.trim(); try { sessionStorage.setItem('mt_admin_token', tok); } catch (_) {} draw(); } }, 'Mở khóa quản lý AI'))));
    box.appendChild(out); draw(); return box;
  }
  var h = App.h;
  var TABS = [['overview', 'Tổng quan'], ['schools', 'Nhà trường & Giám sát'], ['bank', 'Ngân hàng câu hỏi'], ['reports', 'Báo lỗi'], ['lessons', 'Bài học'], ['templates', 'Mẫu đề'], ['users', 'Người dùng'], ['ai', 'AI & giới hạn'], ['errors', 'Nhật ký lỗi']];

  App.route('/admin', function (p, q) { return renderAdmin(q.tab || 'overview'); }, { auth: true, admin: true });
  App.route('/admin/:tab', function (p) { return renderAdmin(p.tab); }, { auth: true, admin: true });

  function renderAdmin(tab) {
    var root = h('div'); root.appendChild(h('h1', null, 'Quản trị'));
    var EXT = App.extAdmin || [];
    var tabs = h('div', { class: 'tabs', role: 'tablist' }); TABS.concat(EXT.map(function (x) { return [x[0], x[1]]; })).forEach(function (t) { tabs.appendChild(h('button', { role: 'tab', 'aria-selected': String(t[0] === tab), onclick: function () { App.go('#/admin/' + t[0]); } }, t[1])); });
    root.appendChild(tabs); var body = h('div'); root.appendChild(body);
    var map = { overview: ovw, schools: schoolsTab, bank: bankTab, reports: reportsTab, lessons: lessonsTab, templates: tplTab, users: usersTab, ai: aiTab, errors: errTab }; EXT.forEach(function (x) { map[x[0]] = x[2]; });
    var fn = map[tab] || ovw;
    body.appendChild(App.loading(2));
    fn().then(function (n) { App.clear(body).appendChild(n); }).catch(function (e) { App.clear(body).appendChild(App.errorBox(e)); });
    return root;
  }

  function ovw() {
    return App.get('/api/admin/overview').then(function (o) {
      var root = h('div');
      root.appendChild(h('div', { class: 'grid g4' }, [['Người dùng', o.users], ['Lượt làm bài', o.attempts], ['Báo lỗi đang mở', o.openReports], ['Lỗi máy chủ 24h', o.errors24h], ['Lượt AI hôm nay', o.aiToday]].map(function (x) { return h('div', { class: 'card' }, h('div', { class: 'muted small' }, x[0]), h('div', { class: 'stat' }, x[1])); })));
      var tb = h('table', { class: 't', style: { marginTop: '14px' } }, h('thead', null, h('tr', null, ['Nguồn', 'Kiểm duyệt', 'Kiểm chứng', 'Số câu'].map(function (x) { return h('th', null, x); }))));
      var b = h('tbody'); o.questions.forEach(function (r) { b.appendChild(h('tr', null, h('td', null, r.origin), h('td', null, r.moderation), h('td', null, r.verification_status), h('td', null, r.n))); }); tb.appendChild(b);
      root.appendChild(h('h3', { style: { marginTop: '14px' } }, 'Ngân hàng câu hỏi')); root.appendChild(h('div', { class: 'tbl-wrap' }, tb));
      root.appendChild(h('div', { class: 'row', style: { marginTop: '14px' } }, h('button', { class: 'btn', onclick: function (e) { App.btnBusy(e.target, function () { return App.post('/api/admin/backup'); }).then(function (r) { App.toast('Đã sao lưu: ' + r.file, 'ok'); }).catch(function (er) { App.toast(er.message, 'err'); }); } }, 'Sao lưu CSDL ngay')));
      return root;
    });
  }

  function bankTab() {
    var root = h('div'); var f = { q: '', moderation: '', origin: '', offset: 0 };
    var qin = h('input', { type: 'text', placeholder: 'Tìm trong đề bài…', 'aria-label': 'Tìm trong đề bài' }); var mod = h('select', { 'aria-label': 'Lọc trạng thái kiểm duyệt' }, [['', 'Mọi trạng thái'], ['approved', 'Đã duyệt'], ['pending', 'Chờ duyệt'], ['flagged', 'Bị báo lỗi'], ['rejected', 'Từ chối']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    var org = h('select', { 'aria-label': 'Lọc nguồn câu hỏi' }, [['', 'Mọi nguồn'], ['generator', 'Bộ sinh'], ['ai', 'AI'], ['manual', 'Thủ công'], ['import', 'Nhập']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    var list = h('div');
    function load() {
      App.clear(list).appendChild(App.loading(1));
      var qs = 'q=' + encodeURIComponent(qin.value) + '&moderation=' + mod.value + '&origin=' + org.value + '&offset=' + f.offset + '&limit=20';
      App.get('/api/admin/bank?' + qs).then(function (r) {
        App.clear(list); list.appendChild(h('p', { class: 'small muted' }, r.total + ' câu'));
        var tb = h('table', { class: 't' }, h('thead', null, h('tr', null, ['ID', 'Đề', 'Bài', 'Mức', 'Loại', 'Nguồn', 'Trạng thái', ''].map(function (x) { return h('th', null, x); })))); var b = h('tbody');
        r.rows.forEach(function (x) { b.appendChild(h('tr', null, h('td', null, x.id), h('td', { style: { maxWidth: '300px' } }, x.stem.slice(0, 80)), h('td', null, x.lesson), h('td', null, x.level), h('td', null, x.type), h('td', null, x.origin), h('td', null, h('span', { class: 'tag ' + (x.moderation === 'approved' ? 'ok' : 'warn') }, x.moderation), ' ', h('span', { class: 'tag ' + (x.verification_status === 'verified' ? 'ok' : 'warn') }, x.verification_status)), h('td', null, h('button', { class: 'btn sm', onclick: function () { detail(x.id); } }, 'Xem')))); });
        tb.appendChild(b); list.appendChild(h('div', { class: 'tbl-wrap' }, tb));
        list.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn sm', disabled: f.offset === 0 || null, onclick: function () { f.offset = Math.max(0, f.offset - 20); load(); } }, App.icon('left'), 'Trước'), h('button', { class: 'btn sm', disabled: f.offset + 20 >= r.total || null, onclick: function () { f.offset += 20; load(); } }, 'Sau', App.icon('right'))));
      }).catch(function (e) { App.clear(list).appendChild(App.errorBox(e)); });
    }
    function detail(id) {
      App.get('/api/admin/bank/' + id).then(function (q) {
        var b = h('div', null, App.md(q.stem), q.options ? h('ol', { type: 'A' }, q.options.map(function (o) { return h('li', null, App.mdInline(o.text)); })) : null, h('p', null, h('b', null, 'Đáp án: '), q.correct !== null && q.correct !== undefined ? 'ABCD'[q.correct] : (q.answerDisplay || (q.statementsFull ? q.statementsFull.map(function (s) { return s.truth ? 'Đ' : 'S'; }).join('') : ''))), h('p', { class: 'small muted' }, 'Nguồn: ' + q.source + ' · Giấy phép: ' + q.license), q.verificationResults.map(function (v) { return h('div', { class: 'small' }, h('span', { class: 'tag ' + (v.status === 'verified' ? 'ok' : 'warn') }, v.status), ' ', v.method, ' — ', v.detail); }), q.solution ? App.solutionView({ solution: q.solution, verification: q.verificationResults[0] }) : null);
        var btns = [{ label: 'Đóng' }, { label: 'Từ chối', cls: 'bad', onclick: function (c) { setMod(id, 'rejected', c); } }, { label: 'Duyệt', cls: 'pri', onclick: function (c) { setMod(id, 'approved', c); } }];
        if (q.origin === 'generator') btns.splice(1, 0, { label: 'Tạo biến thể', onclick: function (c) { App.post('/api/admin/bank/' + id + '/variant').then(function (r) { App.toast('Đã tạo câu #' + r.id, 'ok'); c(); load(); }).catch(function (e) { App.toast(e.message, 'err'); }); } });
        App.modal('Câu #' + id + ' (' + q.origin + ')', b, btns);
      });
    }
    function setMod(id, m, close) { App.api('PATCH', '/api/admin/bank/' + id, { moderation: m }).then(function () { close(); load(); }).catch(function (e) { App.toast(e.message, 'err'); }); }
    [qin, mod, org].forEach(function (e) { e.addEventListener('change', function () { f.offset = 0; load(); }); });
    root.appendChild(h('div', { class: 'row' }, qin, mod, org, h('button', { class: 'btn pri', type: 'button', onclick: addDialog }, App.icon('plus'), 'Thêm câu'), h('button', { class: 'btn', type: 'button', onclick: importDialog }, 'Nhập hàng loạt'), h('button', { class: 'btn', type: 'button', onclick: aiDialog }, App.icon('bulb'), 'AI sinh câu')));
    root.appendChild(list); load();
    function addDialog() {
      var les = h('input', { type: 'text', value: 'g10-pt-bac-hai', placeholder: 'vd: g10-pt-bac-hai' });
      var lv = h('select', null, [1, 2, 3, 4].map(function (x) { return h('option', { value: x, selected: x === 2 || null }, App.LEVELS[x]); }));
      var stem = h('textarea', { rows: 3, placeholder: 'Nhập đề bài (hỗ trợ $LaTeX$)…' });
      var opts = [0, 1, 2, 3].map(function (i) { return h('input', { type: 'text', placeholder: 'Đáp án ' + 'ABCD'[i] }); });
      var corr = h('select', null, [0, 1, 2, 3].map(function (i) { return h('option', { value: i }, 'Đáp án đúng: ' + 'ABCD'[i]); }));
      var sol = h('textarea', { rows: 3, placeholder: 'Lời giải chi tiết (tùy chọn)…' });
      var srcIn = h('input', { type: 'text', value: 'Tự biên soạn' });
      var advJson = h('textarea', { style: { minHeight: '140px', fontFamily: 'monospace', fontSize: '.85rem' }, placeholder: 'Để trống nếu dùng biểu mẫu phía trên' });
      var body = h('div', { class: 'col' },
        h('div', { class: 'grid g2' }, App.field('Mã bài học', les), App.field('Mức độ', lv)),
        App.field('Đề bài', stem),
        h('div', { class: 'grid g2' }, App.field('Đáp án A', opts[0]), App.field('Đáp án B', opts[1]), App.field('Đáp án C', opts[2]), App.field('Đáp án D', opts[3])),
        h('div', { class: 'grid g2' }, App.field('Đáp án đúng', corr), App.field('Nguồn / ghi chú', srcIn)),
        App.field('Lời giải', sol),
        h('details', { class: 'acc-d' }, h('summary', null, 'Nhập JSON nâng cao (tùy chọn)'), h('div', { class: 'body' }, advJson)));
      App.modal('Thêm câu hỏi trắc nghiệm', body, [{ label: 'Hủy' }, { label: 'Lưu câu hỏi', cls: 'pri', onclick: function (c) {
        var j;
        if (advJson.value.trim()) {
          try { j = JSON.parse(advJson.value); } catch (e) { App.toast('JSON nâng cao chưa đúng cú pháp: ' + e.message, 'err'); return; }
        } else {
          if (!stem.value.trim() || opts.some(function (o) { return !o.value.trim(); })) { App.toast('Hãy điền đầy đủ đề bài và 4 phương án A, B, C, D.', 'err'); return; }
          j = { lesson: les.value.trim() || 'g10-pt-bac-hai', type: 'mcq', level: Number(lv.value), stem: stem.value.trim(), options: opts.map(function (o) { return o.value.trim(); }), correct: Number(corr.value), solution: sol.value.trim() ? [{ title: 'Lời giải', md: sol.value.trim() }] : [], source: srcIn.value.trim() || 'Tự biên soạn', license: 'Tự biên soạn' };
        }
        App.post('/api/admin/bank', j).then(function (r) { App.toast('Đã thêm câu #' + r.id, 'ok'); c(); load(); }).catch(function (e) { App.toast(e.message, 'err'); });
      } }]);
    }
    function importDialog() {
      var ta = h('textarea', { style: { minHeight: '260px', fontFamily: 'monospace' }, placeholder: '{"questions":[ {…}, {…} ]}' });
      App.modal('Nhập hàng loạt (JSON)', h('div', null, h('p', { class: 'small muted' }, 'Định dạng tệp được hỗ trợ: JSON (cùng cấu trúc "Thêm câu"). Các câu nhập sẽ ở trạng thái chờ duyệt.'), ta), [{ label: 'Hủy' }, { label: 'Nhập', cls: 'pri', onclick: function (c) { var j; try { j = JSON.parse(ta.value); } catch (e) { App.toast('JSON không hợp lệ', 'err'); return; } App.post('/api/admin/bank/import', Array.isArray(j) ? { questions: j } : j).then(function (r) { var ok = r.results.filter(function (x) { return x.id; }).length; App.toast(ok + '/' + r.results.length + ' câu đã nhập', ok ? 'ok' : 'err'); c(); load(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]);
    }
    function aiDialog() {
      var ls = h('input', { type: 'text', placeholder: 'mã bài, vd g10-pt-bac-hai' }); var lv = h('select', null, [1, 2, 3, 4].map(function (x) { return h('option', { value: x }, App.LEVELS[x]); })); var ty = h('select', null, ['mcq', 'tf', 'short'].map(function (x) { return h('option', { value: x }, App.TYPES[x]); })); var n = h('input', { type: 'number', min: 1, max: 5, value: 2 });
      App.modal('AI sinh câu hỏi (chờ duyệt)', h('div', null, h('p', { class: 'small muted' }, 'Câu do AI sinh luôn ở trạng thái "chờ duyệt"; máy chủ tính lại các phép thử số học AI đưa ra để đánh dấu kiểm chứng. Cần kết nối AI thật.'), App.field('Mã bài', ls), App.field('Mức độ', lv), App.field('Loại', ty), App.field('Số câu', n)), [{ label: 'Hủy' }, { label: 'Sinh', cls: 'pri', onclick: function (c) { App.post('/api/admin/bank/ai-generate', { lesson: ls.value, level: Number(lv.value), type: ty.value, n: Number(n.value) }).then(function (r) { App.toast(r.results.filter(function (x) { return x.saved; }).length + ' câu đã lưu (chờ duyệt)', 'ok'); c(); load(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]);
    }
    return Promise.resolve(root);
  }

  function reportsTab() {
    return App.get('/api/admin/reports').then(function (r) {
      var root = h('div'); if (!r.reports.length) root.appendChild(h('p', { class: 'muted' }, 'Chưa có báo lỗi.'));
      r.reports.forEach(function (x) { root.appendChild(h('div', { class: 'card', style: { marginBottom: '8px' } }, h('div', { class: 'row sp' }, h('span', null, h('span', { class: 'tag ' + (x.status === 'open' ? 'warn' : '') }, x.status), ' ', h('b', null, x.kind), ' · ' + (x.email || 'ẩn danh') + ' · ' + App.dt(x.created_at)), x.question_id ? h('span', { class: 'small' }, 'Câu #' + x.question_id) : null), h('p', null, x.message), x.status === 'open' ? h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: function () { App.api('PATCH', '/api/admin/reports/' + x.id, { status: 'resolved' }).then(App.render); } }, 'Đã xử lý'), h('button', { class: 'btn sm', onclick: function () { App.api('PATCH', '/api/admin/reports/' + x.id, { status: 'dismissed' }).then(App.render); } }, 'Bỏ qua')) : null)); });
      return root;
    });
  }

  function lessonsTab() {
    return App.get('/api/curriculum').then(function (r) {
      var root = h('div'); root.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: newLesson }, '+ Thêm bài học')));
      r.grades.forEach(function (g) { g.chapters.forEach(function (c) { root.appendChild(h('h3', { style: { marginTop: '12px' } }, 'Lớp ' + g.grade + ' · ' + c.name + ' (' + c.code + ')')); c.lessons.forEach(function (l) { root.appendChild(h('div', { class: 'les' }, h('span', null, l.name, ' ', h('span', { class: 'small muted' }, l.code)), h('span', { class: 'row' }, h('span', { class: 'tag' }, l.questions + ' câu'), h('button', { class: 'btn sm', onclick: function () { editLesson(l.code); } }, 'Sửa')))); }); }); });
      function newLesson() {
        var f = { chapter: h('input', { type: 'text', placeholder: 'mã chương, vd c10-ham-pt' }), code: h('input', { type: 'text', placeholder: 'ma-bai-moi' }), name: h('input', { type: 'text' }), obj: h('textarea', { placeholder: 'Mỗi dòng một mục tiêu' }), theory: h('textarea', { placeholder: 'Mỗi dòng một đoạn lý thuyết (hỗ trợ Markdown, $LaTeX$)' }) };
        App.modal('Thêm bài học', h('div', null, App.field('Mã chương', f.chapter), App.field('Mã bài', f.code), App.field('Tên bài', f.name), App.field('Mục tiêu', f.obj), App.field('Lý thuyết', f.theory)), [{ label: 'Hủy' }, { label: 'Lưu', cls: 'pri', onclick: function (c) { App.post('/api/admin/lessons', { chapter: f.chapter.value, code: f.code.value, name: f.name.value, objectives: f.obj.value.split('\n').filter(Boolean), theory: f.theory.value.split('\n').filter(Boolean) }).then(function (x) { App.toast(x.note, 'ok'); c(); App.render(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]);
      }
      function editLesson(code) {
        App.get('/api/lessons/' + code).then(function (l) {
          var name = h('input', { type: 'text', value: l.name }); var th = h('textarea', { style: { minHeight: '200px' } }); th.value = l.content.theory.join('\n\n');
          App.modal('Sửa bài: ' + code, h('div', null, App.field('Tên', name), App.field('Lý thuyết (các đoạn cách nhau một dòng trống)', th)), [{ label: 'Hủy' }, { label: 'Ẩn bài', cls: 'bad', onclick: function (c) { App.api('PATCH', '/api/admin/lessons/' + code, { published: false }).then(function () { c(); App.render(); }); } }, { label: 'Lưu', cls: 'pri', onclick: function (c) { App.api('PATCH', '/api/admin/lessons/' + code, { name: name.value, theory: th.value.split(/\n\s*\n/).filter(Boolean) }).then(function () { App.toast('Đã lưu', 'ok'); c(); App.render(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]);
        });
      }
      return root;
    });
  }

  function tplTab() {
    return App.get('/api/templates').then(function (r) {
      var root = h('div'); root.appendChild(h('p', { class: 'muted' }, 'Mẫu cấu trúc đề có thể khác nhau theo từng năm/kỳ thi. Sửa JSON cấu hình hoặc thêm mẫu mới.'));
      r.templates.forEach(function (t) { root.appendChild(h('div', { class: 'card', style: { marginBottom: '8px' } }, h('div', { class: 'row sp' }, h('b', null, t.name + (t.year ? ' (' + t.year + ')' : '')), h('button', { class: 'btn sm', onclick: function () { edit(t); } }, 'Sửa')), h('div', { class: 'small muted' }, t.note))); });
      root.appendChild(h('button', { class: 'btn', onclick: function () { edit({ code: 'mau-moi', name: 'Mẫu mới', year: null, note: '', config: { count: { mcq: 10, tf: 0, short: 0, essay: 0 }, levelMix: { 1: 0.3, 2: 0.3, 3: 0.3, 4: 0.1 }, durationMin: 30, mode: 'practice' } }); } }, '+ Thêm mẫu'));
      function edit(t) {
        var c0 = t.config || {}; var cnt0 = c0.count || {};
        var code = h('input', { type: 'text', value: t.code }); var name = h('input', { type: 'text', value: t.name }); var year = h('input', { type: 'number', value: t.year || '' }); var note = h('input', { type: 'text', value: t.note || '' });
        var mcq = h('input', { type: 'number', min: 0, value: cnt0.mcq || 0 }), tf = h('input', { type: 'number', min: 0, value: cnt0.tf || 0 }), sh = h('input', { type: 'number', min: 0, value: cnt0.short || 0 });
        var dur = h('input', { type: 'number', min: 5, value: c0.durationMin || 30 });
        var md = h('select', null, h('option', { value: 'practice', selected: c0.mode !== 'strict' || null }, 'Luyện tập'), h('option', { value: 'strict', selected: c0.mode === 'strict' || null }, 'Thi nghiêm túc'));
        var cfg = h('textarea', { style: { minHeight: '160px', fontFamily: 'monospace', fontSize: '.85rem' } }); cfg.value = JSON.stringify(c0, null, 2);
        var jsonEdited = false; cfg.addEventListener('input', function () { jsonEdited = true; });
        App.modal('Sửa mẫu đề', h('div', { class: 'col' },
          h('div', { class: 'grid g2' }, App.field('Mã mẫu', code), App.field('Năm', year)),
          App.field('Tên mẫu đề', name), App.field('Ghi chú', note),
          h('div', { class: 'grid g3' }, App.field('Trắc nghiệm', mcq), App.field('Đúng/Sai', tf), App.field('Trả lời ngắn', sh)),
          h('div', { class: 'grid g2' }, App.field('Thời gian (phút)', dur), App.field('Chế độ', md)),
          h('details', { class: 'acc-d' }, h('summary', null, 'Cấu hình JSON nâng cao'), h('div', { class: 'body' }, cfg))),
          [{ label: 'Hủy' }, { label: 'Lưu', cls: 'pri', onclick: function (c) {
            var j;
            if (jsonEdited) { try { j = JSON.parse(cfg.value); } catch (e) { App.toast('JSON chưa hợp lệ: ' + e.message, 'err'); return; } }
            else { j = Object.assign({}, c0, { count: { mcq: Number(mcq.value) || 0, tf: Number(tf.value) || 0, short: Number(sh.value) || 0, essay: cnt0.essay || 0 }, durationMin: Number(dur.value) || 30, mode: md.value }); }
            App.api('PUT', '/api/admin/templates/' + code.value, { name: name.value, year: year.value, note: note.value, config: j }).then(function () { App.toast('Đã lưu', 'ok'); c(); App.render(); }).catch(function (e) { App.toast(e.message, 'err'); });
          } }]);
      }
      return root;
    });
  }

  function usersTab() {
    return App.get('/api/admin/users').then(function (r) {
      var tb = h('table', { class: 't' }, h('thead', null, h('tr', null, ['Email', 'Tên', 'Vai trò', 'Trạng thái', ''].map(function (x) { return h('th', null, x); })))); var b = h('tbody');
      r.users.forEach(function (u) { b.appendChild(h('tr', null, h('td', null, u.email), h('td', null, u.name), h('td', null, u.role), h('td', null, u.disabled ? 'Đã khóa' : 'Hoạt động'), h('td', null, u.id === App.state.user.id ? '' : h('span', { class: 'row' }, h('button', { class: 'btn sm', onclick: function () { App.api('PATCH', '/api/admin/users/' + u.id, { role: u.role === 'admin' ? 'student' : 'admin' }).then(App.render).catch(function (e) { App.toast(e.message, 'err'); }); } }, u.role === 'admin' ? 'Hạ xuống học sinh' : 'Cấp quyền admin'), h('button', { class: 'btn sm', onclick: function () { App.api('PATCH', '/api/admin/users/' + u.id, { disabled: !u.disabled }).then(App.render); } }, u.disabled ? 'Mở khóa' : 'Khóa'))))); });
      tb.appendChild(b); return h('div', { class: 'tbl-wrap' }, tb);
    });
  }

  function aiTab() {
    return App.get('/api/status').then(function (s) {
      var root = h('div');
      root.appendChild(aiPanel());
      return root;
    });
  }
  function schoolsTab() {
    if (window.MTProctorOrg && typeof MTProctorOrg.renderOrgPanel === 'function') {
      return Promise.resolve(MTProctorOrg.renderOrgPanel());
    }
    return Promise.resolve(h('div', { class: 'alert warn' }, 'Chưa nạp được mô-đun quản lý Nhà trường & Giám sát.'));
  }
  function errTab() { return App.get('/api/admin/errors').then(function (r) { var root = h('div'); if (!r.errors.length) root.appendChild(h('p', { class: 'muted' }, 'Không có lỗi.')); r.errors.forEach(function (e) { root.appendChild(h('details', { class: 'card', style: { marginBottom: '6px' } }, h('summary', null, App.dt(e.at) + ' · ' + e.where_), h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '.8rem' } }, e.message))); }); return root; }); }
})();
