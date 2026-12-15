/*
 * Giao diện cho phần mở rộng: kho công thức, đánh giá năng lực, lộ trình, đề chia sẻ, giám sát thi, Casio (nhãn xác minh), tab quản trị bổ sung.
 * Dữ liệu/logic nằm ở js/ext-backend.js (cùng API /api/...). Tệp này chỉ dựng giao diện và gọi API.
 */
(function () {
  'use strict';
  var h = App.h;
  function tex(s) { return App.mdInline('$' + s + '$'); }
  function ago(ms) { return ms ? App.dt(ms) : ''; }
  function errBox(e, retry) { return App.errorBox(e, retry); }
  function tags(list) { return h('div', { class: 'row' }, list.filter(Boolean)); }
  function sec(title, node) { return h('section', { class: 'fsec' }, h('h3', null, title), node); }
  function ul(items, inline) { return h('ul', null, (items || []).map(function (x) { return h('li', null, inline ? App.mdInline(x) : x); })); }
  function mdLines(s) { return App.md(s); }

  // ================= Kho công thức =================
  var ST = { review_required: ['Chưa rà soát', 'warn', 'Chưa có giáo viên/người kiểm duyệt xác nhận. Hãy đối chiếu SGK.'], numeric_checked: ['Đã đối chiếu số tự động', 'acc', 'Hệ thống đã thử bằng ví dụ số; KHÔNG thay cho việc giáo viên rà soát.'], teacher_reviewed: ['Giáo viên đã rà soát', 'ok', 'Có người kiểm duyệt xác nhận.'], disputed: ['Đang tranh luận', 'bad', 'Có báo cáo nghi sai, đang xem xét.'] };
  function stTag(s) { var x = ST[s] || [s, '', '']; return h('span', { class: 'tag ' + x[1], title: x[2] }, x[0]); }

  App.route('/formulas', function () {
    return App.get('/api/formulas/facets').then(function (fc) {
      var root = h('div');
      root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Kho công thức'), h('p', { class: 'muted' }, 'Có điều kiện áp dụng, cách nhận dạng, lỗi hay gặp và cách kiểm tra. Tìm được không dấu.'))));
      var q = h('input', { type: 'search', placeholder: 'Tìm: delta, viete, đạo hàm, cấp số…', 'aria-label': 'Tìm công thức' });
      var grade = h('select', { 'aria-label': 'Lớp' }, h('option', { value: '' }, 'Mọi lớp'), (fc.grades || []).map(function (g) { return h('option', { value: g.grade }, 'Lớp ' + g.grade + ' (' + g.n + ')'); }));
      var topic = h('select', { 'aria-label': 'Chủ đề' });
      function fillTopics() { App.clear(topic); topic.appendChild(h('option', { value: '' }, 'Mọi chủ đề')); var seen = {}; (fc.topics || []).filter(function (t) { return !grade.value || String(t.grade) === grade.value; }).forEach(function (t) { if (!seen[t.topic]) { seen[t.topic] = 1; topic.appendChild(h('option', { value: t.topic }, t.topic)); } }); }
      fillTopics();
      var status = h('select', { 'aria-label': 'Trạng thái xác minh' }, [['', 'Mọi trạng thái'], ['numeric_checked', 'Đã đối chiếu số'], ['review_required', 'Chưa rà soát'], ['teacher_reviewed', 'Giáo viên đã rà soát']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
      root.appendChild(h('div', { class: 'card filters', style: { marginBottom: '14px' } }, App.field('Từ khóa', q), App.field('Lớp', grade), App.field('Chủ đề', topic), App.field('Xác minh', status)));
      var out = h('div', { class: 'col', style: { gap: '10px' } }); root.appendChild(out);
      var token = 0;
      function run() {
        var my = ++token; var qs = new URLSearchParams(); if (q.value.trim()) qs.set('q', q.value.trim()); if (grade.value) qs.set('grade', grade.value); if (topic.value) qs.set('topic', topic.value); if (status.value) qs.set('status', status.value);
        App.get('/api/formulas?' + qs.toString()).then(function (r) {
          if (my !== token) return; App.clear(out);
          out.appendChild(h('div', { class: 'small muted' }, r.formulas.length + ' / ' + r.total + ' công thức. ' + r.statusNote));
          if (!r.formulas.length) out.appendChild(App.empty('search', 'Không có công thức phù hợp', 'Thử bỏ bớt bộ lọc hoặc gõ từ khóa ngắn hơn.'));
          r.formulas.forEach(function (f) {
            out.appendChild(h('a', { class: 'card fcard', href: '#/formula/' + f.id },
              h('div', { class: 'row sp' }, h('b', null, f.title), h('span', { class: 'tag' }, 'Lớp ' + f.grade)),
              h('div', { class: 'fmath' }, tex(f.latex)),
              h('div', { class: 'small muted' }, f.topic + (f.conditions && f.conditions.length ? ' · Điều kiện: ' + f.conditions.join('; ') : '')),
              tags([stTag(f.verification_status), f.level === 'extension' ? h('span', { class: 'tag' }, 'Mở rộng') : null, f.casio ? h('span', { class: 'tag' }, 'Có hướng dẫn Casio') : null])));
          });
        }).catch(function (e) { if (my === token) App.clear(out).appendChild(errBox(e, run)); });
      }
      var tm; q.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(run, 200); });
      [grade, status, topic].forEach(function (el) { el.addEventListener('change', function () { if (el === grade) fillTopics(); run(); }); });
      // Bảng đối chiếu danh mục (đã có / còn thiếu)
      var CL = window.MT_FORMULA_CHECKLIST || [], MS = window.MT_FORMULA_MISSING || [];
      if (CL.length || MS.length) {
        var det = h('details', { class: 'card', style: { marginTop: '14px', padding: '4px 16px' } }, h('summary', { style: { fontWeight: 700 } }, 'Phạm vi nội dung: đã có ' + CL.length + ' nhóm, còn thiếu ' + MS.length + ' mục'),
          h('div', { class: 'col', style: { marginTop: '8px' } }, h('b', null, 'Đã có'), ul(CL.map(function (c) { return c[0] + ' (' + c[1].length + ' công thức)'; })), h('b', null, 'Còn thiếu / chưa biên soạn'), ul(MS), h('p', { class: 'small muted' }, 'Danh sách đối chiếu với yêu cầu dự án; chưa phải đối chiếu từng dòng với chương trình GDPT 2018.')));
        root.appendChild(det);
      }
      run(); return root;
    });
  }, { auth: true });

  App.route('/formula/:id', function (p) {
    return App.get('/api/formulas/' + p.id).then(function (f) {
      var root = h('div', { class: 'reading' });
      root.appendChild(h('div', { class: 'crumbs' }, h('a', { href: '#/formulas' }, 'Kho công thức'), ' › ', f.topic));
      root.appendChild(h('h1', null, f.title));
      root.appendChild(tags([h('span', { class: 'tag' }, 'Lớp ' + f.grade), h('span', { class: 'tag' }, f.chapter), stTag(f.verification_status), f.level === 'extension' ? h('span', { class: 'tag' }, 'Mở rộng') : null]));
      root.appendChild(h('div', { class: 'card fmath big' }, App.md('$$' + f.latex + '$$')));
      root.appendChild(sec('Điều kiện áp dụng', ul(f.conditions, true)));
      if (f.vars && Object.keys(f.vars).length) root.appendChild(sec('Ý nghĩa ký hiệu', h('div', { class: 'tbl-wrap' }, h('table', { class: 't' }, h('tbody', null, Object.keys(f.vars).map(function (k) { return h('tr', null, h('td', null, tex(k)), h('td', null, App.mdInline(f.vars[k]))); }))))));
      root.appendChild(sec('Dùng để làm gì', App.md(f.usage)));
      if (f.explain) root.appendChild(sec('Giải thích dễ hiểu', App.md(f.explain)));
      if (f.recognize && f.recognize.length) root.appendChild(sec('Cách nhận ra bài cần dùng', ul(f.recognize, true)));
      if (f.example) root.appendChild(sec('Ví dụ', h('div', { class: 'card col' }, App.md(f.example.stem), h('ol', null, (f.example.steps || []).map(function (s) { return h('li', null, App.mdInline(s)); })), h('div', null, h('b', null, 'Kết luận: '), App.mdInline(f.example.answer)))));
      if (f.mistakes && f.mistakes.length) root.appendChild(sec('Lỗi sai hay gặp', ul(f.mistakes, true)));
      if (f.alt && f.alt.length) root.appendChild(sec('Cách giải khác', ul(f.alt, true)));
      if (f.check) root.appendChild(sec('Cách kiểm tra kết quả', App.md(f.check)));
      if (f.exercises && f.exercises.length) root.appendChild(sec('Bài tập áp dụng', ul(f.exercises, true)));
      if (f.prereqFull && f.prereqFull.length) root.appendChild(sec('Kiến thức cần biết trước', h('div', { class: 'row' }, f.prereqFull.map(function (x) { return h('a', { class: 'tag acc', href: '#/formula/' + x.id }, x.title); }))));
      if (f.relatedFull && f.relatedFull.length) root.appendChild(sec('Công thức liên quan', h('div', { class: 'row' }, f.relatedFull.map(function (x) { return h('a', { class: 'tag acc', href: '#/formula/' + x.id }, x.title); }))));
      var acts = h('div', { class: 'row', style: { margin: '14px 0' } });
      if (f.lesson) { acts.appendChild(h('a', { class: 'btn pri', href: '#/practice/' + f.lesson }, App.icon('target'), 'Luyện dạng này')); acts.appendChild(h('a', { class: 'btn', href: '#/lesson/' + f.lesson }, 'Xem bài học')); }
      if (f.casio) acts.appendChild(h('a', { class: 'btn', href: '#/casio?code=' + f.casio }, App.icon('calc'), 'Hướng dẫn Casio'));
      acts.appendChild(h('a', { class: 'btn', href: '#/tutor' + (f.lesson ? '?lesson=' + f.lesson : '') }, App.icon('chat'), 'Hỏi gia sư AI'));
      root.appendChild(acts);
      root.appendChild(h('div', { class: 'small muted' }, 'Nguồn đối chiếu: ' + (f.src || []).join('; ') + '. Lời giải/ví dụ do MathTutor viết độc lập. ' + (ST[f.verification_status] || [0, 0, ''])[2]));
      return root;
    });
  }, { auth: true });

  // ================= Đánh giá năng lực =================
  var LV_CLS = ['', 'bad', 'warn', 'acc', 'ok', 'ok'];
  function masteryList(m) {
    var wrap = h('div', { class: 'col', style: { gap: '6px' } });
    var withData = m.lessons.filter(function (l) { return l.level !== null; });
    if (!withData.length) { wrap.appendChild(h('div', { class: 'alert' }, m.note)); return wrap; }
    withData.forEach(function (l) {
      wrap.appendChild(h('div', { class: 'row sp mrow' }, h('span', null, h('a', { href: '#/lesson/' + l.code }, l.name), h('span', { class: 'small muted' }, ' · Lớp ' + l.grade)), h('span', { class: 'tag ' + LV_CLS[l.level], title: l.reason }, l.level + '/5 · ' + l.label + (l.reviewDue ? ' · cần ôn' : ''))));
    });
    var rest = m.lessons.length - withData.length; wrap.appendChild(h('div', { class: 'small muted' }, rest + ' bài khác: chưa đủ dữ liệu đánh giá (cần ≥ 3 câu mỗi bài).'));
    return wrap;
  }
  function reportView(rep, onPlan) {
    var box = h('div', { class: 'col' });
    if (!rep.enough) box.appendChild(h('div', { class: 'alert warn' }, rep.caution));
    box.appendChild(h('div', { class: 'grid g3' }, [['Điểm (thang 10)', rep.score10 === null ? '–' : rep.score10], ['Số câu đúng', rep.correct + '/' + rep.total], ['Bài cần học tiếp', rep.weak.length]].map(function (x) { return h('div', { class: 'card kpi' }, h('div', { class: 'small muted' }, x[0]), h('b', { class: 'big' }, String(x[1]))); })));
    box.appendChild(h('div', { class: 'small muted' }, rep.caution));
    box.appendChild(h('h3', null, 'Theo từng bài'));
    rep.topics.forEach(function (t) {
      box.appendChild(h('div', { class: 'card col', style: { gap: '6px' } }, h('div', { class: 'row sp' }, h('b', null, t.name || t.code), h('span', { class: 'tag ' + (t.errorKind ? 'warn' : t.score === 1 ? 'ok' : '') }, t.correct + '/' + t.asked + ' câu')),
        h('div', { class: 'bar ' + (t.score < 0.5 ? 'bad' : t.score < 0.75 ? 'warn' : '') }, h('i', { style: { width: Math.round((t.score || 0) * 100) + '%' } })),
        t.errorKind ? h('div', null, h('b', null, 'Gợi ý lỗ hổng: '), t.errorKind) : null, h('div', { class: 'small muted' }, t.note),
        h('a', { class: 'btn sm', href: '#/practice/' + t.code }, 'Luyện bài này')));
    });
    if (onPlan) box.appendChild(h('button', { class: 'btn pri lg', type: 'button', onclick: function (e) { App.btnBusy(e.currentTarget, onPlan); } }, App.icon('cal'), 'Bắt đầu lộ trình đề xuất'));
    return box;
  }
  App.route('/assess', function () {
    var u = App.state.user || {};
    return Promise.all([App.get('/api/assess/latest'), App.get('/api/mastery')]).then(function (rr) {
      var latest = rr[0].assessment, mastery = rr[1];
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Đánh giá năng lực'), h('p', { class: 'muted' }, 'Bài chẩn đoán ngắn (tối đa 14 câu): sai câu cơ bản thì hỏi thêm để phân biệt quên khái niệm hay sai tính toán.'))));
      var area = h('div'); root.appendChild(area);
      function plan(grade) { return function () { return App.post('/api/plan2', { prefs: { grade: grade } }).then(function () { App.go('#/plan'); }).catch(function (e) { App.toast(e.message, 'err'); }); }; }
      function intro() {
        App.clear(area);
        var g = h('select', { 'aria-label': 'Lớp' }, [9, 10, 11, 12].map(function (x) { return h('option', { value: x, selected: x === (u.grade || 10) || null }, 'Lớp ' + x); }));
        area.appendChild(h('div', { class: 'card col' }, h('h3', null, 'Bắt đầu bài chẩn đoán'), App.field('Lớp của bạn', g), h('p', { class: 'small muted' }, 'Kết quả là gợi ý sàng lọc ban đầu, không phải kết luận về năng lực. Hồ sơ chỉ tính từ các câu bạn thật sự đã làm.'),
          h('button', { class: 'btn pri lg', type: 'button', onclick: function (e) { App.btnBusy(e.currentTarget, function () { return App.post('/api/assess/start', { grade: Number(g.value) }).then(function (r) { run(r); }).catch(function (er) { App.toast(er.message, 'err'); }); }); } }, App.icon('play'), latest ? 'Làm lại bài chẩn đoán' : 'Bắt đầu')));
        if (latest && latest.report) { area.appendChild(h('h2', { style: { marginTop: '18px' } }, 'Kết quả gần nhất (' + ago(latest.finishedAt) + ')')); area.appendChild(reportView(latest.report, plan(latest.grade || 10))); }
        area.appendChild(h('h2', { style: { marginTop: '18px' } }, 'Hồ sơ năng lực hiện tại')); area.appendChild(masteryList(mastery));
      }
      function run(st) {
        App.clear(area); var cur = st;
        function draw() {
          App.clear(area);
          area.appendChild(h('div', { class: 'row sp' }, h('b', null, 'Câu ' + cur.position + ' / tối đa ' + cur.maxItems), h('span', { class: 'small muted' }, 'Chưa tính điểm cho đến khi xong')));
          area.appendChild(h('div', { class: 'bar' }, h('i', { style: { width: Math.round(((cur.position - 1) / cur.maxItems) * 100) + '%' } })));
          var blk = App.questionBlock({ question: cur.question, saved: null }, { hints: false }); area.appendChild(blk.el);
          var btn = h('button', { class: 'btn pri lg block', type: 'button', onclick: function () {
            var a = blk.getAnswer(); if (!a) { App.toast('Hãy chọn/nhập đáp án trước.', 'err'); return; }
            App.btnBusy(btn, function () { return App.post('/api/assess/' + cur.assessmentId + '/answer', { questionId: cur.question.id, answer: a }); }).then(function (r) {
              if (r.finished) { finish(r.report, cur.assessmentId); } else { cur = { assessmentId: cur.assessmentId, maxItems: r.maxItems, position: r.position, question: r.question }; draw(); }
            }).catch(function (e) { App.toast(e.message, 'err'); });
          } }, 'Câu tiếp theo');
          area.appendChild(btn); window.scrollTo(0, 0);
        }
        draw();
      }
      function finish(rep) { App.clear(area); area.appendChild(h('div', { class: 'alert good' }, h('b', null, 'Đã xong bài chẩn đoán. '), 'Kết quả đã được lưu.')); area.appendChild(reportView(rep, plan(10))); area.appendChild(h('a', { class: 'btn', href: '#/assess', style: { marginTop: '12px' }, onclick: function () { setTimeout(function () { App.render(); }, 0); } }, 'Xem hồ sơ năng lực')); }
      intro(); return root;
    });
  }, { auth: true });

  // ================= Lộ trình học =================
  var DOW = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  var KIND = { learn: ['Học', 'acc'], practice: ['Luyện', 'ok'], review: ['Ôn', 'warn'], checkin: ['Kiểm tra', ''] };
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  App.routes = App.routes.filter(function (r) { return !r.re.test('/plan'); }); // thay lộ trình cũ bằng bản mới (cùng đường dẫn)
  App.route('/plan', function () {
    return Promise.all([App.get('/api/plan2'), App.get('/api/mastery')]).then(function (rr) {
      var data = rr[0], mastery = rr[1], plan = data.plan, prefs = data.prefs;
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Lộ trình học'), h('p', { class: 'muted' }, 'Xếp theo năng lực thật, kiến thức tiên quyết và thời gian rảnh bạn khai báo.'))));
      // --- cài đặt
      var grade = h('select', null, [9, 10, 11, 12].map(function (x) { return h('option', { value: x, selected: x === prefs.grade || null }, 'Lớp ' + x); }));
      var goal = h('select', null, [['on-thi', 'Ôn thi'], ['cung-co', 'Củng cố kiến thức'], ['mat-goc', 'Lấy lại gốc'], ['nang-cao', 'Nâng cao']].map(function (o) { return h('option', { value: o[0], selected: o[0] === prefs.goal || null }, o[1]); }));
      var mins = h('input', { type: 'number', min: 10, max: 240, step: 5, value: prefs.minutesPerDay, inputmode: 'numeric' });
      var dl = h('input', { type: 'date', value: prefs.deadline || '' });
      var days = h('div', { class: 'row', role: 'group', 'aria-label': 'Ngày học trong tuần' }, [1, 2, 3, 4, 5, 6, 0].map(function (d) { var id = 'sd' + d; var cb = h('input', { type: 'checkbox', id: id, checked: prefs.studyDays.indexOf(d) >= 0 || null, 'data-d': d }); return h('label', { class: 'daychip', for: id }, cb, h('span', null, d === 0 ? 'CN' : 'T' + (d + 1))); }));
      function gather() { return { grade: Number(grade.value), goal: goal.value, minutesPerDay: Number(mins.value), deadline: dl.value || null, studyDays: [].slice.call(days.querySelectorAll('input:checked')).map(function (c) { return Number(c.getAttribute('data-d')); }) }; }
      function regen(e) { return App.btnBusy(e.currentTarget, function () { return App.post('/api/plan2', { prefs: gather() }).then(function () { App.toast('Đã tạo lại lộ trình', 'ok'); App.render(); }).catch(function (er) { App.toast(er.message, 'err'); }); }); }
      root.appendChild(h('details', { class: 'card', open: !plan || null, style: { padding: '4px 16px', marginBottom: '14px' } }, h('summary', { style: { fontWeight: 700 } }, 'Mục tiêu & thời gian rảnh'),
        h('div', { class: 'col', style: { marginTop: '8px' } }, h('div', { class: 'grid g2' }, App.field('Lớp hiện tại', grade), App.field('Mục tiêu', goal), App.field('Phút học mỗi ngày', mins, '10–240 phút; hệ thống chừa ~15% dự phòng'), App.field('Ngày mục tiêu (tùy chọn)', dl)), App.field('Các ngày học trong tuần', days),
          h('button', { class: 'btn pri', type: 'button', onclick: regen }, App.icon('refresh'), plan ? 'Tạo lại lộ trình' : 'Tạo lộ trình'))));
      if (!mastery.enough) root.appendChild(h('div', { class: 'alert warn' }, h('b', null, 'Chưa đủ dữ liệu đánh giá. '), 'Lộ trình đang dựa nhiều vào thứ tự chương trình. ', h('a', { href: '#/assess' }, 'Làm bài chẩn đoán ngắn'), ' để cá nhân hóa tốt hơn.'));
      if (!plan) { root.appendChild(App.empty('cal', 'Chưa có lộ trình', 'Chọn thời gian rảnh ở trên rồi bấm "Tạo lộ trình".')); return root; }
      (plan.warnings || []).filter(function (w) { return w.indexOf('Chưa đủ dữ liệu') !== 0; }).forEach(function (w) { root.appendChild(h('div', { class: 'alert warn' }, w)); });
      var today = todayStr(), total = 0, done = 0, late = 0;
      plan.days.forEach(function (d) { d.tasks.forEach(function (t) { total++; if (t.done) done++; else if (d.date < today) late++; }); });
      root.appendChild(h('div', { class: 'grid g4' }, [['Tiến độ', total ? Math.round(done / total * 100) + '%' : '–'], ['Nhiệm vụ', done + '/' + total], ['Buổi học', plan.stats.studyDays], ['Thời gian dự kiến', Math.round(plan.stats.plannedMinutes / 60 * 10) / 10 + ' giờ']].map(function (x) { return h('div', { class: 'card kpi' }, h('div', { class: 'small muted' }, x[0]), h('b', { class: 'big' }, String(x[1]))); })));
      if (late) root.appendChild(h('div', { class: 'alert warn row sp' }, h('span', null, 'Bạn còn ' + late + ' nhiệm vụ của các ngày đã qua chưa làm.'), h('button', { class: 'btn sm pri', type: 'button', onclick: regen }, 'Sắp xếp lại từ hôm nay')));
      function taskRow(d, t) {
        var id = 'tk' + d.date + t.id; var k = KIND[t.kind] || ['', ''];
        var cb = h('input', { type: 'checkbox', id: id, checked: t.done || null, 'aria-label': 'Đã xong: ' + t.name });
        cb.addEventListener('change', function () { App.post('/api/plan2/task', { taskId: t.id, date: d.date, done: cb.checked }).then(function () { t.done = cb.checked; row.classList.toggle('done', cb.checked); }).catch(function (e) { cb.checked = !cb.checked; App.toast(e.message, 'err'); }); });
        var go = t.lesson ? h('a', { class: 'btn sm', href: (t.kind === 'learn' ? '#/lesson/' : '#/practice/') + t.lesson }, 'Mở') : h('a', { class: 'btn sm', href: '#/assess' }, 'Mở');
        var row = h('div', { class: 'trow' + (t.done ? ' done' : '') }, cb, h('label', { for: id, class: 'tl' }, h('span', { class: 'tag ' + k[1] }, k[0]), ' ', h('b', null, t.name), h('div', { class: 'small muted' }, t.minutes + ' phút · ' + t.why)), go);
        return row;
      }
      var tdy = plan.days.filter(function (d) { return d.date === today; })[0];
      root.appendChild(h('h2', { style: { marginTop: '16px' } }, 'Hôm nay'));
      if (tdy) { var c = h('div', { class: 'card col' }); tdy.tasks.forEach(function (t) { c.appendChild(taskRow(tdy, t)); }); root.appendChild(c); } else root.appendChild(h('div', { class: 'card muted' }, 'Hôm nay không phải ngày học theo lịch của bạn (hoặc ngoài khoảng lộ trình).'));
      root.appendChild(h('h2', { style: { marginTop: '16px' } }, 'Lịch học'));
      var cal = h('div', { class: 'col' });
      plan.days.slice(0, 28).forEach(function (d) { var dd = d.date.split('-'); var det = h('details', { class: 'card', open: d.date === today || null, style: { padding: '4px 16px' } }, h('summary', { style: { fontWeight: 650 } }, DOW[d.weekday] + ' ' + dd[2] + '/' + dd[1], h('span', { class: 'small muted' }, ' · ' + d.minutes + '/' + (d.minutes + d.buffer) + ' phút' + (d.date < today ? ' · đã qua' : ''))), h('div', { class: 'col', style: { margin: '6px 0 10px' } })); d.tasks.forEach(function (t) { det.lastChild.appendChild(taskRow(d, t)); }); cal.appendChild(det); });
      root.appendChild(cal); if (plan.days.length > 28) root.appendChild(h('div', { class: 'small muted' }, 'Chỉ hiển thị 28 buổi đầu; lộ trình sẽ được tính lại khi bạn có kết quả mới.'));
      root.appendChild(h('h2', { style: { marginTop: '16px' } }, 'Mức độ thành thạo')); root.appendChild(masteryList(mastery));
      root.appendChild(h('p', { class: 'small muted' }, plan.basis + '. ' + plan.disclaimer));
      return root;
    });
  }, { auth: true });

  // ================= Đề chia sẻ =================
  var SH = { draft: ['Bản nháp', ''], pending: ['Chờ duyệt', 'warn'], approved: ['Đã công khai', 'ok'], rejected: ['Bị từ chối', 'bad'] };
  App.shareExamDialog = function (examId, name) {
    var title = h('input', { type: 'text', value: String(name || '').replace(/\s*\[đề chia sẻ #\d+\]/, ''), maxlength: 120 }), desc = h('textarea', { rows: 3, maxlength: 600, placeholder: 'Mô tả ngắn, nguồn tham khảo (nếu có)' });
    var gr = h('select', null, h('option', { value: '' }, 'Tự nhận từ đề'), [9, 10, 11, 12].map(function (x) { return h('option', { value: x }, 'Lớp ' + x); }));
    var cr = h('input', { type: 'text', maxlength: 200, placeholder: 'Ghi chú bản quyền: câu do hệ thống sinh / tự soạn' });
    var body = h('div', { class: 'col' }, App.field('Tiêu đề', title), App.field('Mô tả', desc), App.field('Lớp', gr), App.field('Ghi chú bản quyền', cr, 'Chỉ đăng nội dung bạn có quyền chia sẻ.'), h('p', { class: 'small muted' }, 'Đề sẽ ở trạng thái bản nháp. Chỉ khi bạn gửi duyệt và người kiểm duyệt chấp nhận, đề mới hiện công khai.'));
    App.modal('Đăng đề lên thư viện', body, [{ label: 'Hủy' }, { label: 'Tạo bản nháp', cls: 'pri', onclick: function (close) { App.post('/api/shared', { examId: examId, title: title.value, description: desc.value, grade: gr.value || undefined, copyrightNote: cr.value }).then(function (r) { close(); App.toast('Đã tạo bản nháp', 'ok'); App.go('#/shared/mine'); }).catch(function (e) { App.toast(e.message, 'err'); }); } }]);
  };
  function sharedCard(e, acts) {
    return h('div', { class: 'card col', style: { gap: '6px' } }, h('div', { class: 'row sp' }, h('b', null, e.title), h('span', { class: 'tag ' + (SH[e.status] || ['', ''])[1] }, (SH[e.status] || [e.status])[0] + ' · v' + e.version)),
      e.description ? h('div', { class: 'small' }, e.description) : null,
      tags([e.grade ? h('span', { class: 'tag' }, 'Lớp ' + e.grade) : null, h('span', { class: 'tag' }, e.questions + ' câu'), e.durationMin ? h('span', { class: 'tag' }, e.durationMin + ' phút') : null, e.difficulty ? h('span', { class: 'tag' }, 'Độ khó ' + e.difficulty + '/4') : null]),
      h('div', { class: 'small muted' }, 'Tác giả: ' + (e.owner || '—') + ' · Cập nhật ' + ago(e.updatedAt) + (e.copyrightNote ? ' · ' + e.copyrightNote : '')), e.reviewNote ? h('div', { class: 'small' }, 'Ghi chú kiểm duyệt: ' + e.reviewNote) : null, acts ? h('div', { class: 'row' }, acts) : null);
  }
  App.route('/shared', function () {
    var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Thư viện đề'), h('p', { class: 'muted' }, 'Chỉ gồm đề đã được kiểm duyệt trong dữ liệu của trình duyệt này.')), h('a', { class: 'btn', href: '#/shared/mine' }, 'Đề của tôi')));
    var q = h('input', { type: 'search', placeholder: 'Tìm theo tên/mô tả' }), gr = h('select', null, h('option', { value: '' }, 'Mọi lớp'), [9, 10, 11, 12].map(function (x) { return h('option', { value: x }, 'Lớp ' + x); }));
    var df = h('select', null, h('option', { value: '' }, 'Mọi độ khó'), [1, 2, 3, 4].map(function (x) { return h('option', { value: x }, 'Độ khó ' + x); })), md = h('select', null, h('option', { value: '' }, 'Mọi thời lượng'), [20, 45, 60, 90].map(function (x) { return h('option', { value: x }, '≤ ' + x + ' phút'); })), au = h('input', { type: 'text', placeholder: 'Người tạo' });
    root.appendChild(h('div', { class: 'card filters', style: { marginBottom: '14px' } }, App.field('Từ khóa', q), App.field('Lớp', gr), App.field('Độ khó', df), App.field('Thời lượng', md), App.field('Người tạo', au)));
    var out = h('div', { class: 'col' }); root.appendChild(out); var tk = 0;
    function run() {
      var my = ++tk, qs = new URLSearchParams(); [['q', q], ['grade', gr], ['difficulty', df], ['maxDuration', md], ['author', au]].forEach(function (x) { if (x[1].value.trim()) qs.set(x[0], x[1].value.trim()); });
      App.get('/api/shared?' + qs).then(function (r) {
        if (my !== tk) return; App.clear(out);
        if (!r.exams.length) { out.appendChild(App.empty('inbox', 'Chưa có đề công khai', 'Đề chỉ xuất hiện sau khi được kiểm duyệt. Bạn có thể tạo đề rồi đăng từ trang chi tiết đề.')); return; }
        r.exams.forEach(function (e) { out.appendChild(sharedCard(e, [
          h('button', { class: 'btn sm pri', type: 'button', onclick: function (ev) { App.btnBusy(ev.currentTarget, function () { return App.post('/api/shared/' + e.id + '/start', {}).then(function (x) { App.go('#/exam/' + x.examId); }).catch(function (er) { App.toast(er.message, 'err'); }); }); } }, 'Làm đề này'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { var t = h('textarea', { placeholder: 'Nội dung có vấn đề gì? (sai đáp án, vi phạm bản quyền…)', maxlength: 400 }); App.modal('Báo cáo đề', t, [{ label: 'Hủy' }, { label: 'Gửi', cls: 'pri', onclick: function (c) { App.post('/api/shared/' + e.id + '/report', { reason: t.value }).then(function () { c(); App.toast('Đã gửi báo cáo', 'ok'); }).catch(function (er) { App.toast(er.message, 'err'); }); } }]); } }, 'Báo cáo')])); });
        out.appendChild(h('div', { class: 'small muted' }, r.scope));
      }).catch(function (e) { if (my === tk) App.clear(out).appendChild(errBox(e, run)); });
    }
    var tm; [q, au].forEach(function (el) { el.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(run, 250); }); }); [gr, df, md].forEach(function (el) { el.addEventListener('change', run); });
    run(); return root;
  }, { auth: true });
  App.route('/shared/mine', function () {
    return App.get('/api/shared/mine').then(function (r) {
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Đề của tôi'), h('p', { class: 'muted' }, 'Bản nháp → kiểm tra → gửi duyệt → công khai khi được duyệt.')), h('a', { class: 'btn', href: '#/shared' }, 'Thư viện')));
      if (!r.exams.length) { root.appendChild(App.empty('file', 'Chưa có bản nháp', 'Mở một đề của bạn rồi chọn "Đăng lên thư viện".', h('a', { class: 'btn pri', href: '#/exams' }, 'Đề của tôi'))); return root; }
      function act(label, path, body, cls) { return function (e) { return App.btnBusy(e.currentTarget, function () { return App.post(path, body || {}).then(function (x) { if (x && x.problems && x.problems.length) App.modal('Cần sửa trước khi gửi', ul(x.problems), [{ label: 'Đóng' }]); else App.toast('Xong', 'ok'); App.render(); }).catch(function (er) { if (er.problems) App.modal('Chưa đạt kiểm tra', ul(er.problems), [{ label: 'Đóng' }]); else App.toast(er.message, 'err'); }); }); }; }
      r.exams.forEach(function (e) {
        var a = [];
        if (e.status === 'draft' || e.status === 'rejected') { a.push(h('button', { class: 'btn sm', type: 'button', onclick: act('', '/api/shared/' + e.id + '/check') }, 'Kiểm tra')); a.push(h('button', { class: 'btn sm pri', type: 'button', onclick: act('', '/api/shared/' + e.id + '/submit') }, 'Gửi duyệt')); a.push(h('button', { class: 'btn sm', type: 'button', onclick: function () { var t = h('input', { type: 'text', value: e.title }), d = h('textarea', { rows: 3 }, e.description || ''); App.modal('Sửa thông tin đề', h('div', { class: 'col' }, App.field('Tiêu đề', t), App.field('Mô tả', d)), [{ label: 'Hủy' }, { label: 'Lưu', cls: 'pri', onclick: function (c) { App.post('/api/shared/' + e.id + '/update', { title: t.value, description: d.value, note: 'sửa thông tin' }).then(function () { c(); App.render(); }).catch(function (er) { App.toast(er.message, 'err'); }); } }]); } }, 'Sửa')); }
        if (e.status === 'pending' || e.status === 'approved') a.push(h('button', { class: 'btn sm', type: 'button', onclick: act('', '/api/shared/' + e.id + '/withdraw') }, e.status === 'approved' ? 'Gỡ về bản nháp' : 'Rút lại'));
        if (e.status === 'approved') a.push(h('button', { class: 'btn sm', type: 'button', onclick: function () { App.post('/api/shared/' + e.id + '/update', { note: 'cập nhật phiên bản mới' }).then(function () { App.toast('Đã chuyển về bản nháp v' + (e.version + 1) + '; cần gửi duyệt lại', 'ok'); App.render(); }).catch(function (er) { App.toast(er.message, 'err'); }); } }, 'Cập nhật (gửi duyệt lại)'));
        root.appendChild(sharedCard(e, a));
      });
      return root;
    });
  }, { auth: true });

  // ================= Giám sát phiên thi =================
  var RULES = ['Bài thi được làm ở chế độ toàn màn hình khi trình duyệt cho phép.', 'Hệ thống ghi lại các sự kiện: thoát toàn màn hình, chuyển tab/ẩn trang, tải lại trang, mất/có lại kết nối, tạm dừng/tiếp tục, bắt đầu/kết thúc.', 'Mỗi sự kiện chỉ là DỮ LIỆU THAM KHẢO. Không có kết luận gian lận tự động; người có quyền sẽ xem xét cùng ngữ cảnh (mất mạng, sự cố kỹ thuật…).', 'Bài làm được tự động lưu; nếu mất kết nối bạn có thể mở lại bài đang làm.', 'Trình duyệt không cho website khóa thiết bị: bạn vẫn có thể thoát toàn màn hình hay đổi ứng dụng — hệ thống chỉ ghi nhận, không ngăn được.', 'Nhật ký lưu cùng dữ liệu học trong trình duyệt này (bản tĩnh) và chỉ bạn/quản trị của bản cài này xem được.'];
  var P = { s: null, q: [], seq: 0, warn: 0 };
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function reqFs() { var el = document.documentElement; var f = el.requestFullscreen || el.webkitRequestFullscreen; if (!f) return Promise.resolve(false); try { var r = f.call(el); return Promise.resolve(r).then(function () { return true; }, function () { return false; }); } catch (_) { return Promise.resolve(false); } }
  function flush() {
    if (!P.s || P.flushing || !P.q.length) return; P.flushing = true; var ev = P.q[0];
    App.post('/api/proctor/event', { sessionId: P.s, type: ev.type, meta: ev.meta, clientAt: ev.at }).then(function (r) {
      P.q.shift(); P.flushing = false; if (ev.warnable && r) { var left = r.maxWarnings - r.warnings; App.toast('Đã ghi nhận sự kiện (' + r.warnings + ' cảnh báo). Đây chỉ là nhật ký, không phải kết luận gian lận.' + (r.overLimit ? ' Số cảnh báo đã vượt ngưỡng quy chế: người kiểm duyệt có thể xem lại.' : ''), 'err'); }
      flush();
    }).catch(function (e) { P.flushing = false; if (e.status === 409 || e.status === 404) P.q.length = 0; else setTimeout(flush, 4000); });
  }
  function ev(type, meta, warnable) { if (!P.s) return; P.q.push({ type: type, meta: meta || {}, at: Date.now(), warnable: !!warnable }); flush(); }
  function banner(show) {
    var b = document.getElementById('pr-banner');
    if (!show) { if (b) b.remove(); return; }
    if (b) return;
    b = h('div', { id: 'pr-banner', class: 'prban', role: 'alert' }, h('span', null, 'Bạn đã thoát toàn màn hình. Sự kiện này được ghi vào nhật ký (không tự kết luận gian lận).'), h('button', { class: 'btn sm pri', type: 'button', onclick: function () { reqFs(); } }, 'Vào lại toàn màn hình'));
    document.body.appendChild(b);
  }
  // ---- Camera tư thế (TÙY CHỌN, tích hợp từ alert2.0): chạy ngay trên máy học sinh, không ghi hình, không gửi ảnh đi đâu cả.
  var CAM = { mon: null, box: null };
  function camSupported() { return !!(window.MTPose && window.MTPose.supported()); }
  function camStop(why) {
    if (CAM.mon) { try { CAM.mon.stop(why || 'user'); } catch (_) {} CAM.mon = null; }
    if (CAM.box) { CAM.box.remove(); CAM.box = null; }
  }
  /** Gọi TRONG thao tác bấm nút (Safari/iOS yêu cầu). Trả về Promise<{ok, reason}>. */
  function camBegin(examCtx) {
    camStop('restart');
    var video = h('video', { class: 'prcam-v', 'aria-label': 'Hình xem trước camera của bạn — không được ghi lại' });
    var lbl = h('span', { class: 'prcam-l' }, 'Đang mở…');
    var off = h('button', { class: 'btn sm', type: 'button', onclick: function () { if (CAM.mon) { ev('camera_stop', { why: 'user' }); camStop('user'); App.toast('Đã tắt camera. Việc tắt được ghi vào nhật ký.', 'ok'); } } }, 'Tắt');
    var box = h('div', { class: 'prcam', role: 'status' }, video, h('div', { class: 'prcam-bar' }, h('span', { class: 'prcam-dot', 'aria-hidden': 'true' }), lbl, off));
    document.body.appendChild(box); CAM.box = box;
    CAM.mon = window.MTPose.createMonitor({
      onEvent: function (t, m) {
        ev(t, m);
        // Thấy điện thoại trong lúc thi nghiêm túc -> tự động chụp bằng chứng & báo cáo thẳng về Nhà trường + Giáo viên
        if (t === 'pose_phone' && window.MTProctorOrg && MTProctorOrg.state && MTProctorOrg.state.schools && MTProctorOrg.state.schools.length) {
          MTProctorOrg.reportViolation({
            sourceEl: video,
            phones: (m && m.phones) || [],
            reasons: ['sử dụng điện thoại'],
            violationLabel: 'Phát hiện điện thoại trong bài thi nghiêm túc',
            examTitle: (examCtx && examCtx.exam && examCtx.exam.name) || 'Bài thi có giám sát'
          }).catch(function () {});
        }
      },
      onStatus: function (st) { box.setAttribute('data-s', st); lbl.textContent = st === 'running' ? 'Camera' : st === 'loading' ? 'Đang mở' : st === 'error' ? 'Lỗi' : 'Tắt'; if (st === 'running') lbl.appendChild(h('span', { class: 'prcam-x' }, ' bật · AI chống điện thoại')); box.title = 'Camera giám sát tư thế & phát hiện điện thoại trực tiếp.'; }
    });
    return CAM.mon.start(video);
  }
  var CAM_MSG = { denied: 'Bạn chưa cho phép dùng camera nên camera không bật. Bài thi vẫn tiếp tục; việc này được ghi vào nhật ký.', camera: 'Không mở được camera (đang bị ứng dụng khác dùng hoặc không có camera). Bài thi vẫn tiếp tục.', model: 'Không tải được bộ nhận diện tư thế (kiểm tra mạng). Bài thi vẫn tiếp tục, không có giám sát camera.', unsupported: 'Trình duyệt này không hỗ trợ camera. Bài thi vẫn tiếp tục.' };

  var hooks = [];
  function attach(attemptId) {
    function onVis() { if (document.hidden) ev('tab_hidden', {}, true); else ev('tab_visible'); }
    function onFs() { if (fsEl()) { ev('fullscreen_enter'); banner(false); } else { ev('fullscreen_exit', {}, true); banner(true); } }
    function onOff() { ev('offline'); } function onOn() { ev('online'); flush(); }
    function onCopy() { ev('copy_attempt'); }
    document.addEventListener('visibilitychange', onVis); document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs); window.addEventListener('offline', onOff); window.addEventListener('online', onOn); document.addEventListener('copy', onCopy);
    try { sessionStorage.setItem('mt_pr_' + attemptId, '1'); } catch (_) {}
    App.onLeave(function () {
      document.removeEventListener('visibilitychange', onVis); document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); window.removeEventListener('offline', onOff); window.removeEventListener('online', onOn); document.removeEventListener('copy', onCopy);
      banner(false); camStop('leave'); var finished = location.hash.indexOf('#/result/') === 0; var sid = P.s;
      if (sid) { P.q.push({ type: finished ? 'session_end' : 'pause', meta: {}, at: Date.now() }); flush(); if (finished) setTimeout(function () { P.s = null; }, 1500); else setTimeout(function () { P.s = null; }, 1500); }
      if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (_) {} }
    });
  }
  /** Màn hình quy chế → bắt đầu phiên giám sát → dựng bài thi. `build(d)` trả về DOM của bài thi. */
  App.proctorGate = function (d, build) {
    if (window.MTMusic && window.MTMusic.setExamMode) window.MTMusic.setExamMode('strict');
    var attemptId = d.attempt.id, gateAt = Date.now(), fsOk = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen), reloaded = false;
    try { reloaded = sessionStorage.getItem('mt_pr_' + attemptId) === '1'; } catch (_) {}
    var camChk = camSupported() ? h('input', { type: 'checkbox', id: 'prcam-chk' }) : null;
    var camBlock = camChk ? h('div', { class: 'card col', style: { gap: '6px' } }, h('b', null, 'Camera hỗ trợ giám sát (tùy chọn)'),
      h('div', { class: 'small muted' }, 'Camera chạy ngay trên máy bạn để nhận ra việc quay ra sau, liếc sang bên hoặc cúi thấp kéo dài. Hình ảnh KHÔNG được ghi hình, lưu hay gửi đi; nhật ký chỉ ghi tên sự kiện và thời điểm. Nhận diện có thể nhầm (ánh sáng, góc đặt máy) nên chỉ là gợi ý để người có quyền xem xét, không phải kết luận gian lận. Bạn có thể tắt camera bất cứ lúc nào (việc tắt được ghi lại).'),
      h('label', { class: 'row', for: 'prcam-chk', style: { flexWrap: 'nowrap' } }, camChk, h('span', { style: { flex: '1', minWidth: '0' } }, 'Tôi đồng ý bật camera trong lúc thi.'))) : null;
    var chk = h('input', { type: 'checkbox', id: 'prc' }); var go = h('button', { class: 'btn pri lg', type: 'button', disabled: true }, App.icon('play'), reloaded ? 'Tiếp tục làm bài' : 'Tôi đã hiểu, vào thi');
    chk.addEventListener('change', function () { go.disabled = !chk.checked; });
    var box = h('div', { class: 'reading card col' }, h('h1', null, 'Quy chế thi có giám sát'), h('p', { class: 'muted' }, d.exam.name),
      ul(RULES), camBlock, fsOk ? null : h('div', { class: 'alert warn' }, 'Trình duyệt/thiết bị này không hỗ trợ toàn màn hình (thường gặp trên iPhone). Bạn vẫn thi được; hệ thống chỉ ghi nhận các sự kiện khác.'),
      reloaded ? h('div', { class: 'alert' }, 'Phiên này đã được mở trước đó (tải lại trang hoặc quay lại). Việc mở lại sẽ được ghi vào nhật ký.') : null,
      h('label', { class: 'row', for: 'prc' }, chk, h('span', null, 'Tôi đã đọc và đồng ý với quy chế trên.')), go,
      h('a', { class: 'small', href: '#/exam/' + d.attempt.examId }, 'Chưa sẵn sàng? Quay lại trang đề thi.'));
    go.addEventListener('click', function () {
      var fsP = reqFs(); // phải gọi ngay trong thao tác bấm để trình duyệt cho phép
      var camP = camChk && camChk.checked ? camBegin(d) : null; // cũng phải gọi ngay trong thao tác bấm
      App.btnBusy(go, function () { return App.post('/api/proctor/start', { attemptId: attemptId, consent: true }); }).then(function (r) {
        if (!reloaded && d.attempt && d.attempt.deadline) d.attempt.deadline += Math.max(0, Date.now() - gateAt);
        P.s = r.sessionId; P.q = []; attach(attemptId); if (reloaded) ev('reload', {}, true);
        if (camP) camP.then(function (res) {
          if (res.ok) ev('camera_start', { consent: true });
          else { ev(res.reason === 'denied' ? 'camera_denied' : 'camera_error', { reason: res.reason, name: res.name || '' }); camStop(res.reason); App.toast(CAM_MSG[res.reason] || CAM_MSG.camera, 'err'); }
        });
        return fsP.then(function (ok) { if (!ok && fsOk) App.toast('Không vào được toàn màn hình; bài thi vẫn tiếp tục.', 'err'); var m = document.getElementById('main'); App.clear(m).appendChild(build(d)); });
      }).catch(function (e) { camStop('error'); App.toast(e.message, 'err'); });
    });
    return box;
  };
  App.proctorSummaryCard = function (attemptId) {
    return App.get('/api/proctor/attempt/' + attemptId).then(function (r) {
      var s = r.session || (r.events ? r : null); if (!s || !s.events) return null;
      var c = h('div', { class: 'card col' }, h('h3', null, 'Nhật ký phiên thi'), h('div', { class: 'small muted' }, s.interpretation));
      c.appendChild(tags(Object.keys(s.counts).map(function (k) { return h('span', { class: 'tag' }, TYPE_VN[k] + ': ' + s.counts[k]); })));
      c.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['#', 'Thời điểm', 'Sự kiện'].map(function (x) { return h('th', null, x); }))), h('tbody', null, s.events.map(function (e) { return h('tr', null, h('td', null, e.seq), h('td', null, new Date(e.at).toLocaleTimeString('vi-VN')), h('td', null, TYPE_VN[e.type] || e.type)); })))));
      if (!s.chainIntact) c.appendChild(h('div', { class: 'alert bad' }, 'Chuỗi kiểm tra toàn vẹn của nhật ký không khớp (dữ liệu có thể đã bị sửa).'));
      return c;
    }).catch(function () { return null; });
  };
  var TYPE_VN = { session_start: 'Bắt đầu phiên', session_end: 'Kết thúc phiên', consent: 'Đồng ý quy chế', fullscreen_enter: 'Vào toàn màn hình', fullscreen_exit: 'Thoát toàn màn hình', tab_hidden: 'Ẩn trang/chuyển tab', tab_visible: 'Quay lại trang', reload: 'Tải lại trang', offline: 'Mất kết nối', online: 'Có lại kết nối', pause: 'Tạm dừng (rời trang)', resume: 'Tiếp tục', autosave_failed: 'Lưu tự động lỗi', copy_attempt: 'Thao tác sao chép',
    camera_start: 'Bật camera (đã đồng ý)', camera_stop: 'Tắt camera', camera_denied: 'Không được cấp quyền camera', camera_error: 'Camera/bộ nhận diện lỗi', pose_glance: 'Camera: liếc sang bên kéo dài', pose_bow: 'Camera: cúi thấp kéo dài', pose_turn_back: 'Camera: không thấy mặt (quay ra sau)', pose_phone: 'Camera: PHÁT HIỆN ĐIỆN THOẠI (đã báo về trường)' };

  // ================= Casio: nhãn xác minh + chuỗi menu (chỉ phần đã đối chiếu tài liệu) =================
  // Chỉ gồm NHÃN TRÊN MÀN HÌNH đọc được trong tài liệu chính thức fx-580VN X (xem REFERENCE-AUDIT.md). KHÔNG phải chuỗi phím vật lý.
  var CASIO_PATHS = {
    'casio-quadratic': { fx580vnx: ['Equation/Func', 'Polynomial', 'Chọn bậc 2', 'Nhập hệ số a, b, c', 'Giải'] },
    'casio-system2': { fx580vnx: ['Equation/Func', 'Simul Equation', 'Chọn số ẩn', 'Nhập các hệ số', 'Giải'] },
    'casio-stats-1var': { fx580vnx: ['Statistics', '1-Variable', 'Nhập dữ liệu (cột Freq nếu cần)', 'Statistics Calc', 'Variable: x̄ / σx / sx', 'Min/Max: Q1, Med, Q3'] }
  };
  App.casioStatusTag = function (g, model) {
    var has = CASIO_PATHS[g.code] && CASIO_PATHS[g.code][model];
    var checked = g.verification_status === 'doc_checked' || g.verification_status === 'verified';
    var label = has ? 'Đối chiếu tài liệu chính thức (cấp menu)' : checked ? 'Tham chiếu tài liệu Casio — chưa đối chiếu lại từng bước' : 'Chưa kiểm chứng';
    return h('span', { style: { display: 'inline-flex', gap: '6px', flexWrap: 'wrap' } }, h('span', { class: 'tag ' + (has ? 'acc' : 'warn'), style: { whiteSpace: 'normal' }, title: 'Mức độ xác minh của hướng dẫn' }, label), h('span', { class: 'tag warn', title: 'Chưa có bằng chứng thử trên máy Casio thật' }, 'Chưa thử trên máy thật'));
  };
  App.casioPathChips = function (code, model) {
    var p = CASIO_PATHS[code] && CASIO_PATHS[code][model]; if (!p) return null;
    var wrap = h('div', { class: 'kseq', 'aria-label': 'Chuỗi thao tác trên màn hình' });
    p.forEach(function (s, i) { if (i) wrap.appendChild(h('span', { class: 'karrow', 'aria-hidden': 'true' }, '→')); wrap.appendChild(h('span', { class: 'kchip' }, s)); });
    return h('div', { class: 'col', style: { gap: '4px' } }, h('b', null, 'Chuỗi thao tác (theo nhãn trên màn hình):'), wrap, h('div', { class: 'small muted' }, 'Mỗi ô là một mục hiển thị trên màn hình máy, KHÔNG phải tên phím vật lý (văn bản tài liệu đã đọc không kèm biểu tượng phím). Hãy đối chiếu bố cục phím với sách hướng dẫn đi kèm máy.'));
  };

  // ================= Quản trị bổ sung =================
  function table(heads, rows) { return h('div', { class: 'tbl-wrap' }, h('table', { class: 't' }, h('thead', null, h('tr', null, heads.map(function (x) { return h('th', null, x); }))), h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', null, c); })); })))); }
  App.extAdmin = [
    ['review', 'Duyệt đề & báo cáo', function () {
      return App.get('/api/shared/queue').then(function (r) {
        var root = h('div', { class: 'col' }); root.appendChild(h('h3', null, 'Đề chờ duyệt (' + r.exams.length + ')'));
        if (!r.exams.length) root.appendChild(h('div', { class: 'muted' }, 'Không có đề nào chờ duyệt.'));
        r.exams.forEach(function (e) { var note = h('input', { type: 'text', placeholder: 'Ghi chú (bắt buộc khi từ chối)', maxlength: 400 }); function dec(d) { return function (ev) { if (d === 'rejected' && !note.value.trim()) { App.toast('Hãy ghi lý do từ chối.', 'err'); return; } App.btnBusy(ev.currentTarget, function () { return App.post('/api/shared/' + e.id + '/review', { decision: d, note: note.value }).then(function () { App.toast('Đã ' + (d === 'approved' ? 'duyệt' : 'từ chối'), 'ok'); App.render(); }).catch(function (er) { App.toast(er.message, 'err'); }); }); }; }
          root.appendChild(sharedCard(e, [note, h('button', { class: 'btn sm pri', type: 'button', onclick: dec('approved') }, 'Duyệt'), h('button', { class: 'btn sm bad', type: 'button', onclick: dec('rejected') }, 'Từ chối')])); });
        root.appendChild(h('h3', { style: { marginTop: '14px' } }, 'Báo cáo nội dung đang mở (' + r.reports.length + ')'));
        if (r.reports.length) root.appendChild(table(['#', 'Đối tượng', 'Lý do', 'Lúc', ''], r.reports.map(function (x) { return [x.id, x.target_kind + ' ' + x.target_id, x.reason || '', ago(x.created_at), h('span', { class: 'row' }, [['resolved', 'Đã xử lý'], ['dismissed', 'Bỏ qua']].map(function (s) { return h('button', { class: 'btn sm', type: 'button', onclick: function () { App.post('/api/admin/reports/content/' + x.id, { status: s[0] }).then(function () { App.render(); }); } }, s[1]); }))]; })));
        return root;
      });
    }],
    ['formulas', 'Kho công thức', function () {
      return App.get('/api/formulas').then(function (r) {
        var root = h('div', { class: 'col' }, h('div', { class: 'alert' }, 'Chỉ nâng lên "Giáo viên đã rà soát" khi có người thật đã đối chiếu SGK. Hệ thống không tự đặt trạng thái này.'));
        root.appendChild(table(['Công thức', 'Lớp', 'Trạng thái'], r.formulas.map(function (f) { var sel = h('select', { 'aria-label': 'Trạng thái ' + f.title }, Object.keys(ST).map(function (k) { return h('option', { value: k, selected: k === f.verification_status || null }, ST[k][0]); })); sel.addEventListener('change', function () { App.post('/api/admin/formulas/' + f.id + '/status', { status: sel.value }).then(function () { App.toast('Đã cập nhật', 'ok'); }).catch(function (e) { App.toast(e.message, 'err'); }); }); return [h('a', { href: '#/formula/' + f.id }, f.title), f.grade, sel]; })));
        return root;
      });
    }],
    ['quality', 'Chất lượng ngân hàng', function () {
      return App.get('/api/admin/quality').then(function (q) {
        var root = h('div', { class: 'col' });
        root.appendChild(h('div', { class: 'grid g4' }, [['Tổng câu', q.total], ['Nhóm trùng đề bài', q.duplicateGroups.length], ['Thiếu đáp án', q.missingAnswer.length], ['Thiếu lời giải', q.withoutSolution], ['Chưa gắn bài học', q.withoutLesson], ['AI chờ kiểm duyệt', q.aiPendingReview]].map(function (x) { return h('div', { class: 'card kpi' }, h('div', { class: 'small muted' }, x[0]), h('b', { class: 'big' }, String(x[1]))); })));
        root.appendChild(h('div', { class: 'alert' }, q.note));
        root.appendChild(table(['Kiểm chứng', 'Số câu'], q.byVerification.map(function (x) { return [x.s || '—', x.n]; }))); root.appendChild(table(['Kiểm duyệt', 'Số câu'], q.byModeration.map(function (x) { return [x.m || '—', x.n]; }))); root.appendChild(table(['Nguồn', 'Số câu'], q.byOrigin.map(function (x) { return [x.o || '—', x.n]; })));
        if (q.lessonsWithoutApprovedQuestions.length) root.appendChild(h('div', { class: 'alert warn' }, 'Bài chưa có câu đã duyệt: ' + q.lessonsWithoutApprovedQuestions.join(', ')));
        if (q.duplicateGroups.length) root.appendChild(table(['Mã băm đề bài', 'Số bản', 'Câu nhỏ nhất'], q.duplicateGroups.map(function (x) { return [x.h, x.n, x.minid]; })));
        return root;
      });
    }],
    ['proctor', 'Nhật ký thi', function () {
      return App.get('/api/admin/proctor').then(function (r) {
        var root = h('div', { class: 'col' }, h('div', { class: 'alert' }, 'Chỉ là thống kê sự kiện trình duyệt. Không tự kết luận gian lận; hãy xem kèm ngữ cảnh.'));
        if (!r.sessions.length) { root.appendChild(h('div', { class: 'muted' }, 'Chưa có phiên thi có giám sát.')); return root; }
        root.appendChild(table(['Phiên', 'Lượt thi', 'Bắt đầu', 'Cảnh báo', ''], r.sessions.map(function (s) { return [s.id, s.attemptId, ago(s.startedAt), s.warnings, h('button', { class: 'btn sm', type: 'button', onclick: function () { App.get('/api/proctor/attempt/' + s.attemptId).then(function (x) { var se = x.session || x; App.modal('Phiên #' + s.id, h('div', { class: 'col' }, h('div', { class: 'small muted' }, se.interpretation), table(['#', 'Lúc', 'Sự kiện', 'Xử lý'], se.events.map(function (e) { var sel = h('select', { 'aria-label': 'Xử lý sự kiện ' + e.seq }, [['logged', 'Chưa xem'], ['reviewed_ok', 'Đã xem: bình thường'], ['reviewed_concern', 'Đã xem: cần lưu ý']].map(function (o) { return h('option', { value: o[0], selected: o[0] === e.status || null }, o[1]); })); sel.addEventListener('change', function () { App.post('/api/admin/proctor/event/' + s.id + '/' + e.seq, { status: sel.value }).then(function () { App.toast('Đã lưu', 'ok'); }); }); return [e.seq, new Date(e.at).toLocaleTimeString('vi-VN'), TYPE_VN[e.type] || e.type, sel]; })), se.chainIntact ? null : h('div', { class: 'alert bad' }, 'Chuỗi toàn vẹn không khớp.')), [{ label: 'Đóng' }]); }); } }, 'Xem')]; })));
        return root;
      });
    }],
    ['roles', 'Vai trò', function () {
      return App.get('/api/admin/roles').then(function (r) {
        var root = h('div', { class: 'col' }, h('div', { class: 'alert warn' }, r.note || ''));
        root.appendChild(table(['Người dùng', 'Vai trò gốc', 'Vai trò thêm'], r.users.map(function (u) { return [u.name + ' (' + u.email + ')', u.role, h('span', { class: 'row' }, ['contributor', 'moderator'].map(function (role) { var on = u.extraRoles.indexOf(role) >= 0; var id = 'rl' + u.id + role; var cb = h('input', { type: 'checkbox', id: id, checked: on || null }); cb.addEventListener('change', function () { App.post('/api/admin/roles', { userId: u.id, role: role, on: cb.checked }).then(function () { App.toast('Đã cập nhật', 'ok'); }).catch(function (e) { cb.checked = !cb.checked; App.toast(e.message, 'err'); }); }); return h('label', { class: 'row', for: id }, cb, role); }))]; })));
        return root;
      });
    }],
    ['audit', 'Nhật ký quản trị', function () {
      return App.get('/api/admin/audit').then(function (r) { return r.entries.length ? table(['Lúc', 'Người', 'Hành động', 'Đối tượng', 'Chi tiết'], r.entries.map(function (e) { return [ago(e.at), e.userId, e.action, e.target || '', JSON.stringify(e.detail)]; })) : h('div', { class: 'muted' }, 'Chưa có hoạt động quản trị nào được ghi.'); });
    }],
    ['video', 'Phân tích video', function () {
      // Dùng chung giao diện với công cụ "Phát hiện gian lận thi cử" (js/v-cheat.js).
      return Promise.resolve(window.MTCheatUI ? window.MTCheatUI.videoPanel() : h('div', { class: 'alert bad' }, 'Chưa nạp được công cụ phân tích video.'));
    }]
  ];
})();
