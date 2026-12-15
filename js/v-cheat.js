/*
 * Công cụ "Phát hiện gian lận thi cử" (trang #/cheat) — tích hợp:
 *  1) Camera trực tiếp: nhận diện ĐIỆN THOẠI tức thì (thấy điện thoại = báo cáo ngay về Nhà trường & Giáo viên kèm ảnh bằng chứng)
 *     + nhận diện tư thế (quay ra sau / liếc sang bên / cúi thấp khỏi bàn).
 *  2) Giám sát cả phòng học (dành cho Giáo viên / Nhà trường / Admin): quét toàn bộ camera học sinh trong Phòng học nhóm
 *     hoặc camera góc rộng cả lớp + gửi ảnh bằng chứng đồng thời cho Giáo viên & Gmail Nhà trường.
 *  3) Nhà trường & Giáo viên: Admin thêm trường (kèm Gmail + mật khẩu mã hóa), Trường thêm Giáo viên, xem hộp thư biên bản & bằng chứng.
 *  4) Video quay sẵn & Đã lưu của tôi.
 */
(function () {
  'use strict';
  var h = App.h;
  var LABEL = {
    'sử dụng điện thoại': 'Phát hiện điện thoại (Báo ngay về trường)',
    'quay ra sau': 'Quay ra sau / không thấy mặt',
    'liếc sang nhìn bài': 'Quay/liếc sang bên',
    'cúi xuống': 'Cúi thấp khỏi bàn'
  };

  function dl(fn, mime, text) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: fn });
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function cloudOn() { return !!(window.MTCloud && MTCloud.state.user && MTCloud.firebaseReady()); }
  function imgOn() { return cloudOn() && MTCloud.cloudinaryReady(); }

  function snapFromVideo(video, w, phones, reasonLabel) {
    if (window.MTPose && typeof window.MTPose.captureEvidencePhoto === 'function') {
      var u = (App.state && App.state.user) || {};
      var sch = (window.MTProctorOrg && MTProctorOrg.getSelectedSchool && MTProctorOrg.getSelectedSchool()) || null;
      return window.MTPose.captureEvidencePhoto(video, {
        maxWidth: w || 520,
        phones: phones || [],
        reasonLabel: reasonLabel || 'DẤU HIỆU NGHI VẤN',
        studentName: u.name || 'Người làm bài',
        schoolName: sch ? sch.name : ''
      }).then(function (sn) {
        return sn ? { blob: sn.blob, url: sn.dataUrl } : null;
      });
    }
    return new Promise(function (resolve) {
      try {
        var vw = video.videoWidth || 640, vh = video.videoHeight || 480, tw = Math.min(w || 480, vw), c = document.createElement('canvas');
        c.width = tw; c.height = Math.round(tw * vh / vw);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        var url = c.toDataURL('image/jpeg', 0.72);
        c.toBlob(function (b) { resolve(b ? { blob: b, url: url } : null); }, 'image/jpeg', 0.72);
      } catch (_) { resolve(null); }
    });
  }

  function dataUrlToBlob(u) { return fetch(u).then(function (r) { return r.blob(); }); }

  // ============================================================ VIDEO QUAY SẴN
  function videoPanel(withBar) {
    var root = h('div', { class: 'col', style: { gap: '10px' } }), ctl = null, last = null, name = '';
    var url = (window.MT_CONFIG && window.MT_CONFIG.alertUrl || '').trim();
    var file = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v', 'aria-label': 'Chọn video cần phân tích' });
    var go = h('button', { class: 'btn pri', type: 'button' }, 'Phân tích');
    var stop = h('button', { class: 'btn', type: 'button' }, 'Dừng'); stop.disabled = true;
    var bar = h('progress', { max: 1, value: 0, style: { width: '100%', display: 'none' } });
    var msg = h('div', { class: 'small muted', role: 'status' });
    var out = h('div', { class: 'col', style: { gap: '10px' } });
    function save(fn, mime, text) { var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: fn }); document.body.appendChild(a); a.click(); a.remove(); }

    function show(rep) {
      out.innerHTML = ''; last = rep;
      var stat = function (k, v) { return h('div', { class: 'card', style: { padding: '10px 12px', flex: '1 1 120px' } }, h('div', { class: 'small muted' }, k), h('b', null, String(v))); };
      out.appendChild(h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, stat('Thời lượng', rep.duration_timecode), stat('Mốc nghi vấn', rep.total_alerts), stat('Mốc / phút', rep.alerts_per_minute), stat('Khung đã xét', rep.analyzed_frames)));
      var rc = Object.keys(rep.reason_counts).map(function (k) { return k + ': ' + rep.reason_counts[k]; }).join(' · ');
      if (!rep.events.length) {
        out.appendChild(h('div', { class: 'card' }, 'Không thấy dấu hiệu nào theo các luật hiện tại (sử dụng điện thoại, quay ra sau, liếc sang bên, cúi thấp). Điều này không có nghĩa là không có vấn đề — nhận diện chỉ dựa trên vật thể điện thoại và vị trí đầu/vai.'));
        return;
      }
      out.appendChild(h('div', { class: 'small' }, 'Theo dấu hiệu — ' + rc));
      var rows = rep.events.map(function (e) {
        var isPhone = (e.reasons || []).indexOf('sử dụng điện thoại') >= 0;
        var imgBox = h('div', { class: 'col', style: { gap: '6px' } });
        if (e.thumb) {
          imgBox.appendChild(h('img', {
            src: e.thumb,
            alt: 'Ảnh tại ' + e.timecode,
            loading: 'lazy',
            style: { width: '120px', borderRadius: '8px', cursor: 'zoom-in', display: 'block' },
            onclick: function (ev) { var t = ev.currentTarget; t.style.width = t.style.width === '120px' ? '100%' : '120px'; }
          }));
        } else {
          imgBox.appendChild(h('span', { class: 'muted small' }, '—'));
        }
        if (window.MTProctorOrg) {
          imgBox.appendChild(h('button', {
            type: 'button',
            class: 'btn sm' + (isPhone ? ' bad' : ''),
            onclick: function (ev) {
              App.btnBusy(ev.currentTarget, function () {
                return MTProctorOrg.reportViolation({
                  force: true,
                  studentName: 'Người ' + (e.person_index + 1) + ' (' + name + ')',
                  roomTitle: 'Phân tích video: ' + name,
                  reasons: e.reasons,
                  timecode: e.timecode,
                  imageDataUrl: e.thumb || ''
                });
              });
            }
          }, App.icon('send'), 'Báo về Trường'));
        }
        return h('tr', null,
          h('td', { class: 'm-td-head' }, e.timecode),
          h('td', { 'data-label': 'Đối tượng' }, 'Người ' + (e.person_index + 1)),
          h('td', { 'data-label': 'Dấu hiệu' }, e.reasons.join(', ')),
          h('td', { 'data-label': 'Bằng chứng' }, imgBox)
        );
      });
      out.appendChild(h('div', { class: 'tbl-wrap m-stack-wrap' }, h('table', { class: 't m-stack-tbl' }, h('thead', null, h('tr', null, h('th', null, 'Mốc'), h('th', null, 'Ai'), h('th', null, 'Dấu hiệu'), h('th', null, 'Ảnh & Báo cáo'))), h('tbody', null, rows))));
      out.appendChild(h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'btn sm', type: 'button', onclick: function () { save('bao-cao-video.csv', 'text/csv;charset=utf-8', MTVideo.toCsv(rep, name)); } }, 'Tải CSV'),
        h('button', { class: 'btn sm', type: 'button', onclick: function () { save('bao-cao-video.json', 'application/json', MTVideo.toJson(rep, name)); } }, 'Tải JSON'),
        h('span', { class: 'small muted' }, 'Báo cáo CSV/JSON tải về không kèm ảnh.')));
      out.appendChild(cloudRow(rep));
    }

    go.addEventListener('click', function () {
      var f = file.files && file.files[0]; if (!f) { App.toast('Hãy chọn một tệp video trước.', 'err'); return; }
      if (!window.MTVideo) { App.toast('Chưa nạp được bộ phân tích video.', 'err'); return; }
      name = f.name; out.innerHTML = ''; ctl = new AbortController(); go.disabled = true; stop.disabled = false; bar.style.display = 'block'; bar.value = 0; msg.textContent = 'Đang tải bộ nhận diện tư thế & điện thoại…';
      MTVideo.analyzeFile(f, { signal: ctl.signal, onProgress: function (fr, info) {
        if (!root.isConnected) { ctl.abort(); return; }
        bar.value = fr; msg.textContent = 'Đã xét ' + Math.round(fr * 100) + '%' + (info.etaSec != null ? ' · còn khoảng ' + Math.max(1, Math.round(info.etaSec)) + ' giây' : '');
      } }).then(function (rep) { msg.textContent = 'Xong. Video được xử lý hoàn toàn trên trình duyệt này.'; show(rep); })
        .catch(function (e) { msg.textContent = e && e.aborted ? 'Đã dừng.' : 'Không phân tích được: ' + (e && e.message || e); if (!(e && e.aborted)) App.toast(msg.textContent, 'err'); })
        .then(function () { go.disabled = false; stop.disabled = true; bar.style.display = 'none'; ctl = null; });
    });
    stop.addEventListener('click', function () { if (ctl) ctl.abort(); });

    function cloudRow(rep) {
      var box = h('div', { class: 'card col', style: { gap: '6px' } }), st = h('div', { class: 'small', role: 'status' });
      if (!window.MTCloud || !MTCloud.firebaseReady()) { box.appendChild(h('div', { class: 'small muted' }, 'Lưu theo tài khoản: chưa cấu hình Firebase (xem README-CLOUD.md).')); return box; }
      if (!cloudOn()) { box.appendChild(h('div', { class: 'small muted' }, 'Đăng nhập (khung "Tài khoản đám mây") rồi phân tích lại hoặc tải lại trang này để lưu báo cáo và ảnh vào tài khoản.')); return box; }
      var withImg = imgOn(), n = rep.events.filter(function (e) { return e.thumb; }).length;
      var b = h('button', { class: 'btn pri', type: 'button' }, withImg ? 'Lưu báo cáo + ' + n + ' ảnh vào tài khoản' : 'Lưu báo cáo vào tài khoản (không kèm ảnh)');
      b.addEventListener('click', function () {
        b.disabled = true; var done = 0; st.style.color = ''; st.textContent = withImg && n ? 'Đang tải ảnh lên… 0/' + n : 'Đang lưu báo cáo…';
        var ups = withImg ? rep.events.filter(function (e) { return e.thumb && !e.img; }).map(function (e) { return dataUrlToBlob(e.thumb).then(function (bl) { return MTCloud.uploadImage(bl); }).then(function (img) { e.img = img; done++; st.textContent = 'Đang tải ảnh lên… ' + done + '/' + n; }, function () { e.upErr = true; }); }) : [];
        Promise.all(ups).then(function () { st.textContent = 'Đang lưu báo cáo…'; return MTCloud.saveReport(MTCloud.buildReport('video', name, rep)); })
          .then(function () { var bad = rep.events.filter(function (e) { return e.upErr; }).length; st.textContent = 'Đã lưu vào tài khoản (tab "Đã lưu của tôi").' + (bad ? ' ' + bad + ' ảnh tải lên lỗi nên không kèm theo.' : ''); })
          .catch(function (e) { b.disabled = false; st.style.color = 'var(--bad)'; st.textContent = 'Không lưu được: ' + e.message; });
      });
      box.appendChild(h('div', { class: 'small muted' }, withImg ? 'Ảnh được tải lên Cloudinary (thư mục riêng của tài khoản), báo cáo lưu ở Firebase Storage.' : 'Cloudinary chưa cấu hình nên chỉ lưu được báo cáo, không kèm ảnh.'));
      box.appendChild(b); box.appendChild(st); return box;
    }

    if (withBar && window.MTCloudUI) root.appendChild(MTCloudUI.bar());
    root.appendChild(h('div', { class: 'alert warn' }, 'Video quay người là dữ liệu cá nhân: chỉ phân tích khi học sinh/phụ huynh đã được thông báo và đồng ý. Kết quả chỉ là gợi ý để giáo viên xem lại, không phải bằng chứng gian lận.'));
    root.appendChild(h('div', { class: 'card col', style: { gap: '8px' } },
      h('b', null, 'Phân tích video quay sẵn (hoàn toàn trên trình duyệt)'),
      h('div', { class: 'small muted' }, 'Chạy hoàn toàn trên trình duyệt này: video KHÔNG được tải lên máy chủ nào. Hệ thống tự động quét cả vật thể ĐIỆN THOẠI lẫn tư thế quay/liếc/cúi. Dùng MP4 (H.264) hoặc WebM.'),
      file, h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, go, stop), bar, msg));
    root.appendChild(out);
    if (/^https:\/\//i.test(url)) root.appendChild(h('div', { class: 'small muted' }, 'Cần AVI/MKV hoặc tệp rất lớn? Dùng dịch vụ Python riêng: ', h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, url)));
    return root;
  }

  // ============================================================ CAMERA TRỰC TIẾP (CÁ NHÂN + THẤY ĐIỆN THOẠI = BÁO TRỰC TIẾP VỀ NHÀ TRƯỜNG)
  function livePanel() {
    var root = h('div', { class: 'col', style: { gap: '10px' } }), mon = null, t0 = 0, events = [], counts = {};
    var video = h('video', { class: 'cd-v', 'aria-label': 'Hình xem trước camera — không được ghi lại' });
    video.muted = true; video.setAttribute('playsinline', '');
    var state = h('span', { class: 'tag', role: 'status' }, 'Chưa bật camera');
    var msg = h('div', { class: 'small muted', role: 'status' });
    var go = h('button', { class: 'btn pri', type: 'button' }, 'Bật camera');
    var stop = h('button', { class: 'btn', type: 'button' }, 'Dừng'); stop.disabled = true;
    var consent = h('input', { type: 'checkbox', id: 'cd-consent' });
    var autoSchoolReport = h('input', { type: 'checkbox', id: 'cd-auto-school', checked: true });
    var saveImg = h('input', { type: 'checkbox', id: 'cd-saveimg' });
    var saveImgNote = h('span', { class: 'small muted' });
    var saveBtn = h('button', { class: 'btn sm', type: 'button' }, 'Lưu báo cáo vào tài khoản');
    var saveSt = h('div', { class: 'small', role: 'status' });
    var schoolSelWrap = h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', alignItems: 'center' } });

    function rebuildSchoolSelect() {
      App.clear(schoolSelWrap);
      if (!window.MTProctorOrg) return;
      var schools = (MTProctorOrg.state && MTProctorOrg.state.schools) || [];
      if (!schools.length) {
        schoolSelWrap.appendChild(h('span', { class: 'small muted' }, 'Trường nhận báo cáo: Chưa có trường nào (Admin có thể thêm Gmail trường ở tab "Nhà trường & Giáo viên").'));
        return;
      }
      var curId = MTProctorOrg.getSelectedSchoolId();
      var sel = h('select', {
        'aria-label': 'Chọn nhà trường nhận báo cáo gian lận',
        style: { maxWidth: '340px' },
        onchange: function () { MTProctorOrg.setSelectedSchoolId(sel.value); }
      }, schools.map(function (s) {
        return h('option', { value: s.id, selected: s.id === curId || null }, s.name + ' (' + (s.schoolGmail || s.schoolGmailMasked) + ')');
      }));
      schoolSelWrap.appendChild(h('span', { class: 'small muted' }, 'Nhà trường nhận báo cáo trực tiếp:'));
      schoolSelWrap.appendChild(sel);
    }
    if (window.MTProctorOrg) {
      rebuildSchoolSelect();
      var unsubOrg = MTProctorOrg.onChange(function () { if (root.isConnected) rebuildSchoolSelect(); });
      if (App.onLeave) App.onLeave(unsubOrg);
    }

    function syncCloud() {
      var ok = imgOn(); saveImg.disabled = !ok; if (!ok) saveImg.checked = false;
      saveImgNote.textContent = ok ? '' : !window.MTCloud || !MTCloud.firebaseReady() ? '(cần cấu hình Firebase + Cloudinary — README-CLOUD.md)' : !cloudOn() ? '(cần đăng nhập)' : '(Cloudinary chưa cấu hình)';
      saveBtn.style.display = cloudOn() && events.length ? '' : 'none';
    }
    if (window.MTCloud) MTCloud.onAuth(function () { if (!root.isConnected && root.__seen) return; root.__seen = root.isConnected; syncCloud(); });

    var sum = h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } });
    var out = h('div', { class: 'col', style: { gap: '8px' } });
    var elapsed = function () { return Math.max(0, (Date.now() - t0) / 1000); };
    function setState(txt, cls) { state.textContent = txt; state.className = 'tag' + (cls ? ' ' + cls : ''); }

    function renderSum() {
      sum.innerHTML = '';
      var c = function (k, v, alertTone) {
        return h('div', {
          class: 'card' + (alertTone && v > 0 ? ' po-kpi-danger' : ''),
          style: { padding: '8px 12px', flex: '1 1 112px' }
        }, h('div', { class: 'small muted' }, k), h('b', null, String(v)));
      };
      sum.appendChild(c('Thời gian', MTVideo.timecode(elapsed())));
      sum.appendChild(c('Điện thoại', counts['sử dụng điện thoại'] || 0, true));
      sum.appendChild(c('Cúi thấp', counts['cúi xuống'] || 0));
      sum.appendChild(c('Quay/liếc sang bên', counts['liếc sang nhìn bài'] || 0));
      sum.appendChild(c('Quay ra sau', counts['quay ra sau'] || 0));
    }

    function renderEvents() {
      syncCloud(); out.innerHTML = '';
      if (!events.length) {
        out.appendChild(h('div', { class: 'small muted' }, 'Chưa có dấu hiệu nghi vấn nào. Riêng ĐIỆN THOẠI sẽ được báo cáo ngay lập tức; các tư thế khác chỉ ghi khi kéo dài từ 1,5 giây trở lên.'));
        return;
      }
      var rows = events.slice().reverse().map(function (e) {
        var isPhone = e.reasons[0] === 'sử dụng điện thoại';
        var cellMedia = h('div', { class: 'col', style: { gap: '4px' } });
        if (e.thumb) {
          cellMedia.appendChild(h('img', { src: e.thumb, alt: 'Ảnh tại ' + e.timecode, style: { width: '104px', borderRadius: '8px', display: 'block', border: isPhone ? '2px solid var(--bad)' : '1px solid var(--line)' } }));
        }
        if (e.schoolReported) {
          cellMedia.appendChild(h('span', { class: 'small po-ok-txt' }, e.schoolNote || 'Đã báo về Trường & GV'));
        } else if (window.MTProctorOrg && e.thumb) {
          cellMedia.appendChild(h('button', {
            type: 'button',
            class: 'btn sm' + (isPhone ? ' bad' : ''),
            onclick: function (evBtn) {
              App.btnBusy(evBtn.currentTarget, function () {
                return MTProctorOrg.reportViolation({
                  force: true,
                  reasons: e.reasons,
                  violationLabel: LABEL[e.reasons[0]] || e.reasons[0],
                  timecode: e.timecode,
                  imageDataUrl: e.thumb
                });
              }).then(function (r) {
                e.schoolReported = true;
                e.schoolNote = r && r.emailSent ? 'Đã gửi Gmail Trường & GV' : 'Đã lưu biên bản Trường';
                renderEvents();
              });
            }
          }, App.icon('send'), 'Báo về Trường'));
        } else if (!e.thumb) {
          cellMedia.appendChild(h('span', { class: 'muted small' }, '—'));
        }
        return h('tr', { class: isPhone ? 'po-row-danger' : '' },
          h('td', null, e.timecode),
          h('td', null, LABEL[e.reasons[0]] || e.reasons[0]),
          h('td', null, isPhone ? 'Tức thì' : ('~' + Math.max(1, Math.round(e.ms / 1000)) + ' giây')),
          h('td', null, cellMedia)
        );
      });
      out.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Mốc'), h('th', null, 'Dấu hiệu'), h('th', null, 'Kéo dài'), h('th', null, 'Ảnh'))), h('tbody', null, rows))));
      out.appendChild(h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'btn sm', type: 'button', onclick: function () { dl('bao-cao-camera.csv', 'text/csv;charset=utf-8', MTVideo.toCsv(rep(), 'camera trực tiếp')); } }, 'Tải CSV'),
        h('button', { class: 'btn sm', type: 'button', onclick: function () { dl('bao-cao-camera.json', 'application/json', MTVideo.toJson(rep(), 'camera trực tiếp')); } }, 'Tải JSON')));
    }

    function rep() { return { duration_sec: Math.round(elapsed() * 100) / 100, events: events.map(function (e) { return { timecode: e.timecode, time_sec: e.time_sec, person_index: 0, reasons: e.reasons, img: e.img }; }) }; }
    function end(why) {
      if (mon) { try { mon.stop(why || 'user'); } catch (_) {} mon = null; }
      go.disabled = false; stop.disabled = true; consent.disabled = false; setState('Camera đã tắt', '');
      msg.textContent = why === 'leave' ? '' : 'Đã dừng giám sát camera.';
    }

    saveBtn.addEventListener('click', function () {
      saveBtn.disabled = true; saveSt.style.color = ''; saveSt.textContent = 'Đang lưu…';
      Promise.all(events.map(function (e) { return e.up || null; })).then(function () { return MTCloud.saveReport(MTCloud.buildReport('camera', 'camera trực tiếp', rep())); })
        .then(function () { saveBtn.disabled = false; saveSt.textContent = 'Đã lưu vào tài khoản (tab "Đã lưu của tôi").'; }, function (e) { saveBtn.disabled = false; saveSt.style.color = 'var(--bad)'; saveSt.textContent = 'Không lưu được: ' + e.message; });
    });

    go.addEventListener('click', function () {
      if (!consent.checked) { App.toast('Hãy tích đồng ý bật camera trước.', 'err'); return; }
      if (!window.MTPose || !MTPose.supported()) { App.toast('Trình duyệt/địa chỉ này không cho dùng camera (cần HTTPS hoặc localhost).', 'err'); return; }
      events = []; counts = {}; t0 = Date.now(); go.disabled = true; stop.disabled = false; consent.disabled = true; setState('Đang mở camera…', 'warn'); msg.textContent = 'Đang tải bộ nhận diện tư thế & điện thoại…'; renderSum(); renderEvents();
      mon = MTPose.createMonitor({
        onFrame: function (reasons, people) {
          if (!root.isConnected) { end('leave'); return; }
          if (reasons && reasons.indexOf('sử dụng điện thoại') >= 0) {
            setState(reasons.map(function (r) { return LABEL[r] || r; }).join(' + '), 'bad');
          } else if (!people) {
            setState('Không thấy người trong khung', 'warn');
          } else if (!reasons.length) {
            setState('Bình thường', 'ok');
          } else {
            setState(reasons.map(function (r) { return LABEL[r] || r; }).join(' + '), 'bad');
          }
        },
        onEvent: function (type, m) {
          if (type === 'camera_stop') { end('track_ended'); return; }
          var r = m && m.reason; if (!r) return;
          counts[r] = (counts[r] || 0) + 1;
          var isPhone = type === 'pose_phone' || r === 'sử dụng điện thoại';
          var s = elapsed();
          var ev = { timecode: MTVideo.timecode(s), time_sec: Math.round(s * 100) / 100, reasons: [r], ms: m.ms || 0 };
          events.push(ev);
          renderSum(); renderEvents();

          // THẤY ĐIỆN THOẠI = CHỤP ẢNH BẰNG CHỨNG & BÁO TRỰC TIẾP VỀ NHÀ TRƯỜNG + GIÁO VIÊN NGAY LẬP TỨC!
          if (isPhone && autoSchoolReport.checked && window.MTProctorOrg) {
            var hasConfiguredSchool = MTProctorOrg.state && MTProctorOrg.state.schools && MTProctorOrg.state.schools.length > 0;
            snapFromVideo(video, 560, m.phones || [], 'PHÁT HIỆN SỬ DỤNG ĐIỆN THOẠI').then(function (sn) {
              if (sn) { ev.thumb = sn.url; renderEvents(); }
              if (!hasConfiguredSchool) return null;
              return MTProctorOrg.reportViolation({
                reasons: ['sử dụng điện thoại'],
                violationLabel: 'Phát hiện sử dụng điện thoại trước camera giám sát',
                timecode: ev.timecode,
                imageDataUrl: sn ? sn.url : '',
                imageBlob: sn ? sn.blob : null
              });
            }).then(function (repRes) {
              if (repRes && repRes.ok) {
                ev.schoolReported = true;
                ev.schoolNote = repRes.emailSent ? 'Đã gửi Gmail về Nhà trường & GV' : 'Đã lưu biên bản Nhà trường';
                renderEvents();
              }
            }).catch(function () {});
          } else if (saveImg.checked && imgOn()) {
            ev.up = snapFromVideo(video, 480, m.phones || [], LABEL[r] || r).then(function (sn) {
              if (!sn) throw new Error('snap');
              ev.thumb = sn.url; renderEvents();
              return MTCloud.uploadImage(sn.blob);
            }).then(function (img) { ev.img = img; renderEvents(); }, function () { ev.upErr = true; renderEvents(); });
          }
        },
        onStatus: function (st) {
          if (st === 'running') {
            msg.textContent = 'Camera đang giám sát trực tiếp (tự động nhận diện điện thoại & hành vi bất thường).';
            setState('Bình thường', 'ok');
          }
        }
      });
      mon.start(video).then(function (res) {
        if (res.ok) return;
        var M = { denied: 'Bạn chưa cho phép dùng camera.', camera: 'Không mở được camera (đang bị ứng dụng khác dùng hoặc không có camera).', model: 'Không tải được bộ nhận diện tư thế (kiểm tra mạng).', unsupported: 'Trình duyệt này không hỗ trợ camera.' };
        mon = null; go.disabled = false; stop.disabled = true; consent.disabled = false; setState('Không bật được camera', 'bad'); msg.textContent = M[res.reason] || M.camera; App.toast(msg.textContent, 'err');
      });
    });

    stop.addEventListener('click', function () { end('user'); });
    var tick = setInterval(function () { if (!root.isConnected) { clearInterval(tick); end('leave'); } else if (mon) renderSum(); }, 1000);

    root.appendChild(h('div', { class: 'alert warn' }, 'Đây là công cụ phát hiện DẤU HIỆU nghi vấn (sử dụng điện thoại, quay qua quay lại, cúi thấp khỏi bàn, quay ra sau). Riêng hành vi xuất hiện điện thoại sẽ tự động lập biên bản kèm ảnh bằng chứng gửi về Nhà trường & Giáo viên. Các dấu hiệu tư thế là gợi ý để giáo viên xem lại, KHÔNG phải kết luận gian lận.'));
    root.appendChild(h('div', { class: 'card col', style: { gap: '8px' } },
      h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
        h('b', null, 'Camera trực tiếp & Nhận diện Điện thoại AI'),
        h('span', { class: 'tag bad' }, 'Thấy điện thoại = Báo trực tiếp Nhà trường')
      ),
      h('div', { class: 'small muted' }, 'Đặt camera sao cho thấy rõ mặt, hai vai và khu vực bàn học. Nếu phát hiện điện thoại di động trong khung hình, hệ thống sẽ đóng khung đỏ vật thể và gửi biên bản kèm ảnh về Gmail Nhà trường & Giáo viên.'),
      schoolSelWrap,
      h('label', { class: 'row', for: 'cd-consent', style: { flexWrap: 'nowrap' } }, consent, h('span', { style: { flex: '1', minWidth: '0' } }, 'Người xuất hiện trước camera đã được thông báo và đồng ý.')),
      h('label', { class: 'row', for: 'cd-auto-school', style: { flexWrap: 'nowrap' } }, autoSchoolReport, h('span', { style: { flex: '1', minWidth: '0' } }, 'Tự động gửi biên bản + ảnh bằng chứng về Gmail Nhà trường & Giáo viên ngay khi phát hiện ĐIỆN THOẠI.')),
      h('label', { class: 'row', for: 'cd-saveimg', style: { flexWrap: 'nowrap' } }, saveImg, h('span', { style: { flex: '1', minWidth: '0' } }, 'Lưu ảnh minh chứng tư thế vào tài khoản cá nhân (Cloudinary) ', saveImgNote)),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, go, stop, state),
      msg,
      h('div', { class: 'cd-vw' }, video)
    ));
    root.appendChild(sum); root.appendChild(out); root.appendChild(h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, saveBtn, saveSt));
    renderSum(); renderEvents();
    return root;
  }

  window.MTCheatUI = { videoPanel: function () { return videoPanel(true); }, livePanel: livePanel };

  // ============================================================ TRANG CÔNG CỤ CHÍNH (#/cheat)
  App.route('/cheat', function (params, query) {
    var root = h('div', { class: 'po-page' }), body = h('div'), tabs = h('div', { class: 'row po-mode-tabs', style: { gap: '8px', flexWrap: 'wrap' } }), cur = 0;

    var rolePill = h('span', { class: 'tag acc po-role-pill' },
      (window.MTProctorOrg && MTProctorOrg.rolePillLabel) ? MTProctorOrg.rolePillLabel() : 'Giám sát Thi cử AI'
    );
    if (window.MTProctorOrg) {
      var unsubHdr = MTProctorOrg.onChange(function () {
        if (rolePill.isConnected) rolePill.textContent = MTProctorOrg.rolePillLabel();
      });
      if (App.onLeave) App.onLeave(unsubHdr);
    }

    root.appendChild(h('div', { class: 'page-head' },
      h('div', null,
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginBottom: '6px' } },
          h('span', { class: 'tag bad' }, App.icon('shield'), 'AI Giám sát Phòng thi 24/7'),
          rolePill
        ),
        h('h1', null, 'Phát hiện gian lận thi cử'),
        h('p', { class: 'muted' }, 'Nhận diện tức thì hành vi sử dụng điện thoại, quay cóp, liếc bài — tự động chụp bằng chứng và gửi biên bản trực tiếp về Giáo viên & Gmail Nhà trường.')
      )
    ));

    var MODES = [
      ['live', 'Camera trực tiếp', livePanel],
      ['classroom', 'Giám sát cả phòng học (GV)', function () {
        return window.MTProctorOrg
          ? MTProctorOrg.renderClassroomProctorPanel({ onSwitchToOrg: function () { pick(2); } })
          : h('div', { class: 'card' }, 'Đang nạp mô-đun giám sát phòng học…');
      }],
      ['org', 'Nhà trường & Giáo viên', function () {
        return window.MTProctorOrg
          ? MTProctorOrg.renderOrgPanel()
          : h('div', { class: 'card' }, 'Đang nạp mô-đun phân quyền trường học…');
      }],
      ['video', 'Video quay sẵn', function () { return videoPanel(false); }],
      ['saved', 'Đã lưu của tôi', function () {
        var wrap = h('div', { class: 'col', style: { gap: '12px' } });
        if (window.MTCloudUI) wrap.appendChild(MTCloudUI.bar());
        if (window.MTCloudUI) wrap.appendChild(MTCloudUI.historyPanel());
        return wrap;
      }]
    ];

    function pick(i) {
      cur = i;
      App.clear(tabs); App.clear(body);
      MODES.forEach(function (m, j) {
        tabs.appendChild(h('button', {
          type: 'button',
          class: 'btn' + (i === j ? ' pri' : ''),
          'aria-pressed': i === j ? 'true' : 'false',
          onclick: function () { if (cur !== j) pick(j); }
        }, m[1]));
      });
      body.appendChild(MODES[i][2]());
    }

    var wantedTab = query && query.tab;
    var startIdx = 0;
    if (wantedTab) {
      for (var k = 0; k < MODES.length; k++) {
        if (MODES[k][0] === wantedTab) { startIdx = k; break; }
      }
    }
    pick(startIdx);

    root.appendChild(tabs);
    root.appendChild(h('div', { style: { height: '12px' } }));
    root.appendChild(body);
    root.appendChild(h('div', { class: 'small muted', style: { marginTop: '14px' } },
      'Phân quyền chuẩn: Quản trị viên (Admin) thêm Nhà trường kèm Gmail & mật khẩu ứng dụng → Tài khoản Nhà trường thêm Giáo viên → Giáo viên giám sát toàn bộ phòng học và nhận biên bản đồng thời cùng Nhà trường.'));
    return root;
  });
})();
