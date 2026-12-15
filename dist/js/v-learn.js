(function () {
  'use strict';
  var h = App.h;
  function accTag(a) { if (a === null || a === undefined) return null; return h('span', { class: 'tag ' + (a >= 0.7 ? 'ok' : a >= 0.5 ? 'warn' : 'bad') }, App.pct(a)); }

  function lessonRow(l) {
    var stc = l.status === 'done' ? 'done' : l.status ? 'doing' : '';
    var hasV2 = !!(window.MT_LESSONS_V2 && window.MT_LESSONS_V2[l.code]);
    return h('a', { class: 'les', href: '#/lesson/' + l.code },
      h('span', { class: 'nm' }, h('span', { class: 'st ' + stc, 'aria-hidden': 'true' }, stc === 'done' ? App.icon('check') : null), h('span', null, l.name, h('span', { class: 'sr' }, l.status === 'done' ? ' (đã học)' : l.status ? ' (đang học)' : ' (chưa học)'))),
      h('span', { class: 'tags' }, hasV2 ? h('span', { class: 'tag ok' }, 'Mất gốc v2') : null, l.status === 'done' ? h('span', { class: 'tag ok' }, 'Đã học') : l.status ? h('span', { class: 'tag acc' }, 'Đang học') : null, accTag(l.accuracy), h('span', { class: 'tag' }, l.questions + ' câu')),
      h('span', { class: 'les-chv', 'aria-hidden': 'true' }, App.icon('right')));
  }
  function stOf(l) { return l.status === 'done' ? 'done' : l.status ? 'doing' : 'todo'; }

  App.route('/learn', function () {
    return App.get('/api/curriculum').then(function (r) {
      var root = h('div');
      var all = []; r.grades.forEach(function (g) { g.chapters.forEach(function (c) { c.lessons.forEach(function (l) { all.push(l); }); }); });
      var done = all.filter(function (l) { return l.status === 'done'; }).length, doing = all.filter(function (l) { return l.status && l.status !== 'done'; }).length;
      root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Học theo chương'), h('p', { class: 'muted' }, all.length + ' bài · ' + done + ' đã học · ' + doing + ' đang học')),
        h('div', { class: 'page-head-prog' }, h('div', { class: 'bar ok', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': all.length, 'aria-valuenow': done, 'aria-label': 'Tiến độ học' }, h('i', { style: { width: (all.length ? Math.round(100 * done / all.length) : 0) + '%' } })))));
      var f = { q: '', grade: 'all', status: 'all', sort: 'default' };
      var qin = h('input', { type: 'search', placeholder: 'Tìm bài hoặc chương…', 'aria-label': 'Tìm bài hoặc chương' });
      var sort = h('select', { 'aria-label': 'Sắp xếp' }, [['default', 'Thứ tự sách'], ['name', 'Tên A → Z'], ['acc', 'Độ chính xác thấp trước'], ['q', 'Nhiều câu nhất']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
      var tb = h('div', { class: 'toolbar' });
      function buildToolbar() {
        App.clear(tb);
        gradeSeg = App.seg([['all', 'Tất cả']].concat(r.grades.map(function (g) { return [String(g.grade), g.grade === 9 ? 'Nền tảng' : 'Lớp ' + g.grade]; })), f.grade, function (v) { f.grade = v; draw(); }, 'Lọc theo lớp');
        stSeg = App.seg([['all', 'Mọi trạng thái'], ['todo', 'Chưa học'], ['doing', 'Đang học'], ['done', 'Đã học']], f.status, function (v) { f.status = v; draw(); }, 'Lọc theo trạng thái');
        tb.appendChild(h('div', { class: 'search' }, App.icon('search'), qin));
        tb.appendChild(gradeSeg); tb.appendChild(stSeg); tb.appendChild(sort);
      }
      var gradeSeg, stSeg;
      buildToolbar();
      root.appendChild(tb);
      root.appendChild(h('div', { class: 'small muted', style: { marginBottom: '10px' } }, r.curricula.map(function (c) { return c.name + ' — ' + c.publisher; }).join('; '), '. Đây là tập con các bài đã có nội dung và câu hỏi đã kiểm chứng; thứ tự chương/bài có thể khác giữa các bộ sách.'));
      var list = h('div', { 'aria-live': 'polite' }); root.appendChild(list);
      function draw() {
        App.clear(list); var q = App.fold(f.q.trim()); var shown = 0;
        r.grades.forEach(function (g) {
          if (f.grade !== 'all' && String(g.grade) !== f.grade) return;
          var box = h('div', { class: 'stag' }); var gcount = 0;
          g.chapters.forEach(function (c) {
            var chapHit = q && App.fold(c.name).indexOf(q) >= 0;
            var ls = c.lessons.filter(function (l) { return (!q || chapHit || App.fold(l.name).indexOf(q) >= 0) && (f.status === 'all' || stOf(l) === f.status); });
            if (!ls.length) return;
            if (f.sort === 'name') ls = ls.slice().sort(function (x, y) { return x.name.localeCompare(y.name, 'vi'); });
            else if (f.sort === 'acc') ls = ls.slice().sort(function (x, y) { return (x.accuracy === null || x.accuracy === undefined ? 2 : x.accuracy) - (y.accuracy === null || y.accuracy === undefined ? 2 : y.accuracy); });
            else if (f.sort === 'q') ls = ls.slice().sort(function (x, y) { return y.questions - x.questions; });
            var dn = c.lessons.filter(function (l) { return l.status === 'done'; }).length;
            var card = h('section', { class: 'card chap' }, h('div', { class: 'chap-h' }, h('h3', null, c.name, ' ', h('span', { class: 'small muted', style: { fontWeight: 400 } }, 'Học kỳ ' + c.semester)),
              h('div', { class: 'meta' }, h('div', { class: 'bar ok' }, h('i', { style: { width: Math.round(100 * dn / c.lessons.length) + '%' } })), h('span', { class: 'small muted' }, dn + '/' + c.lessons.length))));
            ls.forEach(function (l) { card.appendChild(lessonRow(l)); gcount++; shown++; });
            box.appendChild(card);
          });
          if (gcount) { list.appendChild(h('div', { class: 'gh' }, h('h2', null, g.grade === 9 ? 'Nền tảng (THCS) – ôn lại từ gốc' : 'Lớp ' + g.grade))); list.appendChild(box); }
        });
        if (!shown) list.appendChild(h('div', { class: 'card' }, App.empty('search', 'Không tìm thấy bài phù hợp', 'Thử đặt lại toàn bộ bộ lọc hoặc đổi từ khóa tìm kiếm.', h('button', { class: 'btn sm pri', type: 'button', onclick: function () { qin.value = ''; f.q = ''; f.grade = 'all'; f.status = 'all'; f.sort = 'default'; sort.value = 'default'; buildToolbar(); draw(); } }, 'Đặt lại bộ lọc'))));
      }
      var tm; qin.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(function () { f.q = qin.value; draw(); }, 120); });
      sort.addEventListener('change', function () { f.sort = sort.value; draw(); });
      draw(); return root;
    });
  });

  App.route('/lesson/:code', function (p) {
    return App.get('/api/lessons/' + p.code).then(function (l) {
      var c = l.content; var root = h('div', { class: 'reading' });
      root.appendChild(h('div', { class: 'crumbs' }, h('a', { href: '#/learn' }, 'Học theo chương'), ' › ' + l.chapter.name));
      root.appendChild(h('h1', null, l.name));
      if (l.reviewSuggested.length || l.prereqNotTried.length) {
        var al = h('div', { class: 'alert warn' });
        if (l.reviewSuggested.length) al.appendChild(h('div', null, h('b', null, 'Nên ôn lại kiến thức nền: '), l.prereqs.filter(function (x) { return l.reviewSuggested.indexOf(x.code) >= 0; }).map(function (x) { return h('a', { href: '#/lesson/' + x.code, style: { marginRight: '10px', display: 'inline-block', padding: '8px 0' } }, x.name + ' (' + App.pct(x.accuracy) + ')'); })));
        if (l.prereqNotTried.length) al.appendChild(h('div', null, h('b', null, 'Bài tiên quyết bạn chưa luyện: '), l.prereqs.filter(function (x) { return l.prereqNotTried.indexOf(x.code) >= 0; }).map(function (x) { return h('a', { href: '#/lesson/' + x.code, style: { marginRight: '10px', display: 'inline-block', padding: '8px 0' } }, x.name); })));
        root.appendChild(al);
      } else if (l.prereqs.length) root.appendChild(h('p', { class: 'muted' }, 'Kiến thức cần có: ', l.prereqs.map(function (x) { return h('a', { href: '#/lesson/' + x.code, style: { marginRight: '10px', display: 'inline-block', padding: '8px 0' } }, x.name); })));
      var sec = function (title, node) { return h('section', { class: 'card lsec' }, h('h2', null, title), node); };
      root.appendChild(sec('Mục tiêu bài học', h('ul', { class: 'md' }, c.objectives.map(function (o) { return h('li', null, App.mdInline(o)); }))));
      var v2 = (window.MT_LESSONS_V2 || {})[p.code];
      if (v2) {
        root.appendChild(h('div', { class: 'alert info small' }, h('b', null, 'Bài viết lại cho người mất gốc. '), 'Ví dụ và đáp án đã được kiểm tra bằng chương trình; chưa có giáo viên rà soát. Hướng dẫn máy tính chỉ đối chiếu ở mức menu, chưa thử trên máy thật.'));
        if (v2.prereq && v2.prereq.length) root.appendChild(sec('Kiến thức cần biết trước khi học', h('ul', { class: 'md' }, v2.prereq.map(function (o) { return h('li', null, App.mdInline(o)); }))));
        root.appendChild(sec('Hiểu khái niệm từ đầu', h('div', null, v2.intro.map(function (t) { return App.md(t); }))));
        if (v2.symbols && v2.symbols.length) root.appendChild(sec('Ý nghĩa các ký hiệu', h('dl', { class: 'md', style: { margin: 0 } }, v2.symbols.map(function (t) { return h('div', { style: { marginBottom: '10px' } }, h('dt', null, h('b', null, App.mdInline(t.s))), h('dd', { style: { marginLeft: '14px', color: 'var(--muted)' } }, App.mdInline(t.d))); }))));
        if (v2.types && v2.types.length) root.appendChild(sec('Các dạng bài thường gặp', h('div', { class: 'col' }, v2.types.map(function (t) { return h('div', { class: 'card', style: { boxShadow: 'none' } }, h('b', null, App.mdInline(t.name)), h('p', { class: 'small muted' }, 'Dấu hiệu nhận biết: ', App.mdInline(t.signs)), h('ol', { class: 'md' }, t.method.map(function (m) { return h('li', null, App.mdInline(m)); }))); }))));
        root.appendChild(sec('Ví dụ mẫu – giải chi tiết, giải thích từng bước', h('div', { class: 'col' }, v2.examples.map(function (e, i) { return h('div', { class: 'qwrap', style: { border: '1px solid var(--line)', borderRadius: '14px', padding: '14px', background: 'var(--surface)' } }, h('div', { class: 'qhead' }, h('b', null, 'Ví dụ ' + (i + 1) + ': ' + e.title), h('span', { class: 'tag acc' }, e.level)), h('div', { class: 'qstem' }, App.md(e.q)), h('details', { class: 'acc-d' }, h('summary', null, 'Xem lời giải'), h('div', { class: 'body' }, h('ol', { class: 'md' }, e.steps.map(function (st) { return h('li', null, App.mdInline(st.do), h('div', { class: 'small muted' }, 'Vì sao: ', App.mdInline(st.why))); })), h('div', { class: 'final' }, h('b', null, 'Kết quả: '), App.mdInline(e.ans)), h('p', { class: 'small' }, h('b', null, 'Cách kiểm tra: '), App.mdInline(e.check))))); }))));
        if (v2.casio) root.appendChild(sec('Hướng dẫn máy tính Casio', h('div', null, h('p', null, h('b', null, 'Khi nào dùng: '), App.mdInline(v2.casio.when)), h('ol', { class: 'md' }, v2.casio.steps.map(function (m) { return h('li', null, App.mdInline(m)); })), h('p', { class: 'small muted' }, h('b', null, 'Giới hạn: '), App.mdInline(v2.casio.limit)))));
        root.appendChild(sec('Lỗi sai thường gặp (và cách tránh)', h('ul', { class: 'md' }, v2.mistakes.map(function (s) { return h('li', null, App.mdInline(s)); }))));
        root.appendChild(sec('Bài tập theo tầng – có đáp án', h('div', { class: 'col' }, Object.keys(v2.practice).map(function (tier) { return h('div', null, h('h3', null, tier), h('ol', { class: 'md' }, v2.practice[tier].map(function (x) { return h('li', null, App.mdInline(x.q), h('details', { class: 'acc-d' }, h('summary', null, 'Xem đáp án'), h('div', { class: 'body' }, h('b', null, 'Đáp án: '), App.mdInline(x.ans), h('div', { class: 'small muted' }, 'Gợi ý lời giải: ', App.mdInline(x.sol))))); }))); }))));
        root.appendChild(sec('Tự đánh giá mức độ hiểu bài', h('ul', { class: 'md' }, v2.selfcheck.map(function (x) { return h('li', null, App.mdInline(x.q), h('details', { class: 'acc-d' }, h('summary', null, 'Xem gợi ý'), h('div', { class: 'body' }, App.mdInline(x.a)))); }))));
      } else {
        root.appendChild(sec('Lý thuyết cơ bản', h('div', null, c.theory.map(function (t) { return App.md(t); }))));
      }
      if (c.terms && c.terms.length) root.appendChild(sec('Giải thích thuật ngữ bằng lời đơn giản', h('dl', { class: 'md', style: { margin: 0 } }, c.terms.map(function (t) { return h('div', { style: { marginBottom: '10px' } }, h('dt', null, h('b', null, App.mdInline(t.t))), h('dd', { style: { marginLeft: '14px', color: 'var(--muted)' } }, App.mdInline(t.d))); }))));
      if (c.formulas && c.formulas.length) root.appendChild(sec('Công thức cần nhớ', h('div', { class: 'col' }, c.formulas.map(function (f) { return h('div', { class: 'formula' }, h('div', { class: 'math-block' }, App.md('$$' + f.tex + '$$')), h('div', { class: 'small muted' }, 'Ý nghĩa: ', App.mdInline(f.meaning))); }))));
      // ví dụ động
      var exBox = h('div', null, App.loading(1));
      root.appendChild(sec('Ví dụ từ dễ đến khó (có lời giải 7 bước)', exBox));
      App.get('/api/lessons/' + p.code + '/examples').then(function (r) {
        App.clear(exBox);
        if (!r.examples.length) { exBox.appendChild(h('p', { class: 'muted' }, 'Bài này chưa có ví dụ tự động.')); return; }
        r.examples.forEach(function (e, i) {
          var qb = h('div', { class: 'qwrap', style: { border: '1px solid var(--line)', borderRadius: '14px', padding: '14px', background: 'var(--surface)' } }, h('div', { class: 'qhead' }, h('b', null, 'Ví dụ ' + (i + 1)), h('span', { class: 'tag acc' }, App.LEVELS[e.level])), h('div', { class: 'qstem' }, App.md(e.stem)), App.figure(e.figure));
          if (e.options) qb.appendChild(h('div', null, e.options.map(function (o, k) { return h('div', { class: 'opt' + (k === e.correct ? ' right' : ''), style: { cursor: 'default' } }, h('span', { class: 'L' }, 'ABCD'[k]), h('span', null, App.mdInline(o.text))); })));
          qb.appendChild(h('details', { class: 'acc-d' }, h('summary', null, 'Xem lời giải'), h('div', { class: 'body' }, App.solutionView({ solution: e.solution, verification: e.verification, finalMd: e.type === 'short' ? '$' + (e.answerDisplay || '') + '$' : '' }))));
          exBox.appendChild(qb);
        });
      }).catch(function (er) { App.clear(exBox).appendChild(App.errorBox(er)); });
      var pr = h('div', { class: 'grid g2' });
      l.availableTypes.forEach(function (t) { pr.appendChild(h('div', { class: 'card col', style: { boxShadow: 'none' } }, h('b', null, t.title), h('div', { class: 'row' }, t.types.map(function (x) { return h('span', { class: 'tag' }, App.TYPES[x]); })), h('a', { class: 'btn sm pri', href: '#/practice/' + l.code + '?problemType=' + t.problemType }, App.icon('target'), 'Luyện dạng này'))); });
      root.appendChild(sec('Luyện tập', l.availableTypes.length ? pr : h('p', { class: 'muted' }, 'Chưa có bộ câu hỏi cho bài này.')));
      root.appendChild(sec('Tóm tắt', h('ul', { class: 'md' }, c.summary.map(function (s) { return h('li', null, App.mdInline(s)); }))));
      if (!v2) root.appendChild(sec('Lỗi sai thường gặp', h('ul', { class: 'md' }, c.mistakes.map(function (s) { return h('li', null, App.mdInline(s)); }))));
      // điều hướng bài trước / sau (từ chương trình học)
      var nav = h('div', { class: 'lnav' }); root.appendChild(nav);
      App.get('/api/curriculum').then(function (cu) {
        var flat = []; cu.grades.forEach(function (g) { g.chapters.forEach(function (ch) { ch.lessons.forEach(function (x) { flat.push(x); }); }); });
        var i = flat.map(function (x) { return x.code; }).indexOf(p.code); if (i < 0) return;
        if (i > 0) nav.appendChild(h('a', { class: 'pv', href: '#/lesson/' + flat[i - 1].code, rel: 'prev' }, h('small', null, App.icon('left'), ' Bài trước'), h('b', null, flat[i - 1].name)));
        if (i < flat.length - 1) nav.appendChild(h('a', { class: 'nx', href: '#/lesson/' + flat[i + 1].code, rel: 'next' }, h('small', null, 'Bài sau ', App.icon('right')), h('b', null, flat[i + 1].name)));
      }).catch(function () {});
      var acts = h('div', { class: 'lactions' });
      acts.appendChild(h('a', { class: 'btn pri', href: '#/tutor?lesson=' + l.code }, App.icon('chat'), 'Hỏi gia sư AI'));
      if (App.state.user) {
        var isDone = l.progress && l.progress.status === 'done';
        var dn = h('button', { class: 'btn' + (isDone ? ' good' : ''), type: 'button', disabled: isDone || null, onclick: function () {
          App.btnBusy(dn, function () { return App.post('/api/lessons/' + l.code + '/progress', { status: 'done' }); }).then(function () {
            dn.disabled = true; dn.classList.add('good'); App.clear(dn).appendChild(App.icon('check')); dn.appendChild(document.createTextNode(' Đã hoàn thành'));
            App.toast('Đã đánh dấu hoàn thành', 'ok');
          }).catch(function (e) { App.toast(e.message, 'err'); });
        } }, App.icon('check'), isDone ? 'Đã hoàn thành' : 'Đã học xong');
        acts.appendChild(dn);
      }
      else acts.appendChild(h('a', { class: 'btn', href: '#/login' }, 'Đăng nhập để lưu tiến độ'));
      root.appendChild(acts);
      if (App.state.user) App.post('/api/lessons/' + l.code + '/progress', { status: 'started' }).catch(function () {});
      return root;
    });
  });

  // ---------- Chọn dạng luyện ----------
  App.route('/practice', function () {
    return App.get('/api/curriculum').then(function (r) {
      var root = h('div');
      if (!App.state.user && App.authNoticeBanner) root.appendChild(App.authNoticeBanner('Bạn đang xem danh sách dạng bài luyện tập. Đăng nhập hoặc đăng ký để bắt đầu giải câu hỏi và xem lời giải 7 bước.', '/practice'));
      root.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Luyện tập theo dạng toán'), h('p', { class: 'muted' }, 'Chọn một bài, rồi chọn dạng bài, mức độ và loại câu hỏi. Mỗi câu đều có lời giải 7 bước.'))));
      var g = h('div', { class: 'practice-g stag' });
      r.grades.forEach(function (gr) { gr.chapters.forEach(function (c) { var card = h('div', { class: 'card' }, h('b', null, (gr.grade === 9 ? 'Nền tảng' : 'Lớp ' + gr.grade) + ' · ' + c.name)); c.lessons.forEach(function (l) { card.appendChild(h('a', { class: 'les', href: '#/practice/' + l.code, onclick: function (ev) { if (!App.state.user) { ev.preventDefault(); App.requireAuth('Đăng nhập hoặc đăng ký tài khoản để luyện tập "' + l.name + '" và lưu độ chính xác.', '/practice/' + l.code); } } }, h('span', null, l.name), accTag(l.accuracy))); }); g.appendChild(card); }); });
      root.appendChild(g); return root;
    });
  });

  App.route('/practice/:code', function (p, q) {
    return App.get('/api/lessons/' + p.code).then(function (l) {
      var root = h('div'); var st = { problemType: q.problemType || '', level: Number(q.level) || 1, type: q.type || 'mcq' };
      root.appendChild(h('div', { class: 'crumbs' }, h('a', { href: '#/practice' }, 'Luyện tập'), ' › ', h('a', { href: '#/lesson/' + l.code }, l.name)));
      root.appendChild(h('h1', null, 'Luyện: ' + l.name));
      var ptSel = h('select', null, h('option', { value: '' }, 'Tất cả dạng'), l.availableTypes.map(function (t) { return h('option', { value: t.problemType, selected: st.problemType === t.problemType || null }, t.title); }));
      var lvSel = h('select', null, [1, 2, 3, 4].map(function (x) { return h('option', { value: x, selected: st.level === x || null }, App.LEVELS[x]); }));
      var tySel = h('select', null, ['mcq', 'tf', 'short'].map(function (x) { return h('option', { value: x, selected: st.type === x || null }, App.TYPES[x]); }));
      var area = h('div');
      root.appendChild(h('div', { class: 'card filters', style: { marginBottom: '14px' } }, App.field('Dạng bài', ptSel), App.field('Mức độ', lvSel), App.field('Loại câu', tySel), h('div', { class: 'go' }, h('button', { class: 'btn pri block', type: 'button', onclick: next }, App.icon('refresh'), 'Câu mới'))));
      root.appendChild(area);
      function next() {
        App.clear(area).appendChild(App.loading(1));
        App.get('/api/practice/next?lesson=' + p.code + '&problemType=' + encodeURIComponent(ptSel.value) + '&level=' + lvSel.value + '&type=' + tySel.value).then(function (qs) {
          App.clear(area); var cur = null; var checkBtn = h('button', { class: 'btn pri lg block', type: 'button', onclick: check }, App.icon('check'), 'Kiểm tra đáp án');
          var blk = App.questionBlock({ question: qs, saved: null }, { hints: true });
          function check() {
            var a = blk.getAnswer(); if (!a) { App.toast('Hãy chọn/nhập đáp án trước.', 'err'); return; }
            App.btnBusy(checkBtn, function () { return App.post('/api/practice/answer', { questionId: qs.id, answer: a }); }).then(function (r) {
              App.clear(area);
              var res = App.questionBlock({ question: qs, saved: { answer: a } }, { readOnly: true, result: { answer: a, correct: r.correct, score: null, reveal: r.reveal }, onAsk: function (qq) { App.go('#/tutor?q=' + qq.id + (r.correct ? '' : '&action=zero')); }, onReport: true });
              if (r.partial !== null) res.el.insertBefore(h('div', { class: 'tag warn' }, 'Đúng ' + r.partial + '/4 ý'), res.el.children[1]);
              area.appendChild(h('div', { class: 'alert ' + (r.correct ? 'good' : 'bad') }, r.correct ? 'Chính xác!' : 'Chưa đúng — hãy xem lời giải bên dưới rồi thử câu khác.'));
              area.appendChild(res.el); res.el.querySelector('details') && (res.el.querySelector('details').open = !r.correct);
              area.classList.remove('pg-in'); void area.offsetWidth; area.classList.add('pg-in');
              area.appendChild(h('button', { class: 'btn pri lg block', type: 'button', onclick: next }, 'Câu tiếp theo'));
            }).catch(function (e) { App.toast(e.message, 'err'); });
          }
          area.appendChild(blk.el); area.appendChild(checkBtn);
          area.classList.remove('pg-in'); void area.offsetWidth; area.classList.add('pg-in');
        }).catch(function (e) { App.clear(area).appendChild(App.errorBox(e, next)); });
      }
      next(); return root;
    });
  }, { auth: true });
})();
