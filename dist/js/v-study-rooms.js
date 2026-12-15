/*
 * v-study-rooms.js — Không gian "Phòng học nhóm" (#/rooms & #/room/:id)
 * Hỗ trợ:
 *   - Tạo phòng học nhóm Công khai hoặc Riêng tư (mã 6 ký tự), ghim đề thi giải chung
 *   - Gọi thoại & Camera nhiều người (WebRTC Mesh qua tín hiệu Firestore / BroadcastChannel)
 *   - Chia sẻ màn hình máy tính (getDisplayMedia + âm thanh hệ thống, tự động phóng Spotlight & Toàn màn hình)
 *   - Bảng nháp Toán đồng bộ thời gian thực (lưới tọa độ Oxy, bút màu, tẩy)
 *   - Chat công thức KaTeX ($...$), Giơ tay phát biểu, Đồng hồ Pomodoro nhóm & Thanh gọi thu nhỏ khi sang làm đề
 */
(function () {
  'use strict';
  var h = App.h;

  function getCore() {
    return window.MTStudyRoomCore;
  }

  function currentLearner() {
    if (window.MTPlatform && window.MTPlatform.currentLearner) {
      return window.MTPlatform.currentLearner();
    }
    var u = App.state.user || {};
    var pf = u.profile || {};
    return {
      uid: String(u.uid || u.id || 'guest_local'),
      name: String(u.name || 'Học sinh'),
      className: String(pf.className || ''),
      avatarUrl: String(u.avatarUrl || pf.avatarUrl || '')
    };
  }

  var sharedTransport = null;
  function getTransport() {
    if (sharedTransport) return sharedTransport;
    var Core = getCore();
    sharedTransport = Core.createHybridSignalingTransport({
      isCloudReady: function () {
        return !!(window.MTCloud && window.MTCloud.firebaseReady && window.MTCloud.firebaseReady() && window.MTCloud.state && window.MTCloud.state.user);
      },
      getFsApi: function () {
        return window.MTCloud.init().then(function () { return window.MTCloud.fsApi(); });
      }
    });
    return sharedTransport;
  }

  // Giữ phiên gọi đang hoạt động kể cả khi người dùng mở sang trang Đề thi / Công thức để vừa gọi vừa giải đề
  var activeCall = {
    session: null,
    roomDoc: null,
    startedAt: 0,
    remoteStreams: {},
    localPreviewStream: null,
    localMeta: { isScreen: false, camOn: false, micOn: false },
    miniEl: null,
    miniTimer: null
  };

  function buildRoomInviteUrl(roomDoc) {
    var base = (typeof location !== 'undefined' && location.origin && location.origin !== 'null')
      ? (location.origin + location.pathname)
      : '';
    var q = roomDoc.visibility === 'private' && roomDoc.code ? ('?code=' + encodeURIComponent(roomDoc.code)) : '';
    return base + '#/room/' + encodeURIComponent(roomDoc.id) + q;
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch (_) {
      return false;
    }
  }

  function ensureMiniCallBar() {
    var inRoomPage = /^#\/room\//.test(location.hash || '');
    if (!activeCall.session || activeCall.session.isClosed() || inRoomPage) {
      if (activeCall.miniEl) {
        activeCall.miniEl.remove();
        activeCall.miniEl = null;
      }
      if (activeCall.miniTimer) {
        clearInterval(activeCall.miniTimer);
        activeCall.miniTimer = null;
      }
      return;
    }

    if (!activeCall.miniEl) {
      var timeSpan = h('span', { class: 'muted sr-mini-time' }, '00:00');
      var micBtn = h('button', {
        type: 'button',
        class: 'btn sm sr-mini-mic',
        'aria-label': activeCall.localMeta.micOn ? 'Tắt Mic' : 'Bật Mic',
        onclick: function () {
          if (!activeCall.session) return;
          activeCall.session.toggleMic().then(function (on) {
            micBtn.textContent = '';
            micBtn.setAttribute('aria-label', on ? 'Tắt Mic' : 'Bật Mic');
            micBtn.appendChild(App.icon(on ? 'mic' : 'micoff'));
            micBtn.appendChild(h('span', { class: 'sr-mini-lbl' }, on ? 'Mic bật' : 'Mic tắt'));
          }).catch(function (e) { App.toast(e.message, 'err'); });
        }
      }, App.icon(activeCall.localMeta.micOn ? 'mic' : 'micoff'), h('span', { class: 'sr-mini-lbl' }, activeCall.localMeta.micOn ? 'Mic bật' : 'Mic tắt'));

      var backBtn = h('button', {
        type: 'button',
        class: 'btn sm pri sr-mini-back',
        onclick: function () {
          if (activeCall.roomDoc) App.go('#/room/' + encodeURIComponent(activeCall.roomDoc.id));
        }
      }, App.icon('video'), h('span', null, 'Về phòng', h('span', { class: 'sr-mini-long' }, ' gọi')));

      var hangBtn = h('button', {
        type: 'button',
        class: 'btn sm bad sr-mini-hang',
        'aria-label': 'Rời phòng gọi',
        title: 'Rời phòng gọi',
        onclick: function () {
          hangupActiveCall(false);
        }
      }, App.icon('phoneoff'));

      var titleTxt = (activeCall.roomDoc && activeCall.roomDoc.title) || 'Phòng học nhóm';
      var bar = h('div', { class: 'sr-mini-bar', role: 'region', 'aria-label': 'Cuộc gọi nhóm đang diễn ra' },
        h('b', { class: 'sr-mini-title' }, titleTxt),
        timeSpan,
        micBtn,
        backBtn,
        hangBtn
      );
      document.body.appendChild(bar);
      activeCall.miniEl = bar;

      var tick = function () {
        var sec = Math.max(0, Math.floor((Date.now() - (activeCall.startedAt || Date.now())) / 1000));
        timeSpan.textContent = App.mmss(sec);
      };
      tick();
      activeCall.miniTimer = setInterval(tick, 1000);
    }
  }

  window.addEventListener('hashchange', ensureMiniCallBar);

  // Vẫn giữ âm thanh phát ra qua thẻ <audio> ẩn khi người dùng chuyển sang trang khác làm bài
  var hiddenAudioHost = null;
  function syncBackgroundAudioElements() {
    if (!hiddenAudioHost) {
      hiddenAudioHost = h('div', { id: 'sr-bg-audio', style: { display: 'none' } });
      document.body.appendChild(hiddenAudioHost);
    }
    var activeUids = Object.keys(activeCall.remoteStreams);
    Array.prototype.slice.call(hiddenAudioHost.querySelectorAll('audio')).forEach(function (el) {
      if (activeUids.indexOf(el.getAttribute('data-uid')) < 0) el.remove();
    });
    activeUids.forEach(function (uid) {
      var st = activeCall.remoteStreams[uid];
      if (!st) return;
      var el = hiddenAudioHost.querySelector('audio[data-uid="' + uid + '"]');
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.playsInline = true;
        el.setAttribute('data-uid', uid);
        hiddenAudioHost.appendChild(el);
      }
      if (el.srcObject !== st) {
        el.srcObject = st;
        el.play().catch(function () {});
      }
    });
  }

  async function hangupActiveCall(endForAll) {
    var sess = activeCall.session;
    activeCall.session = null;
    activeCall.roomDoc = null;
    activeCall.remoteStreams = {};
    activeCall.localPreviewStream = null;
    if (hiddenAudioHost) App.clear(hiddenAudioHost);
    ensureMiniCallBar();
    if (sess) {
      await sess.leave(!!endForAll);
    }
  }

  // Hàm tạo nhanh phòng học từ bất kỳ trang nào (#/chat, #/shared-exam/:id, v.v.)
  async function createQuickStudyRoom(opts) {
    opts = opts || {};
    var me = currentLearner();
    var transport = getTransport();
    var created = await transport.createRoom({
      title: opts.title || ('Học nhóm cùng ' + me.name),
      topic: opts.topic || 'Thảo luận & Giải đề Toán',
      grade: opts.grade || 12,
      visibility: opts.visibility || 'public',
      hostUid: me.uid,
      hostName: me.name,
      maxMembers: opts.maxMembers || 6,
      pinnedExamId: opts.pinnedExamId || '',
      pinnedExamTitle: opts.pinnedExamTitle || ''
    });
    return created;
  }

  // =========================================================================
  // TUYẾN 1: SẢNH PHÒNG HỌC NHÓM (#/rooms)
  // =========================================================================
  App.route('/rooms', function (_params, query) {
    var Core = getCore();
    var me = currentLearner();
    var transport = getTransport();
    var repo = window.MTPlatform && window.MTPlatform.materialsRepo;

    return Promise.all([
      transport.listRooms(me.uid).catch(function () { return []; }),
      repo ? repo.listExams(me.uid, { scope: 'all' }).catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (resArr) {
      var rooms = resArr[0] || [];
      var availExams = resArr[1] || [];

      var root = h('div', { class: 'sr-page' });
      if (!App.state.user && App.authNoticeBanner) root.appendChild(App.authNoticeBanner('Bạn đang xem giao diện Phòng học nhóm. Đăng nhập hoặc đăng ký để tạo phòng gọi video, chia sẻ màn hình và học cùng bạn bè.', '/rooms'));
      root.appendChild(h('div', { class: 'page-head' },
        h('div', null,
          h('h1', null, 'Phòng học nhóm'),
          h('p', { class: 'sr-sub' }, 'Mở phòng gọi thoại, bật camera, chia sẻ màn hình máy tính (trình duyệt, đề thi, GeoGebra, Casio), vẽ bảng nháp Toán và giải đề trực tiếp cùng bạn bè.')
        ),
        activeCall.session && activeCall.roomDoc
          ? h('a', { class: 'btn pri', href: '#/room/' + encodeURIComponent(activeCall.roomDoc.id) }, App.icon('video'), 'Quay lại phòng đang gọi')
          : null
      ));

      // ---- Bàn tạo phòng mới & Nhập mã vào phòng
      var titleInp = h('input', {
        type: 'text',
        maxlength: 120,
        value: query.title || '',
        placeholder: 'Ví dụ: Giải đề Đạo hàm Lớp 12 tối nay'
      });
      var presetChips = h('div', { class: 'quick-chips', 'aria-label': 'Chủ đề gợi ý' },
        ['Giải đề chuẩn THPT 2025', 'Ôn Ứng dụng đạo hàm Lớp 12', 'Hình không gian Oxyz', 'Chữa câu sai Luyện 10x'].map(function (txt) {
          return h('button', { type: 'button', onclick: function () { titleInp.value = txt; titleInp.focus(); } }, txt);
        })
      );

      var gradeSel = h('select', null,
        [12, 11, 10, 9].map(function (g) { return h('option', { value: g }, 'Toán Lớp ' + g); })
      );
      var maxSel = h('select', null,
        [2, 4, 6, 8].map(function (n) { return h('option', { value: n, selected: n === 6 || null }, 'Tối đa ' + n + ' người'); })
      );
      var examSel = h('select', null,
        [h('option', { value: '' }, 'Không ghim đề cố định')].concat(
          availExams.slice(0, 25).map(function (ex) {
            return h('option', { value: ex.id, selected: query.examId === ex.id || null }, ex.title);
          })
        )
      );

      var chosenVis = query.visibility === 'private' ? 'private' : 'public';
      var visBtns = {};
      var visGrid = h('div', { class: 'sr-vis-grid', role: 'group', 'aria-label': 'Chế độ phòng học' });
      [
        ['public', 'globe', 'Công khai', 'Hiện ở sảnh để bạn học vào cùng ngay.'],
        ['private', 'lock', 'Riêng tư (Mã 6 ký tự)', 'Chỉ người có mã phòng hoặc link mời mới vào được.']
      ].forEach(function (v) {
        var b = h('button', {
          type: 'button',
          class: 'sr-vis-btn',
          'data-vis': v[0],
          'aria-pressed': String(chosenVis === v[0]),
          onclick: function () {
            chosenVis = v[0];
            Object.keys(visBtns).forEach(function (k) { visBtns[k].setAttribute('aria-pressed', String(chosenVis === k)); });
          }
        }, App.icon(v[1]), h('span', null, h('strong', null, v[2]), h('small', null, v[3])));
        visBtns[v[0]] = b;
        visGrid.appendChild(b);
      });

      var startMicChk = h('input', { type: 'checkbox', checked: true });
      var startCamChk = h('input', { type: 'checkbox' });

      var createBtn = h('button', {
        type: 'button',
        class: 'btn pri lg',
        onclick: function () {
          if (App.requireAuth && !App.requireAuth('Đăng nhập hoặc đăng ký tài khoản để tạo phòng học nhóm và gọi video.', '/rooms')) return;
          App.btnBusy(createBtn, function () {
            var pickedEx = availExams.find(function (x) { return x.id === examSel.value; });
            return createQuickStudyRoom({
              title: titleInp.value.trim() || ('Phòng học của ' + me.name),
              topic: 'Toán Lớp ' + gradeSel.value,
              grade: Number(gradeSel.value) || 12,
              visibility: chosenVis,
              maxMembers: Number(maxSel.value) || 6,
              pinnedExamId: pickedEx ? pickedEx.id : '',
              pinnedExamTitle: pickedEx ? pickedEx.title : ''
            });
          }).then(function (room) {
            try {
              sessionStorage.setItem('mt_sr_join_prefs', JSON.stringify({
                mic: !!startMicChk.checked,
                cam: !!startCamChk.checked
              }));
            } catch (_) {}
            var qStr = room.visibility === 'private' ? ('?code=' + encodeURIComponent(room.code)) : '';
            App.go('#/room/' + encodeURIComponent(room.id) + qStr);
          }).catch(function (e) { App.toast(e.message || 'Không tạo được phòng học.', 'err'); });
        }
      }, App.icon('video'), 'Mở phòng & Bắt đầu gọi');

      var createPanel = h('section', { class: 'sr-panel', 'aria-label': 'Tạo phòng học nhóm mới' },
        h('h2', null, 'Tạo phòng học nhóm mới'),
        presetChips,
        App.field('Tên phòng / Mục tiêu buổi học', titleInp),
        h('div', { class: 'grid g3' },
          App.field('Khối lớp', gradeSel),
          App.field('Quy mô nhóm', maxSel),
          App.field('Ghim đề thi cùng giải', examSel)
        ),
        App.field('Quyền tham gia', visGrid),
        h('div', { class: 'row', style: { gap: '16px', flexWrap: 'wrap' } },
          h('label', { class: 'row small', style: { gap: '6px', cursor: 'pointer' } }, startMicChk, 'Bật sẵn Micro khi vào'),
          h('label', { class: 'row small', style: { gap: '6px', cursor: 'pointer' } }, startCamChk, 'Bật sẵn Camera khi vào')
        ),
        h('div', { class: 'row' }, createBtn)
      );

      // ---- Cột phải: Vào nhanh bằng Mã phòng 6 ký tự
      var codeInp = h('input', {
        type: 'text',
        class: 'sr-code-input',
        maxlength: 8,
        placeholder: 'VD: K8P4M2',
        'aria-label': 'Mã phòng 6 ký tự'
      });
      var joinCodeBtn = h('button', {
        type: 'button',
        class: 'btn pri',
        onclick: function () {
          if (App.requireAuth && !App.requireAuth('Đăng nhập hoặc đăng ký tài khoản để tham gia phòng học nhóm.', '/rooms')) return;
          var code = Core.normalizeRoomCode(codeInp.value);
          if (code.length < 4) {
            App.toast('Hãy nhập mã phòng hợp lệ (ví dụ K8P4M2).', 'err');
            codeInp.focus();
            return;
          }
          App.btnBusy(joinCodeBtn, function () {
            return transport.findRoomByCode(code);
          }).then(function (found) {
            if (!found) {
              App.toast('Không tìm thấy phòng đang mở với mã "' + code + '".', 'err');
              return;
            }
            App.go('#/room/' + encodeURIComponent(found.id) + '?code=' + encodeURIComponent(code));
          }).catch(function (e) { App.toast(e.message, 'err'); });
        }
      }, App.icon('right'), 'Vào phòng');

      codeInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); joinCodeBtn.click(); }
      });

      var joinPanel = h('section', { class: 'sr-panel', 'aria-label': 'Vào phòng bằng mã mời' },
        h('h2', null, 'Vào nhanh bằng mã mời'),
        h('p', { class: 'small muted', style: { margin: 0 } }, 'Nhập mã 6 ký tự bạn bè gửi để vào thẳng phòng học riêng tư hoặc công khai:'),
        h('div', { class: 'sr-code-form' }, codeInp, joinCodeBtn),
        h('div', { class: 'sr-feature-list' },
          h('div', { class: 'sr-feature-item' }, App.icon('screen'), h('span', null, 'Chia sẻ toàn màn hình máy tính, cửa sổ ứng dụng hoặc tab kèm âm thanh')),
          h('div', { class: 'sr-feature-item' }, App.icon('pen'), h('span', null, 'Bảng nháp hệ trục Oxy vẽ tay đồng bộ trực tiếp giữa các thành viên')),
          h('div', { class: 'sr-feature-item' }, App.icon('file'), h('span', null, 'Giữ cuộc gọi thoại ngay cả khi chuyển sang trang làm đề thi chung'))
        )
      );

      root.appendChild(h('div', { class: 'sr-lobby-top' }, createPanel, joinPanel));

      // ---- Danh sách phòng đang mở
      var listHost = h('div');
      function renderRoomList(items) {
        App.clear(listHost);
        if (!items.length) {
          listHost.appendChild(h('div', { class: 'card' },
            App.empty('video', 'Chưa có phòng công khai nào đang mở', 'Hãy bấm "Mở phòng & Bắt đầu gọi" ở trên rồi gửi mã phòng hoặc link mời cho nhóm bạn cùng vào học.')
          ));
          return;
        }
        var grid = h('div', { class: 'sr-room-list' });
        items.forEach(function (rm) {
          var isMine = String(rm.hostUid) === String(me.uid);
          grid.appendChild(h('article', { class: 'sr-room-card' },
            h('div', { class: 'row sp', style: { gap: '6px', flexWrap: 'wrap' } },
              h('span', { class: 'tag ' + (rm.visibility === 'public' ? 'ok' : '') }, rm.visibility === 'public' ? ('Công khai · Lớp ' + (rm.grade || 12)) : 'Riêng tư · Phòng của bạn'),
              rm.activeScreenUid ? h('span', { class: 'tag ok' }, App.icon('screen'), ' Đang chia sẻ màn hình') : h('span', { class: 'tag' }, (rm.memberCount || 1) + '/' + (rm.maxMembers || 6) + ' người')
            ),
            h('h3', { class: 'sr-room-title' }, rm.title),
            h('div', { class: 'sr-room-meta' },
              h('span', null, 'Chủ phòng: ' + (rm.hostName || 'Học sinh') + (isMine ? ' (Bạn)' : '')),
              h('span', null, '· Mã: ' + rm.code),
              rm.pinnedExamTitle ? h('span', null, '· Đề ghim: ' + rm.pinnedExamTitle) : null
            ),
            h('div', { class: 'row', style: { gap: '8px', marginTop: 'auto', paddingTop: '6px' } },
              h('a', {
                class: 'btn sm pri',
                href: '#/room/' + encodeURIComponent(rm.id) + (rm.visibility === 'private' ? ('?code=' + encodeURIComponent(rm.code)) : '')
              }, App.icon('video'), 'Vào học cùng'),
              h('button', {
                type: 'button',
                class: 'btn sm',
                onclick: function () {
                  copyToClipboard(buildRoomInviteUrl(rm)).then(function () {
                    App.toast('Đã sao chép link mời phòng "' + rm.title + '"!', 'ok');
                  });
                }
              }, App.icon('send'), 'Sao chép link')
            )
          ));
        });
        listHost.appendChild(grid);
      }

      var refreshBtn = h('button', {
        type: 'button',
        class: 'btn sm',
        onclick: function () {
          App.btnBusy(refreshBtn, function () { return transport.listRooms(me.uid); }).then(renderRoomList);
        }
      }, App.icon('refresh'), 'Làm mới danh sách');

      root.appendChild(h('div', { class: 'row sp', style: { flexWrap: 'wrap', gap: '8px' } },
        h('h2', { style: { margin: 0 } }, 'Phòng học đang mở (' + rooms.length + ')'),
        refreshBtn
      ));
      root.appendChild(listHost);
      renderRoomList(rooms);

      return root;
    });
  });

  // =========================================================================
  // TUYẾN 2: PHÒNG GỌI HỌC NHÓM & CHIA SẺ MÀN HÌNH (#/room/:id)
  // =========================================================================
  function createMathWhiteboardWidget(session) {
    var wrap = h('div', { class: 'sr-board-wrap' });
    var showGrid = true;
    var activeTool = 'pen';
    var activeColor = '#2550D6';
    var strokes = [];
    var currentPoints = null;

    var canvas = h('canvas', { width: 1200, height: 680, 'aria-label': 'Bảng nháp Toán chung' });
    var canvasBox = h('div', { class: 'sr-canvas-box with-grid' }, canvas);
    var ctx = canvas.getContext('2d');

    function drawSingleStroke(st) {
      if (!st || !st.points || !st.points.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (st.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = 24;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else if (st.tool === 'highlight') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 16;
        ctx.strokeStyle = st.color || '#F59E0B';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.lineWidth = st.width || 3;
        ctx.strokeStyle = st.color || '#2550D6';
      }
      ctx.beginPath();
      st.points.forEach(function (pt, idx) {
        var x = pt[0] * canvas.width;
        var y = pt[1] * canvas.height;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (st.points.length === 1) {
        ctx.lineTo(st.points[0][0] * canvas.width + 0.5, st.points[0][1] * canvas.height + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }

    function redrawAll() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (showGrid) {
        // Vẽ lưới ô vuông và trục tọa độ Oxy trực tiếp trên canvas để tỉ lệ chuẩn xác theo bảng
        ctx.save();
        ctx.strokeStyle = 'rgba(37, 80, 214, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var gx = 0; gx <= canvas.width; gx += 30) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, canvas.height);
        }
        for (var gy = 0; gy <= canvas.height; gy += 30) {
          ctx.moveTo(0, gy);
          ctx.lineTo(canvas.width, gy);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(17, 24, 39, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.moveTo(canvas.width / 2, 0);
        ctx.lineTo(canvas.width / 2, canvas.height);
        ctx.stroke();
        ctx.fillStyle = 'rgba(17, 24, 39, 0.55)';
        ctx.font = 'italic 600 16px Georgia, serif';
        ctx.fillText('x', canvas.width - 20, canvas.height / 2 - 8);
        ctx.fillText('y', canvas.width / 2 + 8, 20);
        ctx.fillText('O', canvas.width / 2 + 6, canvas.height / 2 + 18);
        ctx.restore();
      }
      strokes.forEach(drawSingleStroke);
    }

    function relPos(ev) {
      var rect = canvas.getBoundingClientRect();
      var x = (ev.clientX - rect.left) / Math.max(1, rect.width);
      var y = (ev.clientY - rect.top) / Math.max(1, rect.height);
      return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
    }

    canvas.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
      currentPoints = [relPos(ev)];
    });

    canvas.addEventListener('pointermove', function (ev) {
      if (!currentPoints) return;
      var pt = relPos(ev);
      currentPoints.push(pt);
      redrawAll();
      drawSingleStroke({
        tool: activeTool,
        color: activeColor,
        width: 3,
        points: currentPoints
      });
    });

    function finishStroke() {
      if (!currentPoints || !currentPoints.length) return;
      var pts = currentPoints.slice();
      currentPoints = null;
      var newSt = {
        id: 'stk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        tool: activeTool,
        color: activeColor,
        width: 3,
        points: pts
      };
      strokes.push(newSt);
      redrawAll();
      if (session) session.addBoardStroke(newSt);
    }

    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    var penBtn = h('button', { type: 'button', class: 'btn sm pri', onclick: function () { setTool('pen'); } }, App.icon('pen'), 'Bút viết');
    var hlBtn = h('button', { type: 'button', class: 'btn sm', onclick: function () { setTool('highlight'); } }, 'Bút dạ quang');
    var erBtn = h('button', { type: 'button', class: 'btn sm', onclick: function () { setTool('eraser'); } }, App.icon('eraser'), 'Tẩy');

    function setTool(t) {
      activeTool = t;
      penBtn.className = 'btn sm' + (t === 'pen' ? ' pri' : '');
      hlBtn.className = 'btn sm' + (t === 'highlight' ? ' pri' : '');
      erBtn.className = 'btn sm' + (t === 'eraser' ? ' pri' : '');
    }

    var swatches = ['#2550D6', '#0B7A59', '#B4233E', '#D97706', '#111827'].map(function (col) {
      return h('button', {
        type: 'button',
        class: 'sr-swatch',
        style: { background: col },
        'aria-label': 'Màu bút ' + col,
        'aria-pressed': String(activeColor === col),
        onclick: function () {
          activeColor = col;
          if (activeTool === 'eraser') setTool('pen');
          swatches.forEach(function (sw) { sw.setAttribute('aria-pressed', String(sw.style.backgroundColor === this.style.backgroundColor)); }.bind(this));
        }
      });
    });

    var gridBtn = h('button', {
      type: 'button',
      class: 'btn sm',
      onclick: function () {
        showGrid = !showGrid;
        canvasBox.classList.toggle('with-grid', showGrid);
        redrawAll();
      }
    }, 'Trục Oxy');

    var clearBtn = h('button', {
      type: 'button',
      class: 'btn sm',
      onclick: function () {
        strokes = [];
        redrawAll();
        if (session) session.clearBoard();
      }
    }, App.icon('x'), 'Xóa bảng');

    wrap.appendChild(h('div', { class: 'sr-board-tools' }, penBtn, hlBtn, erBtn, swatches, gridBtn, clearBtn));
    wrap.appendChild(canvasBox);
    redrawAll();

    return {
      el: wrap,
      setStrokes: function (arr) {
        strokes = (arr || []).slice();
        redrawAll();
      },
      pushLiveStroke: function (st) {
        if (!strokes.some(function (x) { return x.id === st.id; })) {
          strokes.push(st);
          drawSingleStroke(st);
        }
      }
    };
  }

  App.route('/room/:id', function (params, query) {
    var Core = getCore();
    var me = currentLearner();
    var transport = getTransport();
    var roomId = params.id;

    return Promise.all([
      transport.getRoom(roomId),
      transport.listParticipants(roomId).catch(function () { return []; })
    ]).then(async function (resArr) {
      var roomDoc = resArr[0];
      var curMembers = resArr[1] || [];

      if (!roomDoc || roomDoc.status === 'ended') {
        var goneRoot = h('div', { class: 'sr-page' });
        goneRoot.appendChild(h('div', { class: 'page-head' },
          h('h1', null, 'Phòng học nhóm'),
          h('a', { class: 'btn', href: '#/rooms' }, App.icon('left'), 'Về sảnh phòng học')
        ));
        goneRoot.appendChild(h('div', { class: 'card' },
          App.empty('videooff', 'Phòng học đã kết thúc hoặc không tồn tại', 'Chủ phòng đã đóng buổi học này hoặc đường dẫn không đúng. Bạn có thể tạo một phòng mới ngay bây giờ.',
            h('a', { class: 'btn pri', href: '#/rooms' }, App.icon('video'), 'Tạo hoặc chọn phòng khác'))
        ));
        return goneRoot;
      }

      // Kiểm tra mã phòng nếu là phòng riêng tư
      var check = Core.canJoinStudyRoom(roomDoc, me.uid, query.code || '', curMembers);
      if (!check.ok) {
        if (check.code === 'CODE_REQUIRED') {
          var gateBox = h('div', { class: 'sr-page' });
          var gateInp = h('input', { type: 'text', class: 'sr-code-input', maxlength: 8, placeholder: 'Nhập mã 6 ký tự' });
          var gateBtn = h('button', {
            type: 'button',
            class: 'btn pri',
            onclick: function () {
              App.go('#/room/' + encodeURIComponent(roomId) + '?code=' + encodeURIComponent(Core.normalizeRoomCode(gateInp.value)));
            }
          }, App.icon('check'), 'Xác nhận vào phòng');
          gateBox.appendChild(h('div', { class: 'sr-panel', style: { maxWidth: '480px', margin: '24px auto' } },
            h('h1', { style: { margin: 0, fontSize: '1.3rem' } }, 'Phòng học riêng tư: ' + roomDoc.title),
            h('p', { class: 'small muted', style: { margin: 0 } }, 'Nhập mã mời 6 ký tự do ' + (roomDoc.hostName || 'chủ phòng') + ' cung cấp để tham gia cuộc gọi:'),
            h('div', { class: 'sr-code-form' }, gateInp, gateBtn),
            h('a', { class: 'small', href: '#/rooms' }, 'Quay lại sảnh phòng học')
          ));
          return gateBox;
        }
        return h('div', { class: 'card' },
          App.empty('alert', 'Không thể vào phòng học', check.error, h('a', { class: 'btn pri', href: '#/rooms' }, 'Về sảnh phòng học'))
        );
      }

      // Nếu đang ở một phòng khác thì ngắt phòng cũ trước khi vào phòng mới
      if (activeCall.session && activeCall.session.roomId !== roomId) {
        await hangupActiveCall(false);
      }

      var isReattaching = !!(activeCall.session && activeCall.session.roomId === roomId && !activeCall.session.isClosed());
      var session = isReattaching
        ? activeCall.session
        : Core.createRoomRtcSession({
            roomId: roomId,
            me: me,
            transport: transport
          });

      activeCall.session = session;
      activeCall.roomDoc = roomDoc;
      if (!isReattaching) activeCall.startedAt = Date.now();
      ensureMiniCallBar();

      // ---- Dựng giao diện phòng gọi
      var shell = h('div', { class: 'sr-call-shell' });
      var pinnedSlot = h('div');
      var stageMode = 'video'; // 'video' | 'board'
      var sideTab = 'chat';    // 'chat' | 'members'
      var sideOpen = true;
      var manualPinnedUid = '';

      var titleEl = h('h1', null, roomDoc.title);
      var memberCountTag = h('span', { class: 'tag' }, '1/' + (roomDoc.maxMembers || 6) + ' thành viên');
      var pomoText = h('span', null, 'Pomodoro 25:00');

      var pomoBtn = h('button', {
        type: 'button',
        class: 'btn sm',
        onclick: function () {
          var curP = Core.normalizePomodoro(roomDoc.pomodoro);
          var nextRunning = !curP.running;
          var rem = Core.computePomodoroRemainingSec(curP);
          if (rem <= 0) rem = 1500;
          var nextP = {
            phase: curP.phase === 'idle' ? 'focus' : curP.phase,
            running: nextRunning,
            durationSec: curP.durationSec || 1500,
            remainingSec: rem,
            endsAt: nextRunning ? (Date.now() + rem * 1000) : 0
          };
          transport.updateRoom(roomId, { pomodoro: nextP }).catch(function () {});
        }
      }, App.icon('clock'), 'Bấm giờ 25p');

      var codeBadge = h('button', {
        type: 'button',
        class: 'sr-code-badge',
        title: 'Nhấp để sao chép mã phòng',
        onclick: function () {
          copyToClipboard(roomDoc.code).then(function () {
            App.toast('Đã sao chép mã phòng: ' + roomDoc.code, 'ok');
          });
        }
      }, App.icon('clip'), 'Mã: ' + roomDoc.code);

      var shareInviteBtn = h('button', {
        type: 'button',
        class: 'btn sm pri',
        onclick: function () {
          var url = buildRoomInviteUrl(roomDoc);
          copyToClipboard(url).then(function () {
            App.toast('Đã sao chép link mời vào phòng gọi!', 'ok');
          });
        }
      }, App.icon('send'), 'Mời bạn cùng học');

      var proctorDrawer = h('div', { class: 'sr-proctor-drawer', hidden: true });
      var proctorBtn = h('button', {
        type: 'button',
        class: 'btn sm bad sr-proctor-btn',
        hidden: !(window.MTProctorOrg && MTProctorOrg.canInspectClassroom()),
        onclick: function () {
          if (!window.MTProctorOrg) return;
          var willOpen = proctorDrawer.hidden;
          proctorDrawer.hidden = !willOpen;
          proctorBtn.classList.toggle('pri', willOpen);
          if (willOpen && !proctorDrawer.firstChild) {
            proctorDrawer.appendChild(MTProctorOrg.renderClassroomProctorPanel({
              inStudyRoom: true,
              compact: true,
              roomId: roomId,
              roomTitle: roomDoc.title,
              videoRoot: videoStage
            }));
          }
        }
      }, App.icon('shield'), 'Giám sát gian lận cả phòng');

      if (window.MTProctorOrg) {
        var unsubProctorRole = MTProctorOrg.onChange(function () {
          proctorBtn.hidden = !MTProctorOrg.canInspectClassroom();
        });
        App.onLeave(unsubProctorRole);
        MTProctorOrg.refresh(false);
      }

      var topbar = h('header', { class: 'sr-topbar' },
        h('div', { class: 'sr-room-heading' },
          h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
            h('span', { class: 'tag ok' }, 'Toán Lớp ' + (roomDoc.grade || 12)),
            h('span', { class: 'tag' }, roomDoc.visibility === 'private' ? 'Phòng riêng tư' : 'Phòng công khai'),
            memberCountTag,
            codeBadge
          ),
          titleEl
        ),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('div', { class: 'sr-pomo-pill' }, App.icon('clock'), pomoText),
          String(roomDoc.hostUid) === String(me.uid) ? pomoBtn : null,
          proctorBtn,
          shareInviteBtn
        )
      );

      function renderPinnedBanner(rm) {
        App.clear(pinnedSlot);
        if (!rm || !rm.pinnedExamId) return;
        pinnedSlot.appendChild(h('div', { class: 'sr-pinned-banner' },
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            App.icon('file'),
            h('span', null, 'Đề đang giải chung: ', h('b', null, rm.pinnedExamTitle || rm.pinnedExamId))
          ),
          h('div', { class: 'row', style: { gap: '8px' } },
            h('a', {
              class: 'btn sm pri',
              href: '#/shared-exam/' + encodeURIComponent(rm.pinnedExamId)
            }, App.icon('play'), 'Mở đề làm cùng (vẫn giữ cuộc gọi)')
          )
        ));
      }
      renderPinnedBanner(roomDoc);

      // ---- Sân khấu chính: Khung Video/Màn hình & Bảng nháp Toán
      var videoStage = h('div', { class: 'sr-video-stage' });
      var boardWidget = createMathWhiteboardWidget(session);
      boardWidget.el.hidden = true;

      var modeSeg = App.seg([
        ['video', 'Màn hình & Camera'],
        ['board', 'Bảng nháp Toán chung']
      ], stageMode, function (m) {
        stageMode = m;
        videoStage.hidden = m !== 'video';
        boardWidget.el.hidden = m !== 'board';
        boardDockBtn.classList.toggle('is-on', m === 'board');
      }, 'Chế độ sân khấu học nhóm');

      var videoElCache = {}; // uid -> HTMLVideoElement
      function getOrCreateVideoEl(uid, stream, isMirror, isScreen) {
        var v = videoElCache[uid];
        if (!v) {
          v = document.createElement('video');
          v.autoplay = true;
          v.playsInline = true;
          videoElCache[uid] = v;
        }
        v.muted = String(uid) === String(me.uid); // Luôn tắt tiếng của chính mình để không bị vọng âm!
        v.className = isScreen ? 'is-screen-video' : (isMirror ? 'is-mirror' : '');
        if (v.srcObject !== stream) {
          v.srcObject = stream || null;
          if (stream) v.play().catch(function () {});
        }
        return v;
      }

      var latestParticipants = curMembers.slice();

      function renderVideoGrid() {
        App.clear(videoStage);
        var list = latestParticipants.length ? latestParticipants.slice() : [session.getState().me];
        if (!list.some(function (p) { return String(p.uid) === String(me.uid); })) {
          list.unshift(session.getState().me);
        }

        // Ưu tiên người đang chia sẻ màn hình máy tính lên khung lớn (Spotlight Stage)!
        var screenSharer = list.find(function (p) { return p.screenSharing; });
        var effectiveSpotlightUid = manualPinnedUid || (screenSharer ? screenSharer.uid : (roomDoc && roomDoc.activeScreenUid) || '');
        var spotlightMember = effectiveSpotlightUid ? list.find(function (p) { return String(p.uid) === String(effectiveSpotlightUid); }) : null;

        function hasLiveVideoFor(p) {
          if (String(p.uid) === String(me.uid)) {
            return !!(activeCall.localPreviewStream && (p.camOn || p.screenSharing));
          }
          var rs = activeCall.remoteStreams[p.uid];
          return !!(rs && rs.getVideoTracks && rs.getVideoTracks().length > 0 && (p.camOn || p.screenSharing));
        }

        if (spotlightMember && (spotlightMember.screenSharing || manualPinnedUid)) {
          var spUid = spotlightMember.uid;
          var spStream = String(spUid) === String(me.uid) ? activeCall.localPreviewStream : activeCall.remoteStreams[spUid];
          var spWrap = h('div', { class: 'sr-spotlight-wrap' });

          if (spStream && hasLiveVideoFor(spotlightMember)) {
            var spVid = getOrCreateVideoEl('spot_' + spUid, spStream, String(spUid) === String(me.uid) && !spotlightMember.screenSharing, !!spotlightMember.screenSharing);
            spWrap.appendChild(spVid);
          } else {
            spWrap.appendChild(h('div', { class: 'sr-tile-avatar' },
              h('div', { class: 'sr-tile-circle' }, (spotlightMember.name || 'H').charAt(0).toUpperCase()),
              h('span', null, spotlightMember.screenSharing ? ('Đang kết nối luồng màn hình của ' + spotlightMember.name + '…') : spotlightMember.name)
            ));
          }

          var fsBtn = h('button', {
            type: 'button',
            class: 'btn sm',
            style: { background: 'rgba(11,15,26,0.82)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' },
            onclick: function () {
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(function () {});
              } else if (spWrap.requestFullscreen) {
                spWrap.requestFullscreen().catch(function () {});
              }
            }
          }, App.icon('maximize'), 'Toàn màn hình');

          var unpinBtn = manualPinnedUid
            ? h('button', {
                type: 'button',
                class: 'btn sm',
                style: { background: 'rgba(11,15,26,0.82)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' },
                onclick: function () { manualPinnedUid = ''; renderVideoGrid(); }
              }, 'Bỏ ghim')
            : null;

          spWrap.appendChild(h('div', { class: 'sr-spotlight-bar' },
            h('span', { class: 'sr-vid-tag' + (spotlightMember.screenSharing ? ' is-screen' : '') },
              App.icon(spotlightMember.screenSharing ? 'screen' : 'user'),
              spotlightMember.screenSharing ? ('Màn hình của ' + spotlightMember.name) : spotlightMember.name
            ),
            h('div', { class: 'row', style: { gap: '6px' } }, unpinBtn, fsBtn)
          ));

          videoStage.appendChild(spWrap);
        }

        var grid = h('div', { class: 'sr-grid' + (spotlightMember && (spotlightMember.screenSharing || manualPinnedUid) ? ' is-strip' : '') });
        list.forEach(function (p) {
          var isMe = String(p.uid) === String(me.uid);
          var stream = isMe ? activeCall.localPreviewStream : activeCall.remoteStreams[p.uid];
          var showVideo = hasLiveVideoFor(p);

          var tile = h('div', {
            class: 'sr-tile' + (p.screenSharing ? ' is-sharing' : ''),
            title: 'Nhấp để phóng to / thu nhỏ khung của ' + p.name,
            onclick: function () {
              manualPinnedUid = manualPinnedUid === p.uid ? '' : p.uid;
              renderVideoGrid();
            }
          });

          if (showVideo && stream) {
            tile.appendChild(getOrCreateVideoEl(p.uid, stream, isMe && !p.screenSharing, !!p.screenSharing));
          } else {
            var avaCircle = h('div', { class: 'sr-tile-circle' },
              p.avatarUrl ? h('img', { src: p.avatarUrl, alt: '' }) : (p.name || 'H').charAt(0).toUpperCase()
            );
            tile.appendChild(h('div', { class: 'sr-tile-avatar' }, avaCircle));
          }

          var flags = h('div', { class: 'sr-tile-flags' });
          if (p.handRaised) {
            flags.appendChild(h('span', { class: 'sr-flag hand', title: 'Đang giơ tay phát biểu' }, App.icon('hand')));
          }
          if (p.screenSharing) {
            flags.appendChild(h('span', { class: 'sr-flag', title: 'Đang chia sẻ màn hình' }, App.icon('screen')));
          }
          flags.appendChild(h('span', { class: 'sr-flag' + (p.micOn ? '' : ' muted'), title: p.micOn ? 'Micro đang bật' : 'Micro đang tắt' },
            App.icon(p.micOn ? 'mic' : 'micoff')
          ));

          tile.appendChild(h('div', { class: 'sr-tile-foot' },
            h('span', { class: 'sr-tile-name' }, p.name + (isMe ? ' (Bạn)' : '')),
            flags
          ));

          grid.appendChild(tile);
        });
        videoStage.appendChild(grid);
      }

      // ---- Thanh điều khiển cuộc gọi (Dock)
      var micDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl',
        onclick: function () {
          session.toggleMic().catch(function (e) { App.toast(e.message, 'err'); });
        }
      });

      var camDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl',
        onclick: function () {
          session.toggleCamera().catch(function (e) { App.toast(e.message, 'err'); });
        }
      });

      var screenDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl',
        onclick: function () {
          var st = session.getState().me;
          if (st.screenSharing) {
            session.stopScreenShare().then(function () {
              App.toast('Đã dừng chia sẻ màn hình.', 'ok');
            });
          } else {
            session.startScreenShare().then(function () {
              stageMode = 'video';
              videoStage.hidden = false;
              boardWidget.el.hidden = true;
              App.toast('Đang chia sẻ màn hình máy tính cho cả phòng!', 'ok');
            }).catch(function (e) {
              if (e && e.name === 'NotAllowedError') {
                App.toast('Đã hủy chọn cửa sổ chia sẻ màn hình.', 'warn');
              } else {
                App.toast((e && e.message) || 'Không thể chia sẻ màn hình.', 'err');
              }
            });
          }
        }
      });

      var boardDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl',
        onclick: function () {
          var next = stageMode === 'board' ? 'video' : 'board';
          stageMode = next;
          videoStage.hidden = next !== 'video';
          boardWidget.el.hidden = next !== 'board';
          boardDockBtn.classList.toggle('is-on', next === 'board');
        }
      }, App.icon('pen'), h('span', { class: 'sr-lbl' }, 'Bảng nháp'));

      var handDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl',
        onclick: function () {
          session.toggleHandRaise().then(function (raised) {
            handDockBtn.classList.toggle('is-on', raised);
            if (raised) session.sendChat(me.name + ' vừa giơ tay phát biểu.', 'system');
          });
        }
      }, App.icon('hand'), h('span', { class: 'sr-lbl' }, 'Giơ tay'));

      var sideToggleBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl is-on',
        onclick: function () {
          sideOpen = !sideOpen;
          sideCol.hidden = !sideOpen;
          workspace.classList.toggle('hide-side', !sideOpen);
          sideToggleBtn.classList.toggle('is-on', sideOpen);
        }
      }, App.icon('chat'), h('span', { class: 'sr-lbl' }, 'Chat & Nhóm'));

      var leaveDockBtn = h('button', {
        type: 'button',
        class: 'sr-ctrl is-leave',
        onclick: function () {
          if (String(roomDoc.hostUid) === String(me.uid)) {
            App.modal('Rời phòng học nhóm?',
              h('p', null, 'Bạn là chủ phòng "', h('b', null, roomDoc.title), '". Bạn muốn tạm rời đi (các bạn khác vẫn gọi tiếp) hay kết thúc phòng cho tất cả?'),
              [
                { label: 'Ở lại phòng' },
                {
                  label: 'Chỉ mình tôi rời',
                  onclick: function (close) {
                    close();
                    hangupActiveCall(false).then(function () { App.go('#/rooms'); });
                  }
                },
                {
                  label: 'Kết thúc phòng',
                  cls: 'bad',
                  onclick: function (close) {
                    close();
                    hangupActiveCall(true).then(function () { App.go('#/rooms'); });
                  }
                }
              ]
            );
          } else {
            hangupActiveCall(false).then(function () { App.go('#/rooms'); });
          }
        }
      }, App.icon('phoneoff'), h('span', { class: 'sr-lbl' }, 'Rời phòng'));

      function paintDockButtons(meState) {
        App.clear(micDockBtn);
        micDockBtn.className = 'sr-ctrl ' + (meState.micOn ? 'is-on' : 'is-muted');
        micDockBtn.appendChild(App.icon(meState.micOn ? 'mic' : 'micoff'));
        micDockBtn.appendChild(h('span', { class: 'sr-lbl' }, meState.micOn ? 'Tắt Mic' : 'Bật Mic'));

        App.clear(camDockBtn);
        camDockBtn.className = 'sr-ctrl' + (meState.camOn ? ' is-on' : '');
        camDockBtn.appendChild(App.icon(meState.camOn ? 'video' : 'videooff'));
        camDockBtn.appendChild(h('span', { class: 'sr-lbl' }, meState.camOn ? 'Tắt Camera' : 'Bật Camera'));

        App.clear(screenDockBtn);
        screenDockBtn.className = 'sr-ctrl' + (meState.screenSharing ? ' is-sharing-btn' : '');
        screenDockBtn.appendChild(App.icon('screen'));
        screenDockBtn.appendChild(h('span', { class: 'sr-lbl' }, meState.screenSharing ? 'Dừng chia sẻ' : 'Chia sẻ màn hình'));

        handDockBtn.classList.toggle('is-on', !!meState.handRaised);
      }

      var dock = h('div', { class: 'sr-dock', role: 'toolbar', 'aria-label': 'Điều khiển cuộc gọi' },
        micDockBtn, camDockBtn, screenDockBtn, boardDockBtn, handDockBtn, sideToggleBtn, leaveDockBtn
      );

      // ---- Cột bên: Trò chuyện Toán (KaTeX) & Thành viên
      var chatLog = h('div', { class: 'sr-chat-log', role: 'log', 'aria-live': 'polite' });
      var chatInp = h('input', {
        type: 'text',
        maxlength: 800,
        placeholder: 'Nhắn tin hoặc gõ công thức $x^2 + 1$…',
        'aria-label': 'Tin nhắn phòng học'
      });
      var chatSendBtn = h('button', {
        type: 'button',
        class: 'btn sm pri',
        onclick: function () {
          var txt = chatInp.value.trim();
          if (!txt) return;
          chatInp.value = '';
          session.sendChat(txt, 'chat').catch(function (e) { App.toast(e.message, 'err'); });
        }
      }, App.icon('send'));
      chatInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); chatSendBtn.click(); }
      });

      var chatPane = h('div', { class: 'col', style: { flex: 1, minHeight: 0, gap: '8px' } },
        chatLog,
        h('div', { class: 'sr-chat-form' }, chatInp, chatSendBtn)
      );

      var memberPane = h('div', { class: 'sr-member-list', hidden: true });
      var sideSeg = App.seg([
        ['chat', 'Trò chuyện Toán'],
        ['members', 'Thành viên']
      ], sideTab, function ( nextT ) {
        sideTab = nextT;
        chatPane.hidden = nextT !== 'chat';
        memberPane.hidden = nextT !== 'members';
      }, 'Chuyển tab trò chuyện và thành viên');

      var sideCol = h('aside', { class: 'sr-side-col' }, sideSeg, chatPane, memberPane);

      function renderMessages(msgs) {
        App.clear(chatLog);
        if (!msgs.length) {
          chatLog.appendChild(h('div', { class: 'small muted', style: { textAlign: 'center', padding: '18px 8px' } },
            'Gửi lời chào hoặc gõ công thức Toán trong cặp dấu $...$ để thảo luận cùng nhóm!'
          ));
          return;
        }
        msgs.forEach(function (m) {
          if (m.kind === 'system') {
            chatLog.appendChild(h('div', { class: 'sr-chat-item is-sys' }, m.text));
          } else {
            var timeStr = m.createdAt ? new Date(m.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
            chatLog.appendChild(h('div', { class: 'sr-chat-item' },
              h('div', { class: 'sr-chat-head' }, h('b', null, m.name || 'Học sinh'), h('span', null, timeStr)),
              App.mdInline(m.text || '')
            ));
          }
        });
        chatLog.scrollTop = chatLog.scrollHeight;
      }

      function renderMembers(list) {
        App.clear(memberPane);
        list.forEach(function (p) {
          memberPane.appendChild(h('div', { class: 'sr-member-row' },
            h('span', null,
              h('b', null, p.name),
              String(p.uid) === String(roomDoc.hostUid) ? ' · Chủ phòng' : ''
            ),
            h('div', { class: 'row', style: { gap: '6px' } },
              p.screenSharing ? h('span', { class: 'tag ok' }, 'Màn hình') : null,
              p.handRaised ? h('span', { class: 'tag warn' }, 'Giơ tay') : null,
              App.icon(p.micOn ? 'mic' : 'micoff')
            )
          ));
        });
      }

      var stageCol = h('div', { class: 'sr-stage-col' },
        h('div', { class: 'sr-stage-toolbar' },
          modeSeg,
          h('span', { class: 'small muted' }, 'Mẹo: Nhấp vào bất kỳ ô video/màn hình nào để phóng to trên sân khấu chính')
        ),
        videoStage,
        boardWidget.el,
        dock
      );

      var workspace = h('div', { class: 'sr-workspace' }, stageCol, sideCol);
      shell.appendChild(topbar);
      shell.appendChild(pinnedSlot);
      shell.appendChild(proctorDrawer);
      shell.appendChild(workspace);

      // ---- Gắn callbacks thời gian thực từ phiên WebRTC
      session.setCallbacks({
        onRoom: function (updatedRoom) {
          if (!updatedRoom || updatedRoom.status === 'ended') {
            App.toast('Chủ phòng đã kết thúc buổi học nhóm.', 'warn');
            hangupActiveCall(false).then(function () { App.go('#/rooms'); });
            return;
          }
          roomDoc = updatedRoom;
          activeCall.roomDoc = updatedRoom;
          titleEl.textContent = updatedRoom.title;
          renderPinnedBanner(updatedRoom);
          renderVideoGrid();
        },
        onParticipants: function (list) {
          latestParticipants = list;
          memberCountTag.textContent = list.length + '/' + (roomDoc.maxMembers || 6) + ' thành viên';
          renderMembers(list);
          renderVideoGrid();
        },
        onLocalPreview: function (stream, meta) {
          activeCall.localPreviewStream = stream;
          activeCall.localMeta = meta;
          renderVideoGrid();
        },
        onStateChange: function (meState) {
          paintDockButtons(meState);
          renderVideoGrid();
        },
        onRemoteStream: function (peerUid, stream) {
          activeCall.remoteStreams[peerUid] = stream;
          syncBackgroundAudioElements();
          renderVideoGrid();
        },
        onRemoteLeave: function (peerUid) {
          delete activeCall.remoteStreams[peerUid];
          delete videoElCache[peerUid];
          delete videoElCache['spot_' + peerUid];
          syncBackgroundAudioElements();
          renderVideoGrid();
        },
        onMessages: function (msgs) {
          renderMessages(msgs);
        },
        onBoard: function (strokes) {
          boardWidget.setStrokes(strokes);
        },
        onLiveStroke: function (st) {
          boardWidget.pushLiveStroke(st);
        },
        onError: function (err) {
          if (err && err.message) App.toast(err.message, 'warn');
        }
      });

      // Đồng hồ đếm ngược Pomodoro theo giây
      var pomoInterval = setInterval(function () {
        var p = Core.normalizePomodoro(roomDoc && roomDoc.pomodoro);
        var rem = Core.computePomodoroRemainingSec(p);
        var phaseLbl = p.phase === 'break' ? 'Nghỉ giải lao ' : 'Tập trung ';
        pomoText.textContent = (p.running ? phaseLbl : 'Pomodoro ') + App.mmss(rem);
      }, 1000);

      App.onLeave(function () {
        clearInterval(pomoInterval);
        // Lưu ý: KHÔNG tự đóng cuộc gọi khi chuyển trang nội bộ để học sinh vừa gọi vừa mở đề làm!
        setTimeout(ensureMiniCallBar, 20);
      });

      var curSnap = session.getState();
      paintDockButtons(curSnap.me);
      renderMessages(curSnap.messages);
      renderMembers(latestParticipants);
      boardWidget.setStrokes(curSnap.board);
      renderVideoGrid();

      if (!isReattaching) {
        var joinPrefs = { mic: true, cam: false };
        try {
          var savedPrefs = sessionStorage.getItem('mt_sr_join_prefs');
          if (savedPrefs) {
            joinPrefs = JSON.parse(savedPrefs);
            sessionStorage.removeItem('mt_sr_join_prefs');
          }
        } catch (_) {}
        session.start({ withMic: !!joinPrefs.mic, withCam: !!joinPrefs.cam }).then(function () {
          session.sendChat(me.name + ' đã tham gia phòng học.', 'system').catch(function () {});
        });
      }

      return shell;
    });
  }, { auth: true });

  window.MTStudyRoomsUI = {
    createQuickStudyRoom: createQuickStudyRoom,
    buildRoomInviteUrl: buildRoomInviteUrl,
    hangupActiveCall: hangupActiveCall
  };
})();
