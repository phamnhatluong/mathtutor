(function () {
  'use strict';
  var h = App.h;

  function matrixTable(m) {
    var t = h('table', { class: 't matrix' }, h('thead', null, h('tr', null, h('th', null, 'Bài / chủ đề'), [1, 2, 3, 4].map(function (l) { return h('th', null, App.LEVELS[l]); }), h('th', null, 'Tổng'))));
    var tb = h('tbody'); m.rows.forEach(function (r) { tb.appendChild(h('tr', null, h('td', null, r.name), [1, 2, 3, 4].map(function (l) { return h('td', null, r.cells[l] || '·'); }), h('td', null, h('b', null, r.total)))); });
    tb.appendChild(h('tr', null, h('th', null, 'Tổng'), [1, 2, 3, 4].map(function (l) { return h('th', null, m.levelTotals[l]); }), h('th', null, m.total)));
    t.appendChild(tb);
    var box = h('div', null, h('div', { class: 'tbl-wrap' }, t));
    var types = Object.keys(m.typeTotals || {}).map(function (k) { return App.TYPES[k] + ': ' + m.typeTotals[k]; }).join(' · ');
    box.appendChild(h('p', { class: 'small muted' }, types));
    (m.shortfalls || []).forEach(function (s) { box.appendChild(h('div', { class: 'alert warn' }, 'Thiếu ' + s.missing + ' câu ' + App.TYPES[s.type] + ': ' + s.reason)); });
    (m.relaxed || []).forEach(function (s) { box.appendChild(h('div', { class: 'alert warn' }, s.note)); });
    return box;
  }
  App.matrixTable = matrixTable;

  App.rememberExplain = function (examId, v) { try { var o = JSON.parse(localStorage.getItem('explainWrong') || '{}'); o[examId] = v; localStorage.setItem('explainWrong', JSON.stringify(o)); } catch (_) {} };
  App.wantsExplain = function (examId) { try { return !!JSON.parse(localStorage.getItem('explainWrong') || '{}')[examId]; } catch (_) { return false; } };

  /** Hộp xác nhận cấu hình do hệ thống/AI phân tích. */
  App.confirmExam = function (parsed) {
    var cfg = parsed.config; var body = h('div', { class: 'col' });
    body.appendChild(h('div', { class: 'alert' }, parsed.notes.map(function (n) { return h('div', null, '• ' + n); })));
    (parsed.unmatched || []).forEach(function (u) { body.appendChild(h('div', { class: 'alert warn' }, u)); });
    var prev = h('div', null, App.loading(1)); body.appendChild(prev);
    App.post('/api/exams/preview', { config: cfg }).then(function (r) { App.clear(prev).appendChild(matrixTable(r.matrix)); }).catch(function (e) { App.clear(prev).appendChild(App.errorBox(e)); });
    body.appendChild(h('p', { class: 'small muted' }, 'Thời gian: ' + cfg.durationMin + ' phút · Chế độ: ' + (cfg.mode === 'strict' ? 'thi nghiêm túc' : 'luyện tập') + '. Phương pháp phân tích: ' + (parsed.method === 'rules' ? 'từ khóa' : parsed.method) + '.'));
    App.modal('Xác nhận cấu hình đề', body, [
      { label: 'Chỉnh sửa chi tiết', onclick: function (close) { close(); App.draft = { config: cfg, explainWrong: parsed.explainWrong }; App.go('#/exams/new'); } },
      { label: 'Hủy' },
      { label: 'Xác nhận và tạo đề', cls: 'pri', onclick: function (close) { App.post('/api/exams', { config: cfg }).then(function (r) { if (parsed.explainWrong) App.rememberExplain(r.id, true); close(); App.toast('Đã tạo đề', 'ok'); App.go('#/exam/' + r.id); }).catch(function (e) { App.toast(e.message, 'err'); }); } },
    ]);
  };

  // ---------- Danh sách đề ----------
  App.route('/exams', function (p, q) {
    var CM = window.MTCustomMaterials;
    var repo = window.MTPlatform && window.MTPlatform.materialsRepo;
    var learner = window.MTPlatform && window.MTPlatform.currentLearner ? window.MTPlatform.currentLearner() : { uid: 'guest_local' };
    var signedIn = !!App.state.user;
    return Promise.all([
      signedIn ? App.get('/api/exams').catch(function () { return { exams: [] }; }) : Promise.resolve({ exams: [] }),
      App.get('/api/templates'),
      signedIn ? App.get('/api/materials/official-nguyendu').catch(function () { return null; }) : Promise.resolve(null),
      (signedIn && repo) ? repo.listExams(learner.uid, { scope: 'own', includeOfficial: false }).catch(function () { return []; }) : Promise.resolve([]),
      repo ? repo.listExams(learner.uid, { scope: 'public', excludeOfficial: true }).catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (r) {
      var exams = r[0].exams || [];
      var offNd = r[2] && r[2].exam;
      var ownCloudExams = r[3] || [];
      var publicCloudExams = r[4] || [];
      if (signedIn && offNd && repo) { repo.syncOfficialNguyenDuExam(learner.uid, offNd).catch(function () {}); }

      function guardExamAuth(ev, nextHash, msg) {
        if (App.state.user) return true;
        if (ev) ev.preventDefault();
        return App.requireAuth(msg || 'Hãy đăng nhập hoặc đăng ký tài khoản để làm đề thi, bấm giờ thi thật và lưu điểm số.', nextHash);
      }

      var root = h('div');
      if (!signedIn && App.authNoticeBanner) {
        root.appendChild(App.authNoticeBanner('Bạn đang xem giao diện Danh sách đề thi. Đăng nhập hoặc đăng ký để bắt đầu làm bài, tạo đề tự chọn và lưu điểm.', '/exams'));
      }
      root.appendChild(h('div', { class: 'page-head' },
        h('h1', null, 'Kho đề thi thử'),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('a', { class: 'btn pri', href: '#/exams/new', onclick: function (ev) { guardExamAuth(ev, '/exams/new', 'Đăng nhập hoặc đăng ký để tạo đề thi tự chọn theo ma trận.'); } }, App.icon('plus'), 'Tạo đề thi thử'),
          h('a', { class: 'btn', href: '#/materials?tab=upload_exam', onclick: function (ev) { guardExamAuth(ev, '/materials?tab=upload_exam', 'Đăng nhập hoặc đăng ký để đăng tải đề thi lên kho đề.'); } }, App.icon('upload'), 'Tải đề lên'),
          h('a', { class: 'btn po-exam-cta', href: '#/cheat' }, App.icon('shield'), 'Giám sát gian lận AI')
        )
      ));

      var tabKey = (q && q.tab) || 'templates';
      var tabPanels = { templates: h('div'), mine: h('div'), community: h('div') };
      function showExamTab(k) {
        tabKey = tabPanels[k] ? k : 'templates';
        Object.keys(tabPanels).forEach(function (key) { tabPanels[key].hidden = key !== tabKey; });
      }
      var tabItems = [
        { id: 'templates', label: 'Đề mẫu THPT' },
        { id: 'mine', label: 'Đề của tôi (' + (exams.length + ownCloudExams.filter(function (ce) { return ce.sourceType !== 'official_school_exam' && !exams.some(function (se) { return se.cloudExamId === ce.id; }); }).length) + ')' },
        { id: 'community', label: 'Đề cộng đồng (' + publicCloudExams.length + ')' }
      ];
      var examSeg = App.seg(tabItems.map(function (it) { return [it.id, it.label]; }), tabKey, showExamTab, 'Nhóm đề thi');
      examSeg.style.marginBottom = '14px';
      root.appendChild(examSeg);

      // Panel 1: Mẫu đề thi thử
      var g = h('div', { class: 'grid g3 stag', style: { marginTop: '14px' } });
      r[1].templates.forEach(function (t) {
        g.appendChild(h('div', { class: 'card col' }, h('b', null, t.name), h('div', { class: 'small muted' }, t.note || ''), h('div', { class: 'row' }, h('span', { class: 'tag' }, t.config.durationMin + ' phút'), h('span', { class: 'tag' }, t.config.mode === 'strict' ? 'Nghiêm túc' : 'Luyện tập')),
          h('a', { class: 'btn sm pri', href: '#/exams/new?template=' + t.code, onclick: function (ev) { guardExamAuth(ev, '/exams/new?template=' + t.code, 'Đăng nhập hoặc đăng ký để tạo và làm đề theo mẫu "' + t.name + '".'); } }, 'Dùng mẫu này')));
      });
      tabPanels.templates.appendChild(g);
      root.appendChild(tabPanels.templates);

      // Panel 3: Đề cộng đồng
      if (publicCloudExams.length && window.MTMaterialsUI) {
        var pg = h('div', { class: 'grid g3', style: { marginTop: '14px' } });
        publicCloudExams.slice(0, 9).forEach(function (ce) {
          pg.appendChild(h('div', { class: 'card col' },
            h('div', { class: 'row sp', style: { gap: '6px' } },
              h('span', { class: 'tag ok' }, 'Công khai · Lớp ' + (ce.grade || 12)),
              h('span', { class: 'small muted' }, ce.ownerName || 'Học sinh')
            ),
            h('b', null, ce.title),
            h('div', { class: 'small muted' }, ce.questionCount + ' câu · ' + ce.durationMin + ' phút'),
            h('div', { class: 'row', style: { gap: '6px', marginTop: 'auto', flexWrap: 'wrap' } },
              h('button', {
                type: 'button',
                class: 'btn sm pri',
                onclick: function () {
                  if (!App.requireAuth('Đăng nhập hoặc đăng ký để vào phòng thi và ghi danh Bảng xếp hạng đề này.', '/shared-exam/' + encodeURIComponent(ce.id))) return;
                  window.MTMaterialsUI.launchCloudExam(ce, { mode: 'practice', forceNew: false });
                }
              }, App.icon('play'), 'Vào giải cùng'),
              h('a', { class: 'btn sm', href: '#/shared-exam/' + encodeURIComponent(ce.id) }, App.icon('trophy'), 'BXH')
            )
          ));
        });
        tabPanels.community.appendChild(pg);
      } else {
        tabPanels.community.appendChild(h('div', { class: 'card', style: { marginTop: '14px' } },
          App.empty('globe', 'Chưa có đề cộng đồng', 'Bạn có thể tải đề lên và chọn chia sẻ công khai để bạn bè cùng giải.', h('a', { class: 'btn pri', href: '#/materials?tab=upload_exam' }, 'Tải đề lên'))));
      }
      root.appendChild(tabPanels.community);

      // Panel 2: Đề của tôi
      var extraCloud = ownCloudExams.filter(function (ce) {
        return ce.sourceType !== 'official_school_exam' && !exams.some(function (se) { return se.cloudExamId === ce.id; });
      });
      if (extraCloud.length && window.MTMaterialsUI) {
        var cg = h('div', { class: 'grid g3', style: { marginTop: '14px', marginBottom: '16px' } });
        extraCloud.forEach(function (ce) {
          cg.appendChild(h('div', { class: 'card col' },
            h('div', { class: 'row sp', style: { gap: '6px' } },
              h('span', { class: 'tag ' + (ce.visibility === 'public' ? 'ok' : '') }, ce.visibility === 'public' ? 'Công khai' : 'Riêng tư')
            ),
            h('b', null, ce.title),
            h('div', { class: 'small muted' }, ce.questionCount + ' câu · ' + ce.durationMin + ' phút'),
            h('div', { class: 'row', style: { gap: '6px', marginTop: 'auto' } },
              h('button', {
                type: 'button',
                class: 'btn sm pri',
                onclick: function () { window.MTMaterialsUI.launchCloudExam(ce, { mode: 'practice', forceNew: false }); }
              }, App.icon('play'), 'Làm bài ngay'),
              h('a', { class: 'btn sm', href: '#/materials' }, 'Quản lý')
            )
          ));
        });
        tabPanels.mine.appendChild(cg);
      }

      if (!App.state.user) {
        tabPanels.mine.appendChild(h('div', { style: { marginTop: '14px' } }, App.authGateCard('Đăng nhập để làm bài thi & xem lịch sử đề của bạn', 'Sau khi đăng nhập hoặc đăng ký miễn phí, bạn có thể tạo đề, làm bài bấm giờ, chụp ảnh tự luận để Gia sư AI chấm điểm và theo dõi tiến bộ.', '/exams')));
      } else if (!exams.length && !extraCloud.length) {
        tabPanels.mine.appendChild(h('div', { class: 'card', style: { marginTop: '14px' } }, App.empty('file', 'Bạn chưa có đề nào', 'Tạo đề đầu tiên từ mẫu THPT hoặc tải đề cương/đề thi của riêng bạn.', h('a', { class: 'btn pri', href: '#/exams/new' }, 'Tạo đề thi thử'))));
      } else if (exams.length) {
        var tb = h('table', { class: 't m-stack-tbl', style: { marginTop: '14px' } }, h('thead', null, h('tr', null, ['Tên đề', 'Số câu', 'Thời gian', 'Lượt làm', ''].map(function (x) { return h('th', null, x); }))));
        var body = h('tbody');
        exams.forEach(function (e) {
          var doneCount = (e.attempts || []).filter(function (a) { return a.status !== 'in_progress'; }).length;
          body.appendChild(h('tr', null,
            h('td', { class: 'm-td-head' }, h('a', { href: '#/exam/' + e.id }, h('b', null, e.name))),
            h('td', { 'data-label': 'Số câu' }, e.count + ' câu'),
            h('td', { 'data-label': 'Thời gian' }, e.durationMin + ' phút'),
            h('td', { 'data-label': 'Lượt làm' }, doneCount ? (doneCount + ' lần nộp') : 'Chưa nộp'),
            h('td', { class: 'm-td-acts' }, h('div', { class: 'row', style: { gap: '6px', justifyContent: 'flex-end' } },
              h('a', { class: 'btn sm pri', href: '#/exam/' + e.id }, 'Mở đề'),
              doneCount ? h('button', {
                type: 'button',
                class: 'btn sm',
                onclick: function () {
                  App.post('/api/exams/' + e.id + '/attempts', { mode: 'practice', forceNew: true })
                    .then(function (at) { App.go('#/attempt/' + at.attempt.id); })
                    .catch(function (er) { App.toast(er.message, 'err'); });
                }
              }, 'Làm lại') : null
            ))
          ));
        });
        tb.appendChild(body);
        tabPanels.mine.appendChild(h('div', { class: 'tbl-wrap m-stack-wrap', style: { marginTop: '14px' } }, tb));
      }
      root.appendChild(tabPanels.mine);
      showExamTab(tabKey);
      return root;
    });
  });

  // ---------- Trình tạo đề ----------
  App.route('/exams/new', function (p, q) {
    return Promise.all([App.get('/api/curriculum'), App.get('/api/templates')]).then(function (r) {
      var cfg = { name: 'Đề luyện tập Lớp 12', purpose: 'practice', grade: 12, lessons: [], count: { mcq: 10, tf: 0, short: 0, essay: 0 }, levelMix: { 1: 0.3, 2: 0.3, 3: 0.3, 4: 0.1 }, durationMin: 30, mode: 'practice', hints: true, calculator: true, realWorld: false, sourcePref: 'generate', focusWeak: false };
      if (q.template) { var t = r[1].templates.filter(function (x) { return x.code === q.template; })[0]; if (t) { Object.assign(cfg, t.config, { name: t.name.split(' (')[0].split(' – ')[0], purpose: t.purpose }); } }
      if (App.draft) { Object.assign(cfg, App.draft.config); App.draft = null; }
      var root = h('div'); root.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Tạo đề thi thử')));
      var presets = [
        ['15 phút · 10 câu', { name: 'Ôn nhanh 15 phút', mcq: 10, tf: 0, short: 0, dur: 15, mode: 'practice' }],
        ['30 phút · 15 TN + 2 Đ/S', { name: 'Luyện tập 30 phút', mcq: 15, tf: 2, short: 0, dur: 30, mode: 'practice' }],
        ['90 phút · Chuẩn THPT 2025', { name: 'Đề thi thử 90 phút', mcq: 12, tf: 4, short: 6, dur: 90, mode: 'strict' }]
      ];
      var liveSummary = h('div', { class: 'alert', 'aria-live': 'polite', style: { marginBottom: '12px' } });
      var form = h('div', { class: 'grid g2' }); var left = h('div', { class: 'card' }); var right = h('div', { class: 'card' });
      var name = h('input', { type: 'text', value: cfg.name, maxlength: 120 });
      var grade = h('select', null, h('option', { value: '' }, 'Tất cả các lớp'), [12, 11, 10, 9].map(function (g) { return h('option', { value: g, selected: cfg.grade === g || null }, g === 9 ? 'Nền tảng (THCS)' : 'Lớp ' + g); }));
      var cnt = {}; var cntRow = h('div', { class: 'grid g3' });
      ['mcq', 'tf', 'short'].forEach(function (k) { cnt[k] = h('input', { type: 'number', min: 0, max: 60, value: cfg.count[k] || 0 }); cntRow.appendChild(App.field(App.TYPES[k], cnt[k])); });
      var lv = {}; var lvRow = h('div', { class: 'grid g4' });
      [1, 2, 3, 4].forEach(function (l) { lv[l] = h('input', { type: 'number', min: 0, max: 100, value: Math.round((cfg.levelMix[l] || 0) * 100) }); lvRow.appendChild(App.field(App.LEVELS[l] + ' (%)', lv[l])); });
      var dur = h('input', { type: 'number', min: 5, max: 240, value: cfg.durationMin });
      var mode = h('select', null, h('option', { value: 'practice', selected: cfg.mode === 'practice' || null }, 'Luyện tập (có gợi ý)'), h('option', { value: 'strict', selected: cfg.mode === 'strict' || null }, 'Thi nghiêm túc (không gợi ý)'));
      var hints = h('input', { type: 'checkbox', checked: cfg.hints !== false || null }); var calc = h('input', { type: 'checkbox', checked: cfg.calculator !== false || null });
      var weak = h('input', { type: 'checkbox', checked: cfg.focusWeak || null });
      var src = h('select', null, h('option', { value: 'generate' }, 'Sinh câu mới'), h('option', { value: 'bank', selected: cfg.sourcePref === 'bank' || null }, 'Ưu tiên lấy từ ngân hàng'));
      function updateSummary() {
        var m = Math.max(0, Number(cnt.mcq.value) || 0), tf = Math.max(0, Number(cnt.tf.value) || 0), sh = Math.max(0, Number(cnt.short.value) || 0);
        var tot = m + tf + sh, dMin = Math.max(5, Number(dur.value) || 30);
        var grTxt = grade.value ? (grade.value === '9' ? 'Nền tảng' : 'Lớp ' + grade.value) : 'Tất cả lớp';
        liveSummary.textContent = 'Cấu trúc: ' + tot + ' câu (' + m + ' TN · ' + tf + ' Đ/S · ' + sh + ' TL ngắn) · ' + dMin + ' phút · ' + grTxt + ' · ' + (mode.value === 'strict' ? 'Thi nghiêm túc' : 'Luyện tập');
      }
      [cnt.mcq, cnt.tf, cnt.short, dur, mode, grade].forEach(function (el) { el.addEventListener('input', updateSummary); el.addEventListener('change', updateSummary); });
      var presetBar = h('div', { class: 'quick-chips', style: { marginBottom: '12px' } }, presets.map(function (pr) {
        return h('button', { type: 'button', onclick: function () {
          var v = pr[1]; name.value = v.name; cnt.mcq.value = v.mcq; cnt.tf.value = v.tf; cnt.short.value = v.short; dur.value = v.dur; mode.value = v.mode;
          errBox.hidden = true; updateSummary(); App.toast('Đã áp dụng mẫu: ' + pr[0], 'ok');
        } }, pr[0]);
      }));
      var errBox = h('div', { class: 'alert bad', role: 'alert', hidden: true });
      left.appendChild(h('label', null, 'Chọn nhanh cấu hình mẫu')); left.appendChild(presetBar);
      left.appendChild(App.field('Tên đề', name)); left.appendChild(App.field('Khối lớp', grade));
      left.appendChild(h('label', null, 'Số câu theo loại')); left.appendChild(cntRow);
      left.appendChild(h('div', { class: 'grid g2' }, App.field('Thời gian (phút)', dur), App.field('Chế độ', mode)));
      var adv = h('details', { class: 'acc-d', style: { marginTop: '10px' } },
        h('summary', null, 'Tùy chỉnh nâng cao (mức độ, gợi ý, nguồn câu)'),
        h('div', { class: 'body col' },
          h('label', null, 'Phân bổ mức độ (tỉ lệ tương đối)'), lvRow,
          h('label', null, hints, ' Cho phép gợi ý (chỉ chế độ luyện tập)'),
          h('label', null, calc, ' Hiển thị mục hướng dẫn Casio'),
          h('label', null, weak, ' Ưu tiên chủ đề tôi hay sai'),
          App.field('Nguồn câu hỏi', src)));
      left.appendChild(adv); left.appendChild(errBox);
      right.appendChild(h('h3', null, 'Phạm vi chuyên đề'));
      right.appendChild(h('p', { class: 'small muted' }, 'Không chọn chuyên đề nào = lấy đều toàn bộ lớp đã chọn.'));
      var checks = {};
      r[0].grades.slice().sort(function (a, b) { return b.grade - a.grade; }).forEach(function (g) {
        var hasPick = cfg.lessons.some(function (c) { return g.chapters.some(function (ch) { return ch.lessons.some(function (l) { return l.code === c; }); }); });
        var d = h('details', { open: (hasPick || g.grade === 12) || null }, h('summary', { style: { fontWeight: 700, cursor: 'pointer', padding: '6px 0' } }, g.grade === 9 ? 'Nền tảng (THCS)' : 'Lớp ' + g.grade));
        g.chapters.forEach(function (ch) { d.appendChild(h('div', { class: 'small muted', style: { marginTop: '6px' } }, ch.name)); ch.lessons.forEach(function (l) { var cb = h('input', { type: 'checkbox', checked: cfg.lessons.indexOf(l.code) >= 0 || null }); checks[l.code] = cb; d.appendChild(h('label', { style: { fontWeight: 400 } }, cb, ' ' + l.name)); }); });
        right.appendChild(d);
      });
      updateSummary();
      function read() {
        var mixTotal = 0; var mix = {}; [1, 2, 3, 4].forEach(function (l) { mix[l] = Math.max(0, Number(lv[l].value) || 0) / 100; mixTotal += mix[l]; });
        return { name: name.value.trim() || 'Đề luyện tập', purpose: cfg.purpose, grade: grade.value ? Number(grade.value) : null, lessons: Object.keys(checks).filter(function (c) { return checks[c].checked; }),
          count: { mcq: Math.max(0, Number(cnt.mcq.value) || 0), tf: Math.max(0, Number(cnt.tf.value) || 0), short: Math.max(0, Number(cnt.short.value) || 0), essay: 0 }, levelMix: mix, _mixTotal: mixTotal, durationMin: Math.max(5, Number(dur.value) || 30), mode: mode.value,
          hints: hints.checked, calculator: calc.checked, realWorld: false, sourcePref: src.value, focusWeak: weak.checked, scoring: cfg.scoring };
      }
      function validate(c) {
        errBox.hidden = true;
        var total = c.count.mcq + c.count.tf + c.count.short;
        if (total < 1) { errBox.textContent = 'Hãy nhập ít nhất 1 câu hỏi (Trắc nghiệm, Đúng/Sai hoặc Trả lời ngắn).'; errBox.hidden = false; cnt.mcq.focus(); return false; }
        if (c._mixTotal <= 0) { errBox.textContent = 'Tổng tỉ lệ mức độ phải lớn hơn 0%. Hãy mở "Tùy chỉnh nâng cao" để điều chỉnh.'; errBox.hidden = false; adv.open = true; return false; }
        delete c._mixTotal; return true;
      }
      var prev = h('div');
      var bPrev = h('button', { class: 'btn', type: 'button', onclick: function () { var c = read(); if (!validate(c)) return; App.clear(prev).appendChild(App.loading(1)); App.post('/api/exams/preview', { config: c }).then(function (m) { App.clear(prev).appendChild(matrixTable(m.matrix)); }).catch(function (e) { App.clear(prev).appendChild(App.errorBox(e)); }); } }, 'Xem ma trận đề');
      var bMake = h('button', { class: 'btn pri lg', type: 'button', onclick: function () { var c = read(); if (!validate(c)) return; App.btnBusy(bMake, function () { return App.post('/api/exams', { config: c }); }).then(function (res) { App.toast('Đã tạo đề', 'ok'); App.go('#/exam/' + res.id); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, App.icon('play'), 'Tạo đề & bắt đầu');
      root.appendChild(liveSummary);
      form.appendChild(left); form.appendChild(right); root.appendChild(form);
      root.appendChild(h('div', { class: 'row sticky-cta', style: { margin: '14px 0', gap: '8px', flexWrap: 'wrap' } }, bPrev, bMake));
      root.appendChild(prev);
      return root;
    });
  });

  // ---------- Chi tiết đề ----------
  App.route('/exam/:id', function (p) {
    return Promise.all([App.get('/api/exams/' + p.id), App.get('/api/exams')]).then(function (rr) {
      var e = rr[0]; var mine = rr[1].exams.filter(function (x) { return x.id === e.id; })[0] || { attempts: [] };
      var root = h('div');
      root.appendChild(h('div', { class: 'page-head' }, h('h1', null, e.name), h('div', { class: 'row' }, h('span', { class: 'tag' }, e.count + ' câu'), h('span', { class: 'tag' }, e.durationMin + ' phút'), h('span', { class: 'tag' }, e.maxScore + ' điểm tối đa'))));
      var acts = h('div', { class: 'row', style: { margin: '8px 0 16px', flexWrap: 'wrap', gap: '8px' } });
      function start(mode, forceNew) { App.post('/api/exams/' + e.id + '/attempts', { mode: mode, forceNew: !!forceNew }).then(function (r) { App.go('#/attempt/' + r.attempt.id); }).catch(function (er) { App.toast(er.message, 'err'); }); }
      var open = mine.attempts.filter(function (a) { return a.status === 'in_progress'; })[0];
      var completedAttempts = mine.attempts.filter(function (a) { return a.status !== 'in_progress'; });
      if (open) {
        acts.appendChild(h('a', { class: 'btn pri lg', href: '#/attempt/' + open.id }, App.icon('play'), 'Tiếp tục bài đang làm'));
        acts.appendChild(h('button', { class: 'btn lg', type: 'button', onclick: function () { start('practice', true); } }, App.icon('refresh'), 'Làm lại từ đầu'));
      } else {
        acts.appendChild(h('button', { class: 'btn pri lg', type: 'button', onclick: function () { start('practice', false); } }, App.icon('play'), completedAttempts.length ? 'Tự làm lại (Lượt mới)' : 'Làm bài – luyện tập (có gợi ý)'));
        acts.appendChild(h('button', { class: 'btn lg', type: 'button', onclick: function () { start('strict', false); } }, App.icon('shield'), 'Thi nghiêm túc'));
      }
      if (window.MTMaterialsUI) {
        acts.appendChild(h('button', {
          class: 'btn lg',
          type: 'button',
          onclick: function () {
            var repo = window.MTPlatform && window.MTPlatform.materialsRepo;
            var learner = window.MTPlatform && window.MTPlatform.currentLearner ? window.MTPlatform.currentLearner() : { uid: 'guest_local' };
            var pCloud = (mine.cloudExamId && repo) ? repo.getExam(learner.uid, mine.cloudExamId) : Promise.resolve(null);
            pCloud.then(function (ce) {
              window.MTMaterialsUI.openAiGeneratorModal({
                sourceExam: ce || { id: 'sqlexam_' + e.id, title: e.name, grade: 12 },
                matrix: ce ? ce.matrixSnapshot : null
              });
            });
          }
        }, App.icon('bulb'), 'AI tạo đề mới'));
      }
      var popWrap = h('div', { class: 'pop-wrap' });
      var popMenu = null, popOff = null;
      function closePop() { if (popMenu) { popMenu.remove(); popMenu = null; } if (popOff) { popOff(); popOff = null; } moreBtn.setAttribute('aria-expanded', 'false'); }
      var moreBtn = h('button', { class: 'btn lg', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: function () {
        if (popMenu) { closePop(); return; }
        popMenu = h('div', { class: 'pop-menu', role: 'menu' },
          h('a', { role: 'menuitem', href: '/print/exam/' + e.id, target: '_blank', rel: 'noopener', onclick: closePop }, App.icon('print'), 'In / lưu PDF'),
          mine.attempts.some(function (a) { return a.status !== 'in_progress'; }) ? h('a', { role: 'menuitem', href: '/print/exam/' + e.id + '?solutions=1', target: '_blank', rel: 'noopener', onclick: closePop }, App.icon('print'), 'In kèm đáp án') : null,
          h('button', { type: 'button', role: 'menuitem', onclick: function () { closePop(); App.post('/api/exams/' + e.id + '/similar', {}).then(function (r) { App.go('#/exam/' + r.id); }).catch(function (er) { App.toast(er.message, 'err'); }); } }, App.icon('refresh'), 'Tạo phiên bản khác'),
          h('button', { type: 'button', role: 'menuitem', onclick: function () { closePop(); App.post('/api/exams/' + e.id + '/similar', { weak: true }).then(function (r) { App.go('#/exam/' + r.id); }).catch(function (er) { App.toast(er.message, 'err'); }); } }, App.icon('target'), 'Đề theo điểm yếu'),
          App.shareExamDialog ? h('button', { type: 'button', role: 'menuitem', onclick: function () { closePop(); App.shareExamDialog(e.id, e.name); } }, App.icon('inbox'), 'Đăng lên thư viện') : null,
          h('button', { type: 'button', role: 'menuitem', onclick: function () { closePop(); var inp = h('input', { type: 'text', value: e.name }); App.modal('Đổi tên đề', inp, [{ label: 'Hủy' }, { label: 'Lưu', cls: 'pri', onclick: function (c) { App.api('PATCH', '/api/exams/' + e.id, { name: inp.value }).then(function () { c(); App.render(); }).catch(function (er) { App.toast(er.message, 'err'); }); } }]); } }, App.icon('file'), 'Đổi tên đề'),
          h('button', { type: 'button', role: 'menuitem', class: 'bad', onclick: function () { closePop(); App.modal('Xóa đề?', h('p', null, 'Xóa cả các bài làm của đề này.'), [{ label: 'Hủy' }, { label: 'Xóa', cls: 'bad', onclick: function (c) { App.api('DELETE', '/api/exams/' + e.id).then(function () { c(); App.go('#/exams'); }); } }]); } }, App.icon('x'), 'Xóa đề'));
        popWrap.appendChild(popMenu);
        moreBtn.setAttribute('aria-expanded', 'true');
        var onDoc = function (ev) { if (!popWrap.contains(ev.target)) closePop(); };
        var onEsc = function (ev) { if (ev.key === 'Escape') { closePop(); moreBtn.focus(); } };
        popOff = function () { document.removeEventListener('click', onDoc, true); document.removeEventListener('keydown', onEsc); };
        setTimeout(function () { document.addEventListener('click', onDoc, true); document.addEventListener('keydown', onEsc); }, 0);
      } }, App.icon('more'), 'Tùy chọn khác');
      popWrap.appendChild(moreBtn);
      acts.appendChild(popWrap);
      root.appendChild(acts);
      var card = h('details', { class: 'card acc-d' }, h('summary', { style: { fontWeight: 700, cursor: 'pointer' } }, 'Xem ma trận đề chi tiết'), h('div', { class: 'body' }, matrixTable(e.matrix)));
      root.appendChild(card);
      if (mine.attempts.length) {
        root.appendChild(h('h3', null, 'Lịch sử các lần làm bài & Đối chiếu tiến bộ'));
        if (window.MTMaterialsUI && completedAttempts.length) {
          root.appendChild(window.MTMaterialsUI.buildAttemptComparisonTable(completedAttempts));
        } else {
          mine.attempts.forEach(function (a) { root.appendChild(h('div', { class: 'row card', style: { marginBottom: '6px' } }, h('span', null, a.status === 'in_progress' ? 'Đang làm' : 'Đã nộp ' + App.dt(a.submitted_at)), a.status !== 'in_progress' ? h('b', null, (Math.round(a.score * 100) / 100) + '/' + a.max_score) : null, h('a', { class: 'btn sm', href: a.status === 'in_progress' ? '#/attempt/' + a.id : '#/result/' + a.id }, a.status === 'in_progress' ? 'Tiếp tục' : 'Xem kết quả'))); });
        }
      }
      return root;
    });
  });

  // ---------- Làm bài ----------
  function isAnswered(a) {
    if (!a) return false;
    if (a.choice !== undefined) return true;
    if (a.values) return a.values.some(function (v) { return v !== null; });
    if (Array.isArray(a.images) && a.images.length > 0) return true;
    return !!(a.text && a.text.trim());
  }

  App.route('/attempt/:id', function (p) {
    return App.get('/api/attempts/' + p.id).then(function (d0) {
      if (d0.attempt.status !== 'in_progress') { (App.replace || App.go)('#/result/' + p.id); return null; }
      if (window.MTMusic && window.MTMusic.setExamMode) window.MTMusic.setExamMode(d0.attempt.mode === 'strict' ? 'strict' : 'practice');
      // Thi nghiêm túc: quy chế + giám sát sự kiện trình duyệt (xem v-ext.js)
      if (d0.attempt.mode === 'strict' && App.proctorGate) return App.proctorGate(d0, buildAttempt);
      return buildAttempt(d0);
      function buildAttempt(d) {
      if (d.attempt.status !== 'in_progress') { App.go('#/result/' + p.id); return null; }
      if (window.MTMusic && window.MTMusic.setExamMode) window.MTMusic.setExamMode(d.attempt.mode === 'strict' ? 'strict' : 'practice');
      var items = d.items; var cur = 0; var offset = d.attempt.serverNow - Date.now(); // lệch giờ client/server
      var answers = {}; var flags = {}; var dirty = {};
      items.forEach(function (it) { answers[it.question.id] = it.saved && it.saved.answer || null; flags[it.question.id] = !!(it.saved && it.saved.flagged); });
      document.body.classList.add('focus');
      var root = h('div'); var qbox = h('div'); var grid = h('div', { class: 'examgrid' }); var status = h('span', { class: 'small muted', role: 'status' }, 'Tự động lưu'); var timerEl = h('div', { class: 'timer', role: 'timer', 'aria-label': 'Thời gian còn lại' });
      var gridLbl = h('span', null, ''); var counts = h('div', { class: 'small' }); var submitted = false; var posEl = h('small', null, ''); var prog = h('i', { style: { width: '0%' } });
      var guard = function (e) { if (!submitted) { e.preventDefault(); e.returnValue = ''; } };
      window.addEventListener('beforeunload', guard); App.onLeave(function () { window.removeEventListener('beforeunload', guard); closeList(true); if (window.MTMusic && window.MTMusic.setExamMode) window.MTMusic.setExamMode(null); });

      var pendingSaves = {};
      function save(qid) {
        status.textContent = 'Đang lưu…'; status.style.color = ''; var body = { questionId: qid, answer: answers[qid] === null ? undefined : answers[qid], flagged: flags[qid] };
        var req = App.api('PUT', '/api/attempts/' + p.id + '/answer', body).then(function () { delete dirty[qid]; status.textContent = 'Đã lưu ' + new Date().toLocaleTimeString('vi-VN'); status.style.color = ''; }).catch(function (e) {
          dirty[qid] = true; status.textContent = 'Lưu thất bại – sẽ tự thử lại'; status.style.color = 'var(--bad)'; if (e.status === 409) { App.toast(e.message, 'err'); App.go('#/result/' + p.id); }
        });
        pendingSaves[qid] = req;
        return req;
      }
      var retry = setInterval(function () { Object.keys(dirty).forEach(function (q) { save(Number(q)); }); }, 5000); App.onLeave(function () { clearInterval(retry); });
      var nAns = 0;
      function updateGrid() {
        App.clear(grid); var ans = 0, fl = 0;
        items.forEach(function (it, i) { var id = it.question.id; var a = isAnswered(answers[id]); if (a) ans++; if (flags[id]) fl++; grid.appendChild(h('button', { type: 'button', class: 'qn' + (a ? ' ans' : '') + (flags[id] ? ' flag' : '') + (i === cur ? ' cur' : ''), 'aria-current': i === cur ? 'true' : null, 'aria-label': 'Câu ' + (i + 1) + (a ? ', đã trả lời' : ', chưa trả lời') + (flags[id] ? ', đã đánh dấu xem lại' : ''), onclick: function () { show(i); closeList(); } }, i + 1)); });
        nAns = ans; counts.textContent = 'Đã trả lời ' + ans + ' · Chưa ' + (items.length - ans) + ' · Đánh dấu ' + fl;
        gridLbl.textContent = (cur + 1) + '/' + items.length; posEl.textContent = 'Câu ' + (cur + 1) + '/' + items.length + ' · đã làm ' + ans;
        prog.style.width = Math.round(100 * ans / items.length) + '%'; progBar.setAttribute('aria-valuenow', ans);
      }
      var progBar = h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Tiến độ làm bài', 'aria-valuemin': 0, 'aria-valuemax': items.length, 'aria-valuenow': 0 }, prog);
      var prevBtn = h('button', { class: 'btn', type: 'button', onclick: function () { show(cur - 1); } }, App.icon('left'), h('span', null, h('span', { class: 'd-sm' }, 'Câu '), 'trước'));
      var nextBtn = h('button', { class: 'btn', type: 'button', onclick: function () { show(cur + 1); } }, h('span', null, h('span', { class: 'd-sm' }, 'Câu '), 'sau'), App.icon('right'));
      var submitFootBtn = h('button', { class: 'btn pri', type: 'button', onclick: submit }, App.icon('check'), 'Nộp bài');
      function show(i) {
        if (i < 0 || i >= items.length) return;
        cur = i; var it = items[i]; var qid = it.question.id; App.clear(qbox);
        var sec = d.exam.sections[it.section]; if (sec) qbox.appendChild(h('div', { class: 'muted small', style: { marginBottom: '8px', fontWeight: 600 } }, sec));
        var b = App.questionBlock({ position: it.position, points: it.points, question: it.question, saved: { answer: answers[qid], flagged: flags[qid] } }, {
          hints: d.exam.hints, onChange: function (a) { answers[qid] = a; updateGrid(); save(qid); }, onFlag: function (f) { flags[qid] = f; updateGrid(); save(qid); },
        });
        qbox.appendChild(b.el);
        qbox.classList.remove('pg-in'); void qbox.offsetWidth; qbox.classList.add('pg-in');
        prevBtn.disabled = i === 0;
        nextBtn.disabled = i >= items.length - 1;
        updateGrid(); window.scrollTo(0, 0);
      }
      function doSubmit() {
        submitted = true;
        clearInterval(retry);
        Object.keys(dirty).forEach(function (q) { save(Number(q)); });
        var waitSaves = Object.keys(pendingSaves).map(function (k) { return pendingSaves[k]; });
        return Promise.all(waitSaves)
          .then(function () { return App.post('/api/attempts/' + p.id + '/submit'); })
          .then(async function () {
            var essayItems = items.filter(function (it) { return it.question && it.question.type === 'essay'; });
            if (essayItems.length) {
              var progMsg = h('div', { class: 'small' }, 'Đang gửi ' + essayItems.length + ' câu tự luận cho Gia sư AI chấm điểm chính xác…');
              var progBarWait = h('div', { class: 'bar' }, h('i', { style: { width: '10%' } }));
              var progDetail = h('div', { class: 'small muted' }, 'Hệ thống đang đọc chữ viết & ảnh bài làm tự luận để cộng điểm trực tiếp vào tổng kết.');
              var closeWait = App.modal('Đang chấm tự luận bằng Gia sư AI', h('div', { class: 'col', style: { gap: '10px' } }, progMsg, progBarWait, progDetail), []);
              var gradedOk = 0;
              for (var ei = 0; ei < essayItems.length; ei++) {
                var eIt = essayItems[ei];
                progMsg.textContent = 'Đang chấm Câu ' + eIt.position + ' (' + (ei + 1) + '/' + essayItems.length + ')…';
                progBarWait.firstChild.style.width = Math.round(((ei + 0.5) / essayItems.length) * 100) + '%';
                try {
                  await App.post('/api/nd/ai-grade', { attemptId: p.id, questionId: eIt.question.id });
                  gradedOk++;
                } catch (_) {}
              }
              progBarWait.firstChild.style.width = '100%';
              closeWait();
              App.toast(
                gradedOk === essayItems.length
                  ? ('Đã nộp bài & AI chấm xong ' + gradedOk + '/' + essayItems.length + ' câu tự luận — tổng điểm đã cập nhật!')
                  : ('Đã nộp bài (' + gradedOk + '/' + essayItems.length + ' câu tự luận đã được AI chấm; câu còn lại xem trên Kết quả).'),
                gradedOk > 0 ? 'ok' : 'warn'
              );
            } else {
              App.toast('Đã nộp bài', 'ok');
            }
            if (window.MTMobileShell && MTMobileShell.haptic) MTMobileShell.haptic('success');
            (App.replace || App.go)('#/result/' + p.id);
          })
          .catch(function (e) { submitted = false; App.toast(e.message, 'err'); });
      }
      function submit() {
        closeList();
        var un = items.filter(function (it) { return !isAnswered(answers[it.question.id]); }).length; var fl = items.filter(function (it) { return flags[it.question.id]; }).length;
        App.modal('Nộp bài?', h('div', null,
          h('div', { class: 'row', style: { gap: '8px', marginBottom: '10px' } }, h('span', { class: 'tag ok' }, 'Đã trả lời: ' + (items.length - un)), un ? h('span', { class: 'tag bad' }, 'Chưa trả lời: ' + un) : null, fl ? h('span', { class: 'tag warn' }, 'Đánh dấu xem lại: ' + fl) : null),
          h('p', null, un ? 'Bạn còn ' + un + ' câu chưa trả lời.' : 'Bạn đã trả lời tất cả các câu.'),
          h('p', { class: 'muted small' }, 'Sau khi nộp bạn không thể sửa đáp án.')),
          [{ label: 'Làm tiếp' }, { label: 'Nộp bài', cls: 'pri', onclick: function (c) { c(); doSubmit(); } }]);
      }
      var warned = {};
      var deadline = d.attempt.deadline; var tick = setInterval(function () {
        var left = (deadline - (Date.now() + offset)) / 1000; timerEl.textContent = App.mmss(left); timerEl.className = 'timer' + (left < 300 ? ' low' : '');
        if (left < 300 && left > 0 && !warned[5]) { warned[5] = 1; App.toast('Còn dưới 5 phút.', 'err'); }
        if (left < 60 && left > 0 && !warned[1]) { warned[1] = 1; App.toast('Còn dưới 1 phút!', 'err'); }
        if (left <= 0) { clearInterval(tick); App.toast('Hết giờ – hệ thống đang nộp bài', 'err'); doSubmit(); }
      }, 500); App.onLeave(function () { clearInterval(tick); });
      timerEl.textContent = App.mmss((deadline - (Date.now() + offset)) / 1000);

      // Danh sách câu: thẻ cố định ở desktop, sheet trượt lên ở điện thoại
      var listBg = null;
      var side = h('aside', { class: 'side card col', 'aria-label': 'Danh sách câu hỏi' },
        h('div', { class: 'row sp' }, h('h3', { style: { margin: 0 } }, 'Danh sách câu'), h('button', { class: 'hbtn m-sheet-only', type: 'button', 'aria-label': 'Đóng danh sách câu', onclick: function () { closeList(); } }, App.icon('x'))),
        counts, grid, h('div', { class: 'legend' }, h('span', null, h('i', { class: 'a' }), 'Đã làm'), h('span', null, h('i', { class: 'c' }), 'Đang xem'), h('span', null, h('i', { class: 'f' }), 'Đánh dấu'), h('span', null, h('i'), 'Chưa làm')),
        status, h('div', { class: 'small muted' }, d.attempt.mode === 'strict' ? 'Chế độ thi nghiêm túc: không có gợi ý.' : 'Chế độ luyện tập: có gợi ý.'),
        h('button', { class: 'btn pri block', type: 'button', onclick: submit }, App.icon('check'), 'Nộp bài'));
      function openList() { if (listBg) return; side.classList.add('open'); listBg = h('div', { class: 'sheet-bg q', onclick: function () { closeList(); } }); document.body.appendChild(listBg); var f = side.querySelector('.qn.cur') || side.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
      function closeList(instant) { side.classList.remove('open'); if (listBg) { var bg = listBg; listBg = null; if (instant) bg.remove(); else { bg.classList.add('closing'); setTimeout(function () { bg.remove(); }, 200); } } }
      var onKey = function (e) {
        if (e.key === 'Escape' && listBg) { closeList(); return; }
        var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.modal-bg')) return;
        if (e.key === 'ArrowRight') show(cur + 1);
        else if (e.key === 'ArrowLeft') show(cur - 1);
        else if (/^[1-4a-dA-D]$/.test(e.key)) {
          var idx = '1234'.indexOf(e.key); if (idx < 0) idx = 'abcd'.indexOf(e.key.toLowerCase());
          var opt = qbox.querySelectorAll('.opt')[idx]; if (opt && !opt.disabled) opt.click();
        } else if (e.key === 'f' || e.key === 'F') {
          var fb = qbox.querySelector('.qhead button'); if (fb) fb.click();
        }
      };
      document.addEventListener('keydown', onKey); App.onLeave(function () { document.removeEventListener('keydown', onKey); });

      var xbar = h('div', { class: 'xbar is-chalk' }, h('div', { class: 'xbar-in' },
        h('a', { class: 'hbtn', href: '#/exam/' + d.attempt.examId, 'aria-label': 'Thoát (bài làm đã được lưu tự động)', 'data-tip': 'Thoát – bài vẫn được lưu' }, App.icon('left')),
        h('div', { class: 'tt' }, h('b', null, d.exam.name), posEl), timerEl),
        progBar);
      var foot = h('div', { class: 'xfoot' }, h('button', { class: 'btn grid-btn m-sheet-only', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': 'Mở danh sách câu', onclick: openList }, App.icon('list'), gridLbl), prevBtn, nextBtn, submitFootBtn);
      root.appendChild(xbar); root.appendChild(h('div', { class: 'exam-layout' }, h('div', null, qbox, foot), side));
      show(0); return root;
      }
    });
  });

  // ---------- Kết quả ----------
  App.route('/result/:id', function (p) {
    return App.get('/api/attempts/' + p.id + '/result').then(function (r) {
      var root = h('div'); var a = r.attempt;
      root.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Kết quả: ' + r.exam.name), h('a', { class: 'btn', href: '#/exam/' + a.examId }, App.icon('left'), 'Về đề')));
      var stat10 = h('div', { class: 'stat' }, String(a.score10).replace('.', ','));
      var statRaw = h('div', { class: 'stat' }, (Math.round(a.score * 100) / 100) + '/' + a.maxScore);
      var statRight = h('div', { class: 'stat' }, r.rows.filter(function (x) { return x.correct; }).length + '/' + r.rows.length);
      var sum = h('div', { class: 'res-sum stag' },
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Điểm (thang 10)'), stat10),
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Điểm thô'), statRaw),
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Câu đúng'), statRight),
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Chế độ'), h('div', { class: 'stat', style: { fontSize: '1.2rem' } }, a.mode === 'strict' ? 'Thi nghiêm túc' : 'Luyện tập')));
      root.appendChild(sum);
      if (a.status === 'expired') root.appendChild(h('div', { class: 'alert warn' }, 'Bài được nộp tự động do hết giờ.'));
      var pendNote = r.pendingSelfGrade ? h('div', { class: 'alert warn' }, 'Gia sư AI đang chấm ' + r.pendingSelfGrade + ' câu tự luận để cập nhật tổng điểm chính xác…') : null;
      if (pendNote) root.appendChild(pendNote);
      var wrong = r.wrongQuestionIds.length;
      var acts = h('div', { class: 'row', style: { margin: '14px 0', flexWrap: 'wrap', gap: '8px' } });
      if (wrong) {
        acts.appendChild(h('button', { class: 'btn pri', type: 'button', onclick: function () { App.post('/api/attempts/' + p.id + '/redo-wrong').then(function (x) { App.go('#/exam/' + x.id); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, App.icon('refresh'), 'Làm lại ' + wrong + ' câu sai'));
      } else {
        acts.appendChild(h('button', {
          class: 'btn pri',
          type: 'button',
          onclick: function (ev) {
            App.btnBusy(ev.currentTarget, function () {
              return App.post('/api/exams/' + a.examId + '/attempts', { mode: 'practice', forceNew: true });
            }).then(function (at) { App.go('#/attempt/' + at.attempt.id); }).catch(function (e) { App.toast(e.message, 'err'); });
          }
        }, App.icon('refresh'), 'Tự làm lại toàn bộ đề'));
      }
      if (r.exam && r.exam.cloudExamId) {
        acts.appendChild(h('a', { class: 'btn', href: '#/shared-exam/' + encodeURIComponent(r.exam.cloudExamId) }, App.icon('trophy'), 'Phòng đề & BXH'));
      }
      var resMore = h('details', { class: 'acc-d' },
        h('summary', { style: { fontWeight: 600, cursor: 'pointer', padding: '6px 0' } }, 'Tùy chọn khác (đề tương tự, in đáp án)'),
        h('div', { class: 'row body', style: { gap: '8px', flexWrap: 'wrap' } },
          wrong ? h('button', {
            class: 'btn sm',
            type: 'button',
            onclick: function (ev) {
              App.btnBusy(ev.currentTarget, function () {
                return App.post('/api/exams/' + a.examId + '/attempts', { mode: 'practice', forceNew: true });
              }).then(function (at) { App.go('#/attempt/' + at.attempt.id); }).catch(function (e) { App.toast(e.message, 'err'); });
            }
          }, 'Làm lại toàn bộ đề') : null,
          h('button', { class: 'btn sm', type: 'button', onclick: function () { App.post('/api/exams/' + a.examId + '/similar', { weak: true }).then(function (x) { App.go('#/exam/' + x.id); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Tạo đề từ điểm yếu'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { App.post('/api/exams/' + a.examId + '/similar', {}).then(function (x) { App.go('#/exam/' + x.id); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Đề tương tự'),
          h('a', { class: 'btn sm', href: '/print/exam/' + a.examId + '?solutions=1', target: '_blank', rel: 'noopener' }, 'In kèm đáp án')
        )
      );
      root.appendChild(acts);
      root.appendChild(resMore);
      if (window.MTPlatform && window.MTPlatform.materialsRepo) {
        try {
          var lrn = window.MTPlatform.currentLearner();
          window.MTPlatform.materialsRepo.recordAttemptFromResult(lrn.uid, lrn.name, r).catch(function () {});
        } catch (_) {}
      }
      if (wrong && App.wantsExplain(a.examId)) {
        var first = r.rows.filter(function (x) { return x.correct === false; })[0];
        root.appendChild(h('div', { class: 'alert good' }, h('b', null, 'Bạn đã yêu cầu giảng lại các câu sai. '), 'Bấm "Hỏi gia sư về câu này" ở từng câu sai bên dưới.', ' ', h('a', { class: 'btn sm', href: '#/tutor?q=' + first.question.id + '&action=zero' }, 'Bắt đầu từ câu ' + first.position)));
      }
      if (a.mode === 'strict' && App.proctorSummaryCard) { var pc = h('div'); root.appendChild(pc); App.proctorSummaryCard(a.id || p.id).then(function (n) { if (n) pc.appendChild(n); }); }
      root.appendChild(h('h2', null, 'Theo chủ đề'));
      var tb = h('table', { class: 't m-stack-tbl' }, h('thead', null, h('tr', null, ['Bài', 'Đúng/Tổng', 'Độ chính xác', ''].map(function (x) { return h('th', null, x); }))));
      var body = h('tbody');
      r.lessons.forEach(function (l) {
        body.appendChild(h('tr', null,
          h('td', { class: 'm-td-head' }, h('b', null, l.name)),
          h('td', { 'data-label': 'Đúng / Tổng' }, l.right + '/' + l.total),
          h('td', { 'data-label': 'Độ chính xác', style: { minWidth: '120px' } },
            h('div', { class: 'm-acc-cell' },
              h('div', { class: 'bar ' + (l.accuracy < 0.5 ? 'bad' : l.accuracy < 0.7 ? 'warn' : '') }, h('i', { style: { width: Math.round(l.accuracy * 100) + '%' } })),
              h('span', { class: 'small' }, App.pct(l.accuracy))
            )
          ),
          h('td', { class: 'm-td-acts' }, l.accuracy < 0.7 ? h('a', { class: 'btn sm', href: '#/lesson/' + l.code }, 'Ôn bài') : '')
        ));
      });
      tb.appendChild(body); root.appendChild(h('div', { class: 'tbl-wrap m-stack-wrap' }, tb));
      if (r.analysis.length) {
        root.appendChild(h('h2', { style: { marginTop: '18px' } }, 'Phân tích lỗi & cần ôn'));
        r.analysis.forEach(function (x) { root.appendChild(h('div', { class: 'card', style: { marginBottom: '8px' } }, h('b', null, x.name + ' – ' + App.pct(x.accuracy)), x.unanswered ? h('div', { class: 'small' }, x.unanswered + ' câu bỏ trống.') : null, h('div', { class: 'small muted' }, x.note), h('ul', null, x.likelyCauses.map(function (c) { return h('li', null, App.mdInline(c)); })), h('a', { class: 'btn sm', href: '#/lesson/' + x.lesson }, 'Ôn lại bài này'))); });
      }
      root.appendChild(h('h2', { style: { marginTop: '18px' } }, 'Chi tiết từng câu'));
      var aiQueue = [], aiSlots = {};
      function refreshTotalsFromServer() {
        if (!root.isConnected) return Promise.resolve();
        return App.get('/api/attempts/' + p.id + '/result').then(function (r2) {
          if (!root.isConnected || !r2 || !r2.attempt) return;
          stat10.textContent = String(r2.attempt.score10).replace('.', ',');
          statRaw.textContent = (Math.round(r2.attempt.score * 100) / 100) + '/' + r2.attempt.maxScore;
          statRight.textContent = r2.rows.filter(function (x) { return x.correct; }).length + '/' + r2.rows.length;
          if (pendNote) {
            if (r2.pendingSelfGrade) pendNote.textContent = 'Có ' + r2.pendingSelfGrade + ' câu tự luận cần tự chấm; điểm chưa tính các câu này.';
            else pendNote.remove();
          }
          if (window.MTScores) MTScores.push(r2).catch(function () {});
          if (window.MTPlatform && window.MTPlatform.materialsRepo) {
            try {
              var lrn2 = window.MTPlatform.currentLearner();
              window.MTPlatform.materialsRepo.recordAttemptFromResult(lrn2.uid, lrn2.name, r2).catch(function () {});
            } catch (_) {}
          }
        }).catch(function () {});
      }

      function openPhotoRegradeModal(slot, row) {
        if (!row) return;
        var curText = (row.answer && row.answer.text) || '';
        var curImgs = (row.answer && Array.isArray(row.answer.images)) ? row.answer.images.slice(0, 2) : [];
        var noteTa = h('textarea', {
          rows: 3,
          value: curText,
          placeholder: 'Ghi chú hoặc lời giải bổ sung (không bắt buộc nếu đã chụp ảnh rõ nét)…'
        });
        var thumbs = h('div', { class: 'essay-thumbs' });

        function drawThumbs() {
          App.clear(thumbs);
          thumbs.hidden = curImgs.length === 0;
          curImgs.forEach(function (im, idx) {
            var src = im.dataUrl || ('data:' + (im.mime || 'image/jpeg') + ';base64,' + im.base64);
            thumbs.appendChild(h('div', { class: 'essay-thumb-card' },
              h('img', { src: src, alt: 'Trang ' + (idx + 1), onclick: function () { App.openImageZoomModal(src, 'Ảnh bài làm · Trang ' + (idx + 1)); } }),
              h('div', { class: 'essay-thumb-bar' },
                h('span', null, 'Trang ' + (idx + 1)),
                h('button', { type: 'button', class: 'essay-thumb-rm', onclick: function () { curImgs.splice(idx, 1); drawThumbs(); } }, App.icon('x'))
              )
            ));
          });
        }
        drawThumbs();

        function addCompressed(photoObj) {
          if (!photoObj || !photoObj.base64) return;
          if (curImgs.length >= 2) curImgs[1] = photoObj;
          else curImgs.push(photoObj);
          drawThumbs();
        }

        var camInp = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: { display: 'none' } });
        var fileInp = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } });
        function readFiles(fl) {
          var arr = Array.prototype.slice.call(fl || []).slice(0, 2);
          if (!arr.length || !App.compressPhotoFile) return;
          Promise.all(arr.map(function (f) { return App.compressPhotoFile(f, 1400, 0.82); }))
            .then(function (list) { list.forEach(addCompressed); })
            .catch(function (e) { App.toast(e.message, 'err'); });
        }
        camInp.addEventListener('change', function () { readFiles(camInp.files); camInp.value = ''; });
        fileInp.addEventListener('change', function () { readFiles(fileInp.files); fileInp.value = ''; });

        var isTouch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
        var mBody = h('div', { class: 'col', style: { gap: '10px' } },
          h('div', { class: 'small muted' }, 'Chụp trực tiếp trang vở bài làm hoặc chọn tối đa 2 ảnh rõ nét để Gia sư AI đọc từng bước biến đổi và chấm điểm câu ' + row.position + ':'),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            h('button', {
              type: 'button',
              class: 'btn sm pri',
              onclick: function () {
                if (isTouch) camInp.click();
                else App.openCameraCaptureModal(addCompressed, camInp);
              }
            }, App.icon('camera'), 'Chụp ảnh bài làm'),
            h('button', { type: 'button', class: 'btn sm', onclick: function () { fileInp.click(); } }, App.icon('image'), 'Chọn ảnh từ máy'),
            camInp, fileInp
          ),
          thumbs,
          App.field('Lời giải gõ chữ bổ sung (tùy chọn)', noteTa)
        );

        App.modal('Chụp ảnh bài làm tự luận · Câu ' + row.position, mBody, [
          { label: 'Hủy' },
          {
            label: 'Gửi Gia sư AI chấm điểm',
            cls: 'pri',
            onclick: function (close) {
              if (!curImgs.length && noteTa.value.trim().length < 2) {
                App.toast('Hãy chụp/chọn ít nhất 1 ảnh bài làm hoặc nhập lời giải.', 'err');
                return;
              }
              close();
              row.answer = curImgs.length ? { text: noteTa.value, images: curImgs.slice(0, 2) } : { text: noteTa.value };
              App.clear(slot);
              slot.appendChild(h('div', { class: 'alert warn' }, App.icon('sparkles'), ' ', h('b', null, 'Gia sư AI đang đọc ảnh bài làm viết tay & chấm điểm từng bước…')));
              App.post('/api/nd/ai-grade', {
                attemptId: p.id,
                questionId: row.question.id,
                forceRegrade: true,
                updateAnswer: row.answer
              }).then(function (g) {
                aiNote(slot, g);
                refreshTotalsFromServer();
                App.toast('Gia sư AI đã chấm xong câu ' + row.position + '!', 'ok');
              }).catch(function (e) {
                selfUI(slot, row);
                slot.insertBefore(h('div', { class: 'alert bad small', style: { marginBottom: '8px' } }, 'Chưa chấm được bằng AI: ' + e.message), slot.firstChild);
              });
            }
          }
        ]);
      }

      function fmtAiMath(s) {
        var str = String(s || '').trim();
        if (str && str.indexOf('$') < 0 && /\\(?:frac|dfrac|iff|Rightarrow|Leftarrow|sqrt|le|ge|in|mathbb|vec|overrightarrow|text|min|max|lim|int|sum)/.test(str)) {
          return '$' + str + '$';
        }
        return str;
      }

      function aiNote(slot, g) {
        App.clear(slot);
        var row = aiRowOf(slot);
        var earnedPts = row && row.points ? (Math.round(g.fraction * row.points * 100) / 100) : null;
        slot.appendChild(h('div', { class: 'alert ' + (g.fraction >= 0.5 ? 'good' : 'warn') },
          h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
            h('b', null, 'Gia sư AI chấm: ' + (earnedPts !== null ? (earnedPts + '/' + row.points + ' điểm · ') : '') + Math.round(g.fraction * 100) + '%'),
            h('span', { class: 'small muted' }, 'Đề xuất tự động bởi Gia sư AI')
          ),
          g.transcribed ? h('div', { class: 'essay-ai-read' }, h('b', null, 'Đọc từ ảnh bài làm: '), App.mdInline(fmtAiMath(g.transcribed))) : null,
          (Array.isArray(g.stepBreakdown) && g.stepBreakdown.length) ? h('ul', { class: 'small', style: { margin: '6px 0 0 18px', listStyle: 'none', paddingLeft: '0' } }, g.stepBreakdown.map(function (st) {
            var badgeTxt = st.status === 'ok' ? 'Đạt' : st.status === 'partial' ? 'Thiếu ý' : 'Sai';
            var badgeCls = st.status === 'ok' ? 'ok' : st.status === 'partial' ? 'warn' : 'bad';
            return h('li', { style: { marginBottom: '4px' } },
              h('span', { class: 'tag ' + badgeCls, style: { marginRight: '6px' } }, badgeTxt),
              h('b', null, (st.step || 'Bước') + ': '),
              App.mdInline(st.note || '')
            );
          })) : null,
          g.comment ? h('div', { style: { marginTop: '6px' } }, App.mdInline(g.comment)) : null,
          g.errors && g.errors.length ? h('ul', { class: 'small', style: { margin: '6px 0 0 18px' } }, g.errors.map(function (x) { return h('li', null, App.mdInline(x)); })) : null,
          g.nextTip ? h('div', { class: 'small', style: { marginTop: '6px', paddingTop: '6px', borderTop: '1px dashed var(--line)' } }, h('b', null, 'Mẹo EduSkills-VN: '), App.mdInline(g.nextTip)) : null,
          h('div', { class: 'row', style: { gap: '8px', marginTop: '8px', flexWrap: 'wrap' } },
            h('button', { class: 'btn sm pri', type: 'button', onclick: function () { openPhotoRegradeModal(slot, row); } }, App.icon('camera'), 'Chụp / Gửi lại ảnh để AI chấm'),
            h('button', { class: 'btn sm', type: 'button', onclick: function () { selfUI(slot, row); } }, 'Tự chấm lại')
          )
        ));
      }
      var rowOfSlot = new Map(); function aiRowOf(slot) { return rowOfSlot.get(slot); }
      function selfUI(slot, row) {
        App.clear(slot);
        var sel = h('select', { 'aria-label': 'Tự chấm' }, [0, 0.25, 0.5, 0.75, 1].map(function (f) { return h('option', { value: f }, 'Tự chấm: ' + Math.round(f * 100) + '% số điểm'); }));
        slot.appendChild(h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
          h('button', { class: 'btn sm pri', type: 'button', onclick: function () { openPhotoRegradeModal(slot, row); } }, App.icon('camera'), 'Chụp / Tải ảnh nhờ Gia sư AI chấm'),
          sel,
          h('button', { class: 'btn sm', type: 'button', onclick: function () { App.post('/api/attempts/' + p.id + '/self-grade', { questionId: row.question.id, fraction: Number(sel.value) }).then(function () { App.render(); }).catch(function (e) { App.toast(e.message, 'err'); }); } }, 'Lưu điểm tự chấm')
        ));
      }
      var rowsById = {}; r.rows.forEach(function (rw) { rowsById[rw.question.id] = rw; });
      r.rows.forEach(function (row) {
        var b = App.questionBlock({ position: row.position, points: row.points, question: row.question, saved: { answer: row.answer } }, { readOnly: true, result: { answer: row.answer, correct: row.correct, score: row.score, reveal: row.reveal }, onAsk: function (q) { App.go('#/tutor?q=' + q.id + (row.correct === false ? '&action=zero' : '')); }, onReport: true });
        if (row.question.type === 'essay') {
          var slot = h('div', { class: 'ai-grade', 'aria-live': 'polite' }); b.el.appendChild(slot);
          if (row.score === null) aiQueue.push({ row: row, slot: slot }); else aiSlots[row.question.id] = slot;
        }
        root.appendChild(b.el);
      });
      if (window.MTRemedialUI && MTRemedialUI.examResultBanner) {
        try {
          var rb = MTRemedialUI.examResultBanner(r);
          if (rb) root.insertBefore(rb, root.children[1] || null);
        } catch (_) {}
      }
      if (window.MTScores) root.insertBefore(MTScores.note(r), root.children[2] || null);
      if (window.MTEcoUI) { try { var ec = MTEcoUI.resultCard(r); if (ec) root.insertBefore(ec, root.children[3] || null); } catch (_) {} }
      aiQueue.forEach(function (x) { rowOfSlot.set(x.slot, x.row); x.slot.appendChild(h('div', { class: 'small muted' }, 'AI đang chấm câu tự luận…')); });
      App.get('/api/nd/ai-grades?attemptId=' + p.id).then(function (grRes) {
        var seenAi = {};
        (grRes && grRes.grades || []).forEach(function (g) {
          var sl = aiSlots[g.questionId];
          if (sl) {
            seenAi[g.questionId] = true;
            var row = r2row(g.questionId);
            rowOfSlot.set(sl, row);
            aiNote(sl, g);
          }
        });
        Object.keys(aiSlots).forEach(function (qid) {
          if (!seenAi[qid]) {
            var sl = aiSlots[qid];
            var row = r2row(qid);
            if (sl && row) { rowOfSlot.set(sl, row); selfUI(sl, row); }
          }
        });
      }).catch(function () {
        Object.keys(aiSlots).forEach(function (qid) {
          var sl = aiSlots[qid], row = r2row(qid);
          if (sl && row) { rowOfSlot.set(sl, row); selfUI(sl, row); }
        });
      });
      function r2row(qid) { return rowsById[qid]; }
      var chain = Promise.resolve(), graded = 0;
      aiQueue.forEach(function (x) {
        chain = chain.then(function () {
          return App.post('/api/nd/ai-grade', { attemptId: p.id, questionId: x.row.question.id }).then(function (g) { graded++; aiNote(x.slot, g); }).catch(function (e) {
            selfUI(x.slot, x.row); x.slot.insertBefore(h('div', { class: 'small muted', style: { marginBottom: '6px' } }, 'Chưa chấm được bằng AI: ' + e.message), x.slot.firstChild);
          });
        });
      });
      if (aiQueue.length) chain.then(function () {
        if (!graded || !root.isConnected) return;
        App.get('/api/attempts/' + p.id + '/result').then(function (r2) {
          if (!root.isConnected || !r2 || !r2.attempt) return;
          stat10.textContent = String(r2.attempt.score10).replace('.', ',');
          statRaw.textContent = (Math.round(r2.attempt.score * 100) / 100) + '/' + r2.attempt.maxScore;
          statRight.textContent = r2.rows.filter(function (x) { return x.correct; }).length + '/' + r2.rows.length;
          if (pendNote) {
            if (r2.pendingSelfGrade) pendNote.textContent = 'Có ' + r2.pendingSelfGrade + ' câu tự luận cần tự chấm; điểm chưa tính các câu này.';
            else pendNote.remove();
          }
          if (window.MTScores) MTScores.push(r2).catch(function () {});
          if (window.MTPlatform && window.MTPlatform.materialsRepo) {
            try {
              var lrn3 = window.MTPlatform.currentLearner();
              window.MTPlatform.materialsRepo.recordAttemptFromResult(lrn3.uid, lrn3.name, r2).catch(function () {});
            } catch (_) {}
          }
          App.toast('Đã cập nhật tổng điểm sau khi AI chấm tự luận', 'ok');
        }).catch(function () {});
      });
      return root;
    });
  });
})();
