(function () {
  'use strict';
  var h = App.h;

  function deskTile(icon, title, text, href) {
    return h('a', { class: 'tile', href: href },
      h('span', { class: 'ti', 'aria-hidden': 'true' }, App.icon(icon)),
      h('span', { class: 'col', style: { gap: '2px', minWidth: 0 } },
        h('b', null, title),
        h('span', { class: 'small muted' }, text)));
  }

  function buildStudyStyleSwitcher() {
    var UP = window.MTUserPalette;
    if (!UP || !UP.STUDY_STYLES) return null;
    var cur = UP.getStudyStyle ? UP.getStudyStyle() : 'phieu-thi';
    var bar = h('div', { class: 'study-style-bar', role: 'group', 'aria-label': 'Chọn phong cách bàn học' });
    var btns = UP.STUDY_STYLES.map(function (st) {
      var b = h('button', {
        type: 'button',
        class: 'study-style-btn',
        'data-style': st.id,
        'aria-pressed': String(st.id === cur),
        title: st.sub,
        onclick: function () {
          UP.setStudyStyle(st.id);
        }
      }, h('span', { class: 'study-style-dot', style: { background: st.dot }, 'aria-hidden': 'true' }), st.name);
      bar.appendChild(b);
      return b;
    });
    if (UP.onChange) {
      var unsub = UP.onChange(function (cfg) {
        if (!bar.isConnected) { unsub(); return; }
        var next = (cfg && cfg.studyStyle) || 'phieu-thi';
        btns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-style') === next)); });
      });
    }
    return bar;
  }

  App.route('/', function () {
    var u = App.state.user;
    var dashP = u ? App.get('/api/dashboard').catch(function () { return null; }) : Promise.resolve(null);

    return dashP.then(function (d) {
      var root = h('div');
      var todayStr = '';
      try {
        todayStr = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });
      } catch (_) {}

      // ---- 1. Hero Bàn học tập trung (1 hành động chính + 1 phụ + chuyển 3 phong cách)
      var inProg = d && d.inProgress && d.inProgress.attemptId;
      var priLabel = inProg
        ? 'Tiếp tục đề đang làm'
        : (u ? 'Hôm nay luyện gì?' : 'Bắt đầu luyện đề Lớp 12');
      var priHref = inProg
        ? ('#/attempt/' + inProg)
        : '#/exams/new';
      var secLabel = inProg ? 'Tạo đề mới' : 'Mở kho đề thi';
      var secHref = inProg ? '#/exams/new' : '#/exams';

      var greeting = u
        ? ('Bàn học của ' + (u.name || 'bạn'))
        : 'Bàn học ôn thi Toán THPT QG';
      var subText = inProg
        ? 'Bạn còn một bài thi đang làm dở. Mở lại đúng câu đang dừng hoặc tạo đề mới.'
        : 'Không quảng cáo, không popup. Tập trung tạo đề thi thử, luyện dạng bài và xem lời giải KaTeX từng bước.';

      var styleSwitcher = buildStudyStyleSwitcher();

      var stageEl = h('div', {
        class: 'hello-3d-stage',
        role: 'region',
        'aria-label': 'Mô hình hình học không gian 3D tương tác'
      });

      var helloMain = h('div', { class: 'hello-main' },
        todayStr ? h('div', { class: 'small muted', style: { marginBottom: '6px' } }, todayStr) : null,
        h('h1', null, greeting),
        h('p', { class: 'sub' }, subText),
        h('div', { class: 'cta-row' },
          h('a', { class: 'u425-go', href: priHref }, App.icon('play'), priLabel),
          h('a', { class: 'btn', href: secHref }, secLabel)
        ),
        styleSwitcher ? h('div', { class: 'row', style: { marginTop: '14px', gap: '10px', alignItems: 'center' } },
          h('span', { class: 'small muted' }, 'Kiểu bàn học:'),
          styleSwitcher
        ) : null
      );

      var hello = h('section', { class: 'hello ux u425-cd', 'aria-label': 'Bàn học hôm nay' },
        h('div', { class: 'hello-grid' }, helloMain, stageEl)
      );
      root.appendChild(hello);

      // ---- 1b. Chỉ số học tập nhanh (Lucian #426 Odometer Stats)
      if (d && window.LucianUI && LucianUI.statsCard) {
        var avgStat = (d.avgScore10 === null || d.avgScore10 === undefined)
          ? '0'
          : String(d.avgScore10).replace('.', ',') + '★';
        root.appendChild(LucianUI.statsCard([
          { value: String(d.attempts || 0), label: 'Lượt đề thi' },
          { value: String(d.questionsPracticed || 0) + '+', label: 'Câu đã luyện' },
          { value: avgStat, label: 'Điểm TB /10' }
        ]));
      }

      // ---- 2. Tiến độ & Bài đang dở (gọn 2 thẻ, không nhồi 4 KPI)
      var dashEl = h('div', { class: 'dash' });
      var hasActivity = !!(d && (d.attempts > 0 || d.questionsPracticed > 0 || d.lessonsStarted > 0));

      if (d && hasActivity) {
        var pct = d.lessonsTotal ? Math.round(100 * (d.lessonsStarted || 0) / d.lessonsTotal) : 0;
        var avgTxt = (d.avgScore10 === null || d.avgScore10 === undefined) ? '–' : String(d.avgScore10).replace('.', ',') + '/10';
        var weak = (d.weakest && d.weakest.length) ? d.weakest[0] : null;

        var progCard = h('section', { class: 'card col', 'aria-label': 'Tiến độ ôn thi' },
          h('div', { class: 'row sp' },
            h('h2', { style: { margin: 0 } }, 'Tiến độ ôn thi'),
            h('span', { class: 'tag' }, (d.attempts || 0) + ' lượt đề · TB ' + avgTxt)
          ),
          h('div', { class: 'row', style: { gap: '16px', flexWrap: 'nowrap', marginTop: '8px' } },
            h('div', { class: 'ring', style: { '--p': pct }, role: 'img', 'aria-label': pct + '% bài học đã mở' }, h('b', null, pct + '%')),
            h('div', { class: 'col', style: { gap: '4px', minWidth: 0 } },
              h('b', null, (d.lessonsStarted || 0) + '/' + (d.lessonsTotal || 0) + ' chuyên đề đã mở'),
              h('div', { class: 'small muted' }, (d.questionsPracticed || 0) + ' câu đã luyện' + (weak ? (' · Cần ôn: ' + weak.name) : ''))
            )
          ),
          h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } },
            weak ? h('a', { class: 'btn sm pri', href: '#/practice/' + weak.code }, 'Ôn ' + weak.name) : null,
            h('a', { class: 'btn sm', href: '#/stats' }, App.icon('chart'), 'Thống kê chi tiết')
          )
        );
        dashEl.appendChild(progCard);

        var recCard = h('section', { class: 'card col', 'aria-label': 'Bài học gần đây' },
          h('h2', { style: { margin: 0 } }, 'Bài học gần đây'),
          (d.recentLessons && d.recentLessons.length)
            ? h('div', { class: 'list-links', style: { marginTop: '8px' } },
                d.recentLessons.slice(0, 3).map(function (l) {
                  return h('a', { href: '#/lesson/' + l.code },
                    App.icon('book'),
                    h('span', { style: { flex: 1, minWidth: 0 } }, l.name),
                    App.icon('right'));
                })
              )
            : App.empty('book', 'Chưa mở bài học nào', 'Chọn một chuyên đề Lớp 12 để xem lý thuyết và ví dụ từng bước.', h('a', { class: 'btn sm pri', href: '#/learn' }, 'Mở danh sách bài học'))
        );
        dashEl.appendChild(recCard);
      } else if (u) {
        dashEl.appendChild(h('section', { class: 'card col', 'aria-label': 'Bắt đầu phiên đầu tiên' },
          h('h2', { style: { margin: 0 } }, 'Phiên ôn 15 phút đầu tiên'),
          h('p', { class: 'small muted', style: { margin: '4px 0 12px' } }, 'Làm thử 10 câu Lớp 12 để hệ thống đo điểm mạnh và gợi ý đúng phần cần ôn.'),
          h('div', { class: 'row', style: { gap: '8px' } },
            h('a', { class: 'btn pri', href: '#/exams/new' }, 'Tạo đề 15 phút'),
            h('a', { class: 'btn', href: '#/learn' }, 'Học theo chuyên đề')
          )
        ));
        dashEl.appendChild(h('section', { class: 'card col', 'aria-label': 'Tải đề của bạn' },
          h('h2', { style: { margin: 0 } }, 'Có sẵn đề PDF hoặc Word?'),
          h('p', { class: 'small muted', style: { margin: '4px 0 12px' } }, 'Tải đề trường hoặc ma trận lên để tách câu hỏi tự động và làm bài bấm giờ.'),
          h('div', null, h('a', { class: 'btn', href: '#/materials' }, App.icon('blueprint'), 'Tải đề lên bàn học'))
        ));
      } else {
        dashEl.appendChild(h('section', { class: 'card wide row sp', 'aria-label': 'Lưu tiến độ' },
          h('div', { class: 'col', style: { gap: '4px' } },
            h('b', null, 'Đăng nhập để lưu bài đang làm dở & lỗi hay gặp'),
            h('span', { class: 'small muted' }, 'Bạn có thể xem trước giao diện và cấu trúc đề; đăng nhập khi bắt đầu làm bài hoặc lưu kết quả.')
          ),
          h('div', { class: 'row', style: { gap: '8px' } },
            h('a', { class: 'btn pri', href: '#/login' }, 'Đăng nhập'),
            h('a', { class: 'btn', href: '#/register' }, 'Đăng ký')
          )
        ));
      }
      root.appendChild(dashEl);

      // ---- 2b. Điểm nhấn: Giám sát Phòng thi & Phát hiện Gian lận AI (Báo trực tiếp Nhà trường & Giáo viên)
      var proctorSpotlight = h('section', { class: 'card po-home-spotlight', 'aria-label': 'Giám sát phòng thi và phát hiện gian lận AI' },
        h('div', { class: 'po-home-main' },
          h('div', { class: 'po-home-ic', 'aria-hidden': 'true' }, App.icon('shield')),
          h('div', { class: 'col', style: { gap: '4px', minWidth: 0 } },
            h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
              h('span', { class: 'tag bad' }, 'Chống gian lận điện thoại'),
              h('span', { class: 'tag acc' }, 'Admin · Nhà trường · Giáo viên')
            ),
            h('h2', { style: { margin: '2px 0 0' } }, 'Phát hiện Gian lận Thi cử & Giám sát Cả Phòng học'),
            h('p', { class: 'small muted', style: { margin: 0 } },
              'Thấy điện thoại trong khung hình = lập biên bản tức thì kèm ảnh bằng chứng đóng khung, gửi trực tiếp về cả Giáo viên coi thi lẫn Gmail Nhà trường.')
          )
        ),
        h('div', { class: 'po-home-acts' },
          h('a', { class: 'btn pri', href: '#/cheat' }, App.icon('shield'), 'Mở Giám sát AI'),
          h('a', { class: 'btn', href: '#/cheat?tab=classroom' }, App.icon('video'), 'Giám sát phòng học'),
          h('a', { class: 'btn', href: '#/cheat?tab=org' }, App.icon('mail'), 'Nhà trường & GV')
        )
      );
      root.appendChild(proctorSpotlight);

      // ---- 3. Công cụ trên bàn học (gọn, không phô trương)
      root.appendChild(h('h2', { style: { margin: '22px 0 10px' } }, 'Công cụ trên bàn học'));
      var t = h('div', { class: 'tiles' });
      t.appendChild(deskTile('blueprint', 'Tải đề & Tạo đề mới', 'Nạp đề .docx, .pdf hoặc ma trận để làm bài bấm giờ.', '#/materials'));
      t.appendChild(deskTile('list', 'Kho 55 công thức', 'Tra cứu nhanh công thức kèm điều kiện áp dụng.', '#/formulas'));
      t.appendChild(deskTile('bulb', 'Gia sư AI từng bước', 'Hỏi chỗ chưa hiểu, kiểm tra bước giải hoặc chấm ảnh tự luận.', '#/tutor'));
      t.appendChild(deskTile('target', 'Phòng khắc phục & Thư viện', 'Ôn lại dạng hay sai hoặc mở không gian 3D sau giờ học.', '#/remedial'));
      if (window.LucianUI && LucianUI.enhanceSpotlightGrid) LucianUI.enhanceSpotlightGrid(t);
      root.appendChild(t);

      // Stagger entrance & Three.js 3D hero / subtle tilt
      var animTargets = root.querySelectorAll('.dash .card, .tiles .tile');
      for (var ai = 0; ai < animTargets.length; ai++) {
        animTargets[ai].classList.add('mt-stagger-in');
        animTargets[ai].style.setProperty('--stagger-i', String(ai));
      }
      if (window.MTHero3D) {
        if (window.MTHero3D.mount) window.MTHero3D.mount(stageEl);
        if (window.MTHero3D.attachCardTilt) window.MTHero3D.attachCardTilt(root);
      }

      return root;
    });
  });
})();
