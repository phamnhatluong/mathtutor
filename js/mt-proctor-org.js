/*
 * MTProctorOrg — Hệ thống Giám sát Gian lận 3 Cấp (Admin -> Nhà trường -> Giáo viên)
 *  - Admin: Thêm / cấu hình Nhà trường (Tên trường, Email tài khoản trường, Gmail nhà trường + Mật khẩu ứng dụng).
 *  - Tài khoản Nhà trường: Thêm / quản lý Giáo viên của trường, xem hộp thư biên bản toàn trường.
 *  - Giáo viên: Kiểm tra gian lận của CẢ PHÒNG HỌC (quét toàn bộ camera học sinh WebRTC hoặc camera lớp học góc rộng),
 *    nhận diện ĐIỆN THOẠI tức thì (thấy điện thoại = báo cáo ngay), chụp ảnh bằng chứng có đóng khung & gửi báo cáo
 *    trực tiếp về CẢ Giáo viên lẫn Gmail Nhà trường.
 */
(function () {
  'use strict';

  var CACHE_KEY = 'mt_proctor_org_cache_v1';
  var SELECTED_SCHOOL_KEY = 'mt_proctor_selected_school_v1';

  var REASON_LABELS = {
    'sử dụng điện thoại': 'Phát hiện sử dụng điện thoại',
    'quay ra sau': 'Quay ra sau / không thấy mặt',
    'liếc sang nhìn bài': 'Quay / liếc sang bên nhìn bài',
    'cúi xuống': 'Cúi thấp khỏi bàn kéo dài'
  };

  var state = {
    loaded: false,
    loading: null,
    caller: {
      authenticated: false,
      email: '',
      name: '',
      orgRole: 'student',
      isSystemAdmin: false,
      canInspectClassroom: false
    },
    activeSchoolId: '',
    schools: [],
    incidents: []
  };

  var listeners = [];
  var reportCooldowns = {};

  function notify() {
    listeners.slice().forEach(function (fn) {
      try { fn(state); } catch (_) {}
    });
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (x) { return x !== fn; });
    };
  }

  function endpointUrl() {
    if (window.MTMobileShell && typeof window.MTMobileShell.buildEndpointUrl === 'function') {
      return window.MTMobileShell.buildEndpointUrl('proctor', window.MT_CONFIG, window.location);
    }
    return '/proctor-alert';
  }

  function readLocalCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.schools)) {
        state.schools = parsed.schools;
        if (parsed.activeSchoolId) state.activeSchoolId = parsed.activeSchoolId;
      }
    } catch (_) {}
  }

  function writeLocalCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        activeSchoolId: state.activeSchoolId,
        schools: state.schools
      }));
    } catch (_) {}
  }

  readLocalCache();

  function currentUserInfo() {
    var u = (window.App && App.state && App.state.user) || {};
    var cur = window.MT_CUR || {};
    var pf = u.profile || {};
    return {
      uid: String(u.uid || cur.uid || u.id || ''),
      email: String(u.email || cur.email || '').trim().toLowerCase(),
      name: String(u.name || cur.name || 'Học sinh').trim(),
      role: String(u.role || cur.role || 'student'),
      className: String(pf.className || ''),
      schoolName: String(pf.school || '')
    };
  }

  function isLocalHost() {
    var h = String((window.location && window.location.hostname) || '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1';
  }

  function buildAuthPayload() {
    var u = currentUserInfo();
    var fbCfg = (window.MT_CLOUD && window.MT_CLOUD.firebase) || {};
    var tokP = (window.MTCloud && typeof window.MTCloud.getIdToken === 'function')
      ? window.MTCloud.getIdToken()
      : Promise.resolve('');
    return tokP.then(function (idToken) {
      var payload = {
        idToken: idToken || '',
        firebaseApiKey: fbCfg.apiKey || ''
      };
      if (isLocalHost() && u.email) {
        payload.devCallerEmail = u.email;
        payload.devCallerName = u.name;
      }
      return payload;
    });
  }

  function apiCall(action, extra) {
    return buildAuthPayload().then(function (authData) {
      var body = Object.assign({}, authData, extra || {}, { action: action });
      var headers = { 'content-type': 'application/json' };
      if (authData.idToken) headers['x-firebase-token'] = authData.idToken;
      if (authData.devCallerEmail) headers['x-mt-dev-email'] = authData.devCallerEmail;
      return fetch(endpointUrl(), {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        cache: 'no-store'
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || j.ok === false) {
          var err = new Error(j.error || ('Lỗi máy chủ giám sát (' + r.status + ')'));
          err.code = j.code || '';
          throw err;
        }
        return j;
      });
    });
  }

  // Đồng bộ danh sách trường (kèm smtpCipher mã hóa AES-256-GCM, KHÔNG chứa mật khẩu trần) lên Firestore để đa thiết bị cùng thấy
  function syncSchoolToFirestore(school) {
    if (!school || !school.id || !window.MTCloud || !MTCloud.firebaseReady() || !MTCloud.state || !MTCloud.state.user) {
      return Promise.resolve();
    }
    return MTCloud.fsApi().then(function (api) {
      var F = api.F, db = api.db;
      var teacherList = Array.isArray(school.teachers) ? school.teachers : [];
      var docData = {
        id: school.id,
        name: school.name,
        code: school.code || '',
        schoolAccountEmail: String(school.schoolAccountEmail || '').toLowerCase(),
        schoolGmail: String(school.schoolGmail || '').toLowerCase(),
        schoolGmailMasked: school.schoolGmailMasked || '',
        hasGmailPass: !!school.hasGmailPass,
        smtpCipher: school.smtpCipher || '',
        teachers: teacherList,
        teacherEmails: teacherList.map(function (t) { return String(t.email || '').toLowerCase(); }).filter(Boolean),
        teacherCount: teacherList.length,
        updatedAt: Date.now()
      };
      return F.setDoc(F.doc(db, 'proctorSchools', school.id), docData, { merge: true });
    }).catch(function () {});
  }

  function loadSchoolsFromFirestoreFallback() {
    if (!window.MTCloud || !MTCloud.firebaseReady() || !MTCloud.state || !MTCloud.state.user) {
      return Promise.resolve([]);
    }
    return MTCloud.fsApi().then(function (api) {
      var F = api.F, db = api.db;
      return F.getDocs(F.query(F.collection(db, 'proctorSchools'), F.limit(50)));
    }).then(function (snap) {
      return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    }).catch(function () { return []; });
  }

  function recomputeLocalRoleFallback() {
    var u = currentUserInfo();
    var isSysAdmin = u.role === 'admin' || !!(window.MTAuth && MTAuth.isAdminEmail && MTAuth.isAdminEmail(u.email));
    if (isSysAdmin) {
      state.caller.isSystemAdmin = true;
      state.caller.orgRole = 'admin';
      state.caller.canInspectClassroom = true;
      return;
    }
    if (!u.email) return;
    var isSchool = state.schools.some(function (s) {
      return String(s.schoolAccountEmail || '').toLowerCase() === u.email ||
        String(s.schoolGmail || '').toLowerCase() === u.email;
    });
    if (isSchool) {
      state.caller.orgRole = 'school';
      state.caller.canInspectClassroom = true;
      return;
    }
    var isTeacher = state.schools.some(function (s) {
      var arr = Array.isArray(s.teachers) ? s.teachers : [];
      var emails = Array.isArray(s.teacherEmails) ? s.teacherEmails : [];
      return emails.indexOf(u.email) >= 0 || arr.some(function (t) { return String(t.email || '').toLowerCase() === u.email; });
    });
    if (isTeacher) {
      state.caller.orgRole = 'teacher';
      state.caller.canInspectClassroom = true;
    }
  }

  function refresh(force) {
    if (!force && state.loading) return state.loading;
    state.loading = apiCall('me').then(function (res) {
      state.loaded = true;
      state.loading = null;
      if (res.caller) state.caller = res.caller;
      var serverSchools = Array.isArray(res.schools) ? res.schools : [];
      if (serverSchools.length) {
        state.schools = serverSchools;
      }
      state.incidents = Array.isArray(res.incidents) ? res.incidents : [];
      if (res.activeSchoolId) state.activeSchoolId = res.activeSchoolId;
      if (!state.activeSchoolId && state.schools[0]) state.activeSchoolId = state.schools[0].id;

      // Merge Firestore schools if serverless instance restarted without KV
      return loadSchoolsFromFirestoreFallback().then(function (fsSchools) {
        if (fsSchools.length) {
          var byId = {};
          state.schools.forEach(function (s) { byId[s.id] = s; });
          fsSchools.forEach(function (fsS) {
            if (!byId[fsS.id]) {
              state.schools.push(fsS);
            } else if (!byId[fsS.id].smtpCipher && fsS.smtpCipher) {
              byId[fsS.id].smtpCipher = fsS.smtpCipher;
            }
          });
        }
        recomputeLocalRoleFallback();
        if (!state.activeSchoolId && state.schools[0]) state.activeSchoolId = state.schools[0].id;
        writeLocalCache();
        notify();
        return state;
      });
    }).catch(function () {
      state.loading = null;
      recomputeLocalRoleFallback();
      notify();
      return state;
    });
    return state.loading;
  }

  function getSelectedSchoolId() {
    try {
      var saved = localStorage.getItem(SELECTED_SCHOOL_KEY) || '';
      if (saved && state.schools.some(function (s) { return s.id === saved; })) return saved;
    } catch (_) {}
    if (state.activeSchoolId && state.schools.some(function (s) { return s.id === state.activeSchoolId; })) {
      return state.activeSchoolId;
    }
    var u = currentUserInfo();
    if (u.schoolName) {
      var fold = window.App && App.fold ? App.fold : function (x) { return String(x || '').toLowerCase(); };
      var target = fold(u.schoolName);
      var hit = state.schools.filter(function (s) { return fold(s.name).indexOf(target) >= 0 || target.indexOf(fold(s.name)) >= 0; })[0];
      if (hit) return hit.id;
    }
    return state.schools[0] ? state.schools[0].id : '';
  }

  function setSelectedSchoolId(id) {
    try {
      if (id) localStorage.setItem(SELECTED_SCHOOL_KEY, id);
    } catch (_) {}
  }

  function getSelectedSchool(explicitId) {
    var sid = explicitId || getSelectedSchoolId();
    return state.schools.filter(function (s) { return s.id === sid; })[0] || state.schools[0] || null;
  }

  function canInspectClassroom() {
    recomputeLocalRoleFallback();
    return !!(state.caller && state.caller.canInspectClassroom);
  }

  function rolePillLabel() {
    recomputeLocalRoleFallback();
    var r = (state.caller && state.caller.orgRole) || 'student';
    var sch = getSelectedSchool();
    if (r === 'admin') return 'Quản trị viên Hệ thống';
    if (r === 'school') return 'Nhà trường' + (sch ? (' · ' + sch.name) : '');
    if (r === 'teacher') return 'Giáo viên' + (sch ? (' · ' + sch.name) : '');
    return 'Học sinh' + (sch ? (' · ' + sch.name) : '');
  }
  function roleBadgeLabel() {
    recomputeLocalRoleFallback();
    var r = (state.caller && state.caller.orgRole) || 'student';
    var sch = getSelectedSchool();
    if (r === 'admin') return 'Quản trị viên Hệ thống (Toàn quyền Thêm Trường & Giám sát)';
    if (r === 'school') return 'Tài khoản Nhà trường' + (sch ? (' · ' + sch.name) : '') + ' (Quản lý Giáo viên & Hộp thư Vi phạm)';
    if (r === 'teacher') return 'Tài khoản Giáo viên' + (sch ? (' · ' + sch.name) : '') + ' (Giám sát Gian lận Cả Phòng học)';
    return 'Tài khoản Học sinh' + (sch ? (' · ' + sch.name) : '');
  }

  /**
   * Lập biên bản gian lận + chụp ảnh bằng chứng có đóng khung & gửi trực tiếp về Gmail Nhà trường + Giáo viên.
   */
  function reportViolation(opts) {
    opts = opts || {};
    var u = currentUserInfo();
    var school = getSelectedSchool(opts.schoolId);
    var reasons = Array.isArray(opts.reasons) ? opts.reasons : (opts.reason ? [opts.reason] : []);
    var isPhone = reasons.indexOf('sử dụng điện thoại') >= 0 || /điện thoại|phone/i.test(String(opts.violationLabel || ''));
    var label = opts.violationLabel || reasons.map(function (r) { return REASON_LABELS[r] || r; }).join(' + ') || 'Dấu hiệu nghi vấn gian lận';

    var studentKey = String(opts.studentUid || opts.studentName || u.uid || 'local');
    var reasonKey = isPhone ? 'phone' : (reasons[0] || 'pose');
    var coolKey = studentKey + '::' + reasonKey;
    var now = Date.now();
    if (!opts.force && reportCooldowns[coolKey] && (now - reportCooldowns[coolKey]) < 16000) {
      return Promise.resolve({ skippedCooldown: true });
    }
    reportCooldowns[coolKey] = now;

    if (window.MTMobileShell && typeof window.MTMobileShell.haptic === 'function') {
      window.MTMobileShell.haptic('warning');
    }

    var snapP;
    if (opts.imageDataUrl) {
      snapP = Promise.resolve({ dataUrl: opts.imageDataUrl, blob: opts.imageBlob || null });
    } else if (opts.sourceEl && window.MTPose && typeof window.MTPose.captureEvidencePhoto === 'function') {
      snapP = window.MTPose.captureEvidencePhoto(opts.sourceEl, {
        phones: opts.phones || [],
        reasonLabel: isPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : label,
        studentName: opts.studentName || u.name,
        roomTitle: opts.roomTitle || '',
        examTitle: opts.examTitle || '',
        schoolName: school ? school.name : ''
      });
    } else {
      snapP = Promise.resolve(null);
    }

    return snapP.then(function (snap) {
      var cloudP = Promise.resolve('');
      if (snap && snap.blob && window.MTCloud && MTCloud.firebaseReady() && MTCloud.cloudinaryReady() && MTCloud.state && MTCloud.state.user) {
        cloudP = MTCloud.uploadImage(snap.blob).then(function (img) { return (img && img.url) || ''; }).catch(function () { return ''; });
      }
      return cloudP.then(function (cloudUrl) {
        return apiCall('report-violation', {
          schoolId: school ? school.id : (opts.schoolId || ''),
          schoolName: school ? school.name : (opts.schoolName || u.schoolName || ''),
          smtpCipher: (school && school.smtpCipher) || '',
          roomId: opts.roomId || '',
          roomTitle: opts.roomTitle || '',
          examTitle: opts.examTitle || '',
          studentUid: opts.studentUid || u.uid,
          studentName: opts.studentName || u.name,
          studentEmail: opts.studentEmail || (state.caller.orgRole === 'student' ? u.email : ''),
          studentClass: opts.studentClass || u.className,
          teacherEmail: opts.teacherEmail || (canInspectClassroom() ? u.email : ''),
          teacherName: opts.teacherName || (canInspectClassroom() ? u.name : ''),
          reasons: reasons,
          violationLabel: label,
          timecode: opts.timecode || '',
          note: opts.note || '',
          imageDataUrl: (snap && snap.dataUrl) || '',
          imageUrl: cloudUrl || opts.imageUrl || ''
        });
      });
    }).then(function (res) {
      if (res && res.incident) {
        state.incidents.unshift(res.incident);
        notify();
        if (window.MTCloud && MTCloud.firebaseReady() && MTCloud.state && MTCloud.state.user) {
          MTCloud.fsApi().then(function (api) {
            var F = api.F, db = api.db;
            var lite = Object.assign({}, res.incident);
            delete lite.imagePreview;
            return F.setDoc(F.doc(db, 'proctorIncidents', res.incident.id), lite);
          }).catch(function () {});
        }
      }
      if (!opts.silentToast && window.App && App.toast) {
        var msg = res.emailSent
          ? ('Đã báo cáo + gửi ảnh bằng chứng về Gmail Nhà trường & Giáo viên (' + (res.recipients || []).join(', ') + ')')
          : ('Đã lập biên bản bằng chứng gửi Nhà trường & Giáo viên (' + (res.emailNote || 'đã lưu hộp thư') + ')');
        App.toast(msg, isPhone ? 'err' : 'ok');
      }
      return res;
    });
  }

  // =========================================================================
  // GIAO DIỆN 1: QUẢN LÝ PHÂN CẤP ADMIN -> NHÀ TRƯỜNG -> GIÁO VIÊN & HỘP THƯ VI PHẠM
  // =========================================================================
  function renderOrgPanel() {
    var h = App.h;
    var root = h('div', { class: 'po-wrap col', style: { gap: '14px' } });
    var body = h('div', { class: 'col', style: { gap: '14px' } });
    root.appendChild(body);

    function draw() {
      App.clear(body);
      recomputeLocalRoleFallback();
      var role = (state.caller && state.caller.orgRole) || 'student';
      var isSysAdmin = !!(state.caller && state.caller.isSystemAdmin);

      // Thanh trạng thái vai trò hiện tại
      var roleCard = h('div', { class: 'card po-role-banner' },
        h('div', { class: 'row sp', style: { gap: '10px', flexWrap: 'wrap' } },
          h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } },
            h('span', { class: 'po-badge-ic' }, App.icon('shield')),
            h('div', { class: 'col', style: { gap: '2px' } },
              h('b', null, roleBadgeLabel()),
              h('span', { class: 'small muted' },
                'Chuỗi phân quyền: Admin thêm Nhà trường (kèm Gmail & mật khẩu) → Nhà trường thêm Giáo viên → Giáo viên giám sát gian lận cả phòng học & gửi ảnh bằng chứng.')
            )
          ),
          h('button', {
            type: 'button',
            class: 'btn sm',
            onclick: function (ev) {
              App.btnBusy(ev.currentTarget, function () { return refresh(true); }).then(draw);
            }
          }, App.icon('refresh'), 'Đồng bộ')
        )
      );
      body.appendChild(roleCard);

      // 1. Khung dành cho ADMIN: Thêm / Sửa Nhà trường + Gmail & Mật khẩu
      if (isSysAdmin) {
        var sName = h('input', { type: 'text', placeholder: 'Ví dụ: Trường THPT Nguyễn Du', maxlength: 140 });
        var sCode = h('input', { type: 'text', placeholder: 'Ví dụ: THPT-ND', maxlength: 32 });
        var sGmail = h('input', { type: 'email', placeholder: 'gmail-nha-truong@gmail.com', autocomplete: 'off' });
        var sPass = h('input', { type: 'password', placeholder: 'Mật khẩu Gmail hoặc Mật khẩu ứng dụng 16 ký tự', autocomplete: 'new-password' });
        var sAccEmail = h('input', { type: 'email', placeholder: 'Để trống nếu dùng chính Gmail trường làm tài khoản đăng nhập', autocomplete: 'off' });
        var editSchoolId = '';
        var formTitle = h('h3', { style: { margin: 0 } }, 'Thêm Nhà trường & Gmail nhận/gửi báo cáo gian lận (Quyền Admin)');
        var cancelEditBtn = h('button', {
          type: 'button',
          class: 'btn',
          hidden: true,
          onclick: function () {
            editSchoolId = '';
            sName.value = ''; sCode.value = ''; sGmail.value = ''; sPass.value = ''; sAccEmail.value = '';
            formTitle.textContent = 'Thêm Nhà trường & Gmail nhận/gửi báo cáo gian lận (Quyền Admin)';
            cancelEditBtn.hidden = true;
          }
        }, 'Hủy sửa');

        var saveSchoolBtn = h('button', {
          type: 'button',
          class: 'btn pri',
          onclick: function () {
            App.btnBusy(saveSchoolBtn, function () {
              return apiCall('upsert-school', {
                id: editSchoolId,
                name: sName.value.trim(),
                code: sCode.value.trim(),
                schoolGmail: sGmail.value.trim(),
                schoolGmailPass: sPass.value.trim(),
                schoolAccountEmail: sAccEmail.value.trim() || sGmail.value.trim()
              });
            }).then(function (r) {
              if (r && r.school) return syncSchoolToFirestore(r.school);
            }).then(function () {
              App.toast(editSchoolId ? 'Đã cập nhật thông tin nhà trường.' : 'Đã thêm nhà trường & mã hóa lưu mật khẩu Gmail.', 'ok');
              editSchoolId = '';
              return refresh(true);
            }).then(draw).catch(function (e) { App.toast(e.message, 'err'); });
          }
        }, App.icon('plus'), 'Lưu Nhà trường');

        var adminCard = h('div', { class: 'card col', style: { gap: '10px' } },
          formTitle,
          h('p', { class: 'small muted', style: { margin: 0 } },
            'Mật khẩu Gmail nhà trường được mã hóa AES-256-GCM trên máy chủ (tuyệt đối không hiển thị lại ra ngoài). Khuyên dùng Mật khẩu ứng dụng 16 ký tự của Google (App Password) để gửi đính kèm ảnh bằng chứng ổn định nhất.'),
          h('div', { class: 'grid g2' },
            App.field('Tên nhà trường *', sName),
            App.field('Mã trường / Khối', sCode)
          ),
          h('div', { class: 'grid g2' },
            App.field('Gmail Nhà trường (gửi & nhận biên bản) *', sGmail),
            App.field('Mật khẩu Gmail / Mật khẩu ứng dụng *', sPass)
          ),
          App.field('Email tài khoản quản lý Trường (người đăng nhập email này sẽ có quyền Thêm Giáo viên)', sAccEmail),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, saveSchoolBtn, cancelEditBtn)
        );

        if (state.schools.length) {
          var sList = h('div', { class: 'po-school-grid' });
          state.schools.forEach(function (sc) {
            sList.appendChild(h('div', { class: 'po-item-card col', style: { gap: '6px' } },
              h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
                h('div', null,
                  h('b', null, sc.name),
                  sc.code ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, sc.code) : null
                ),
                h('span', { class: 'tag ' + (sc.hasGmailPass ? 'ok' : 'warn') }, sc.hasGmailPass ? 'Đã cấu hình Gmail + Mật khẩu' : 'Thiếu mật khẩu')
              ),
              h('div', { class: 'small muted' }, 'Gmail báo cáo: ' + (sc.schoolGmail || sc.schoolGmailMasked) + ' · Tài khoản trường: ' + (sc.schoolAccountEmail || sc.schoolGmail)),
              h('div', { class: 'small' }, 'Số giáo viên đã cấp quyền: ', h('b', null, String(sc.teacherCount || (sc.teachers && sc.teachers.length) || 0))),
              h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', marginTop: '4px' } },
                h('button', {
                  type: 'button',
                  class: 'btn sm',
                  onclick: function (ev) {
                    App.btnBusy(ev.currentTarget, function () {
                      return apiCall('test-email', { schoolId: sc.id, smtpCipher: sc.smtpCipher || '' });
                    }).then(function (r) {
                      App.toast('Đã gửi email kiểm tra thành công tới ' + (r.recipients || []).join(', '), 'ok');
                    }).catch(function (e) { App.toast(e.message, 'err'); });
                  }
                }, App.icon('mail'), 'Thử gửi Gmail'),
                h('button', {
                  type: 'button',
                  class: 'btn sm',
                  onclick: function () {
                    editSchoolId = sc.id;
                    sName.value = sc.name || '';
                    sCode.value = sc.code || '';
                    sGmail.value = sc.schoolGmail || '';
                    sAccEmail.value = sc.schoolAccountEmail || '';
                    sPass.value = '';
                    sPass.placeholder = 'Để trống nếu giữ nguyên mật khẩu hiện tại';
                    formTitle.textContent = 'Đang sửa trường: ' + sc.name;
                    cancelEditBtn.hidden = false;
                    sName.focus();
                  }
                }, 'Sửa'),
                h('button', {
                  type: 'button',
                  class: 'btn sm',
                  onclick: function () {
                    state.activeSchoolId = sc.id;
                    setSelectedSchoolId(sc.id);
                    draw();
                  }
                }, 'Quản lý GV (' + (sc.teacherCount || (sc.teachers && sc.teachers.length) || 0) + ')'),
                h('button', {
                  type: 'button',
                  class: 'btn sm bad',
                  onclick: function () {
                    App.modal('Xóa nhà trường?', h('p', null, 'Xóa trường "' + sc.name + '" khỏi danh sách giám sát?'), [
                      { label: 'Hủy' },
                      {
                        label: 'Xóa trường',
                        cls: 'bad',
                        onclick: function (close) {
                          close();
                          apiCall('delete-school', { schoolId: sc.id }).then(function () { return refresh(true); }).then(draw).catch(function (e) { App.toast(e.message, 'err'); });
                        }
                      }
                    ]);
                  }
                }, 'Xóa')
              )
            ));
          });
          adminCard.appendChild(h('h4', { style: { margin: '8px 0 2px' } }, 'Danh sách Nhà trường trên hệ thống (' + state.schools.length + ')'));
          adminCard.appendChild(sList);
        }
        body.appendChild(adminCard);
      }

      // 2. Khung dành cho TÀI KHOẢN NHÀ TRƯỜNG (và Admin): Thêm & Quản lý Giáo viên của trường
      var manageableSchools = state.schools.filter(function (sc) {
        if (isSysAdmin) return true;
        var myE = currentUserInfo().email;
        return myE && (String(sc.schoolAccountEmail || '').toLowerCase() === myE || String(sc.schoolGmail || '').toLowerCase() === myE);
      });

      if (manageableSchools.length > 0) {
        var targetSchool = manageableSchools.filter(function (s) { return s.id === state.activeSchoolId; })[0] || manageableSchools[0];
        var schoolSel = manageableSchools.length > 1
          ? h('select', {
              'aria-label': 'Chọn trường để quản lý giáo viên',
              onchange: function () {
                state.activeSchoolId = schoolSel.value;
                setSelectedSchoolId(schoolSel.value);
                draw();
              }
            }, manageableSchools.map(function (s) {
              return h('option', { value: s.id, selected: s.id === targetSchool.id || null }, s.name);
            }))
          : null;

        var tName = h('input', { type: 'text', placeholder: 'Ví dụ: Thầy Nguyễn Văn A', maxlength: 80 });
        var tEmail = h('input', { type: 'email', placeholder: 'giaovien@gmail.com', maxlength: 140 });
        var tClass = h('input', { type: 'text', placeholder: 'Ví dụ: Tổ Toán · Lớp 12A1, 12A2', maxlength: 80 });

        var addTBtn = h('button', {
          type: 'button',
          class: 'btn pri',
          onclick: function () {
            App.btnBusy(addTBtn, function () {
              return apiCall('add-teacher', {
                schoolId: targetSchool.id,
                name: tName.value.trim(),
                email: tEmail.value.trim(),
                subjectClass: tClass.value.trim()
              });
            }).then(function (r) {
              if (r && r.school) return syncSchoolToFirestore(r.school);
            }).then(function () {
              App.toast('Đã cấp quyền Giáo viên giám sát phòng học cho ' + tEmail.value.trim(), 'ok');
              tName.value = ''; tEmail.value = ''; tClass.value = '';
              return refresh(true);
            }).then(draw).catch(function (e) { App.toast(e.message, 'err'); });
          }
        }, App.icon('plus'), 'Thêm Giáo viên');

        var teachers = Array.isArray(targetSchool.teachers) ? targetSchool.teachers : [];
        var teacherCard = h('div', { class: 'card col', style: { gap: '10px' } },
          h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
            h('h3', { style: { margin: 0 } }, 'Quản lý Giáo viên coi thi — ' + targetSchool.name),
            schoolSel
          ),
          h('p', { class: 'small muted', style: { margin: 0 } },
            'Người dùng đăng nhập bằng email Giáo viên dưới đây sẽ được mở khóa công cụ "Kiểm tra gian lận của cả phòng học". Khi có gian lận hoặc phát hiện điện thoại, biên bản kèm ảnh bằng chứng sẽ gửi đồng thời về cả Giáo viên lẫn Gmail Nhà trường (' + (targetSchool.schoolGmail || targetSchool.schoolGmailMasked) + ').'),
          h('div', { class: 'grid g3' },
            App.field('Họ tên Giáo viên *', tName),
            App.field('Email tài khoản Giáo viên *', tEmail),
            App.field('Tổ / Lớp phụ trách', tClass)
          ),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, addTBtn)
        );

        // Nếu đây là Tài khoản Nhà trường (không phải Admin hệ thống), cho phép cập nhật lại mật khẩu Gmail của trường mình
        if (!isSysAdmin && role === 'school') {
          var newPwIn = h('input', { type: 'password', placeholder: 'Nhập mật khẩu ứng dụng Gmail mới nếu muốn cập nhật' });
          var updPwBtn = h('button', {
            type: 'button',
            class: 'btn sm',
            onclick: function () {
              if (!newPwIn.value.trim()) { App.toast('Hãy nhập mật khẩu ứng dụng Gmail mới.', 'err'); return; }
              App.btnBusy(updPwBtn, function () {
                return apiCall('upsert-school', { id: targetSchool.id, schoolGmailPass: newPwIn.value.trim() });
              }).then(function (r) {
                if (r && r.school) return syncSchoolToFirestore(r.school);
              }).then(function () {
                newPwIn.value = '';
                App.toast('Đã cập nhật mật khẩu Gmail nhà trường.', 'ok');
                return refresh(true);
              }).then(draw).catch(function (e) { App.toast(e.message, 'err'); });
            }
          }, 'Cập nhật mật khẩu Gmail');
          var testMailBtn = h('button', {
            type: 'button',
            class: 'btn sm',
            onclick: function () {
              App.btnBusy(testMailBtn, function () {
                return apiCall('test-email', { schoolId: targetSchool.id, smtpCipher: targetSchool.smtpCipher || '' });
              }).then(function () { App.toast('Gửi thử Gmail thành công!', 'ok'); }).catch(function (e) { App.toast(e.message, 'err'); });
            }
          }, App.icon('mail'), 'Gửi thử Gmail trường');
          teacherCard.appendChild(h('details', { class: 'acc-d' },
            h('summary', { class: 'small', style: { fontWeight: 600, cursor: 'pointer' } }, 'Cấu hình lại mật khẩu Gmail của trường (' + (targetSchool.schoolGmail || targetSchool.schoolGmailMasked) + ')'),
            h('div', { class: 'row body', style: { gap: '8px', flexWrap: 'wrap', marginTop: '8px' } }, newPwIn, updPwBtn, testMailBtn)
          ));
        }

        if (!teachers.length) {
          teacherCard.appendChild(h('div', { class: 'small muted' }, 'Chưa có giáo viên nào trong danh sách của trường này.'));
        } else {
          var tGrid = h('div', { class: 'po-school-grid' });
          teachers.forEach(function (t) {
            tGrid.appendChild(h('div', { class: 'po-item-card row sp', style: { gap: '10px', flexWrap: 'wrap' } },
              h('div', { class: 'col', style: { gap: '2px', minWidth: 0 } },
                h('b', null, t.name),
                h('span', { class: 'small muted' }, t.email + (t.subjectClass ? (' · ' + t.subjectClass) : ''))
              ),
              h('button', {
                type: 'button',
                class: 'btn sm bad',
                onclick: function () {
                  apiCall('remove-teacher', { schoolId: targetSchool.id, email: t.email })
                    .then(function (r) { if (r && r.school) return syncSchoolToFirestore(r.school); })
                    .then(function () { return refresh(true); })
                    .then(draw)
                    .catch(function (e) { App.toast(e.message, 'err'); });
                }
              }, 'Gỡ quyền')
            ));
          });
          teacherCard.appendChild(tGrid);
        }
        body.appendChild(teacherCard);
      }

      // 3. Hộp thư Biên bản Gian lận & Ảnh Bằng chứng (cho Admin, Nhà trường, Giáo viên)
      if (role === 'admin' || role === 'school' || role === 'teacher') {
        var incCard = h('div', { class: 'card col', style: { gap: '10px' } },
          h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
            h('h3', { style: { margin: 0 } }, 'Hộp thư Biên bản Gian lận & Ảnh Bằng chứng (' + state.incidents.length + ')'),
            h('span', { class: 'tag acc' }, 'Tự động gửi đồng thời Giáo viên + Nhà trường')
          )
        );
        if (!state.incidents.length) {
          incCard.appendChild(App.empty('shield', 'Chưa ghi nhận biên bản vi phạm nào', 'Khi hệ thống AI phát hiện điện thoại hoặc giáo viên lập biên bản trong phòng học, toàn bộ thông tin và ảnh bằng chứng sẽ xuất hiện tại đây và gửi về Gmail Nhà trường.'));
        } else {
          var incList = h('div', { class: 'po-incident-list' });
          state.incidents.forEach(function (inc) {
            var photoSrc = inc.imageUrl || inc.imagePreview || '';
            incList.appendChild(h('article', { class: 'po-inc-card' + (inc.isPhone ? ' is-phone' : '') },
              photoSrc
                ? h('div', { class: 'po-inc-thumb' },
                    h('img', {
                      src: photoSrc,
                      alt: 'Bằng chứng: ' + inc.studentName,
                      loading: 'lazy',
                      onclick: function () {
                        App.modal('Ảnh bằng chứng — ' + inc.studentName, h('div', { class: 'col', style: { gap: '8px' } },
                          h('img', { src: photoSrc, alt: inc.violationLabel, style: { width: '100%', borderRadius: '12px', border: '1px solid var(--line)' } }),
                          h('div', { class: 'small muted' }, inc.violationLabel + ' · ' + App.dt(inc.createdAt))
                        ), [{ label: 'Đóng' }]);
                      }
                    })
                  )
                : null,
              h('div', { class: 'col', style: { gap: '4px', flex: '1', minWidth: 0 } },
                h('div', { class: 'row sp', style: { gap: '6px', flexWrap: 'wrap' } },
                  h('span', { class: 'tag ' + (inc.isPhone ? 'bad' : 'warn') }, inc.isPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : 'Nghi vấn tư thế'),
                  h('span', { class: 'small muted' }, App.dt(inc.createdAt))
                ),
                h('b', null, inc.studentName + (inc.studentClass ? (' (Lớp ' + inc.studentClass + ')') : '') + ' — ' + inc.violationLabel),
                h('div', { class: 'small muted' },
                  [inc.schoolName, inc.roomTitle || inc.examTitle || 'Phiên trực tuyến', inc.teacherName ? ('GV: ' + inc.teacherName) : ''].filter(Boolean).join(' · ')
                ),
                inc.note ? h('div', { class: 'small' }, 'Ghi chú: ' + inc.note) : null,
                h('div', { class: 'small ' + (inc.emailSent ? 'po-ok-txt' : 'muted') },
                  inc.emailSent
                    ? ('Đã gửi Gmail kèm bằng chứng tới: ' + (inc.recipients || []).join(', '))
                    : (inc.emailError || 'Đã lưu biên bản trực tuyến'))
              )
            ));
          });
          incCard.appendChild(incList);
        }
        body.appendChild(incCard);
      } else {
        // Học sinh xem danh sách trường đang kết nối & chọn trường của mình
        var studentCard = h('div', { class: 'card col', style: { gap: '8px' } },
          h('h3', { style: { margin: 0 } }, 'Kết nối Nhà trường & Quy chế Giám sát Điện thoại'),
          h('p', { class: 'small muted', style: { margin: 0 } },
            'Khi tham gia phòng học hoặc kỳ thi nghiêm túc có bật giám sát, nếu đưa điện thoại vào khung hình camera, hệ thống AI sẽ tự động chụp khung hình bằng chứng và gửi báo cáo trực tiếp về Giáo viên coi thi & Gmail Nhà trường.'),
          state.schools.length
            ? App.field('Trường học của bạn', h('select', {
                onchange: function (ev) { setSelectedSchoolId(ev.currentTarget.value); App.toast('Đã chọn trường giám sát.', 'ok'); }
              }, state.schools.map(function (s) {
                return h('option', { value: s.id, selected: s.id === getSelectedSchoolId() || null }, s.name + (s.code ? (' (' + s.code + ')') : ''));
              })))
            : h('div', { class: 'small muted' }, 'Hiện chưa có nhà trường nào được Admin đăng ký trên máy chủ này.')
        );
        body.appendChild(studentCard);
      }
    }

    refresh(false).then(draw);
    return root;
  }

  // =========================================================================
  // GIAO DIỆN 2: GIÁM SÁT GIAN LẬN CẢ PHÒNG HỌC (DÀNH CHO GIÁO VIÊN / NHÀ TRƯỜNG / ADMIN)
  // =========================================================================
  function renderClassroomProctorPanel(opts) {
    opts = opts || {};
    var h = App.h;
    var root = h('div', { class: 'po-classroom col', style: { gap: '12px' } });
    var scanTimer = null;
    var roomCamMon = null;
    var isScanningTiles = false;
    var tileTrackers = {};
    var tileIndex = 0;

    function stopAll() {
      isScanningTiles = false;
      if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
      if (roomCamMon) { try { roomCamMon.stop('leave'); } catch (_) {} roomCamMon = null; }
    }
    if (window.App && App.onLeave) App.onLeave(stopAll);

    var body = h('div', { class: 'col', style: { gap: '12px' } });
    root.appendChild(body);

    function draw() {
      stopAll();
      App.clear(body);
      recomputeLocalRoleFallback();

      if (!canInspectClassroom()) {
        body.appendChild(h('div', { class: 'card' },
          App.empty(
            'lock',
            'Chức năng dành riêng cho Giáo viên & Nhà trường',
            'Tài khoản hiện tại chưa được Nhà trường thêm vào danh sách Giáo viên coi thi. Hãy nhờ Tài khoản Nhà trường (hoặc Admin) thêm email của bạn tại mục "Nhà trường & Giáo viên".',
            h('div', { class: 'row', style: { gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } },
              h('a', { class: 'btn pri', href: '#/rooms' }, App.icon('video'), 'Vào Phòng học nhóm'),
              opts.onSwitchToOrg ? h('button', { type: 'button', class: 'btn', onclick: opts.onSwitchToOrg }, 'Mở mục Nhà trường & Giáo viên') : null
            )
          )
        ));
        return;
      }

      var selectedSchoolId = getSelectedSchoolId();
      var schoolSelect = h('select', {
        'aria-label': 'Trường nhận báo cáo',
        onchange: function () {
          selectedSchoolId = schoolSelect.value;
          setSelectedSchoolId(selectedSchoolId);
        }
      }, state.schools.length
        ? state.schools.map(function (s) { return h('option', { value: s.id, selected: s.id === selectedSchoolId || null }, s.name + ' (' + (s.schoolGmail || s.schoolGmailMasked) + ')'); })
        : [h('option', { value: '' }, 'Chưa có trường (Admin cần thêm trường trước)')]
      );

      var roomTitleIn = h('input', {
        type: 'text',
        value: opts.roomTitle || 'Phòng kiểm tra Toán THPT',
        placeholder: 'Tên phòng học / lớp coi thi (vd: Lớp 12A1 - Kiểm tra 45 phút)'
      });
      var autoReportChk = h('input', { type: 'checkbox', checked: true, id: 'po-auto-mail' });
      var autoPoseChk = h('input', { type: 'checkbox', checked: false, id: 'po-auto-pose' });

      body.appendChild(h('div', { class: 'card col', style: { gap: '10px' } },
        h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
          h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } },
            h('span', { class: 'po-badge-ic is-alert' }, App.icon('shield')),
            h('div', null,
              h('b', null, 'Trung tâm Giáo viên: Kiểm tra Gian lận Cả Phòng học'),
              h('div', { class: 'small muted' }, roleBadgeLabel())
            )
          ),
          h('span', { class: 'tag bad' }, 'Thấy điện thoại = Báo cáo ngay')
        ),
        h('div', { class: 'grid g2' },
          App.field('Nhà trường nhận biên bản Gmail', schoolSelect),
          App.field('Tên phòng học / Kỳ kiểm tra', roomTitleIn)
        ),
        h('label', { class: 'row', for: 'po-auto-mail', style: { flexWrap: 'nowrap' } },
          autoReportChk,
          h('span', { class: 'small', style: { flex: 1 } }, 'Tự động chụp ảnh bằng chứng & gửi ngay về cả Giáo viên lẫn Gmail Nhà trường khi phát hiện ĐIỆN THOẠI.')
        ),
        h('label', { class: 'row', for: 'po-auto-pose', style: { flexWrap: 'nowrap' } },
          autoPoseChk,
          h('span', { class: 'small muted', style: { flex: 1 } }, 'Gửi báo cáo tự động cả với lỗi quay ra sau / liếc bài kéo dài (mặc định chỉ tự động gửi mail với điện thoại; lỗi tư thế giáo viên có thể bấm gửi thủ công).')
        )
      ));

      var liveLog = h('div', { class: 'col', style: { gap: '8px' } });
      function appendLogItem(info) {
        var card = h('div', { class: 'po-inc-card' + (info.isPhone ? ' is-phone' : '') },
          info.thumb ? h('div', { class: 'po-inc-thumb' }, h('img', { src: info.thumb, alt: info.studentName })) : null,
          h('div', { class: 'col', style: { gap: '4px', flex: 1, minWidth: 0 } },
            h('div', { class: 'row sp', style: { gap: '6px', flexWrap: 'wrap' } },
              h('span', { class: 'tag ' + (info.isPhone ? 'bad' : 'warn') }, info.isPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : 'Dấu hiệu tư thế'),
              h('span', { class: 'small muted' }, new Date().toLocaleTimeString('vi-VN'))
            ),
            h('b', null, info.studentName + ' — ' + info.label),
            h('div', { class: 'small muted' }, info.statusText || 'Đã ghi nhận trong phòng học'),
            !info.reported ? h('div', null,
              h('button', {
                type: 'button',
                class: 'btn sm pri',
                onclick: function (ev) {
                  App.btnBusy(ev.currentTarget, function () {
                    return reportViolation({
                      force: true,
                      schoolId: schoolSelect.value,
                      roomId: opts.roomId || '',
                      roomTitle: roomTitleIn.value.trim(),
                      studentUid: info.studentUid || '',
                      studentName: info.studentName,
                      reasons: info.reasons,
                      violationLabel: info.label,
                      imageDataUrl: info.thumb || ''
                    });
                  }).then(function (r) {
                    info.reported = true;
                    ev.currentTarget.disabled = true;
                    ev.currentTarget.textContent = r.emailSent ? 'Đã gửi Gmail Trường & GV' : 'Đã lưu biên bản';
                  });
                }
              }, App.icon('send'), 'Gửi báo cáo + ảnh bằng chứng về Trường & GV')
            ) : null
          )
        );
        liveLog.insertBefore(card, liveLog.firstChild);
      }

      // --- CHẾ ĐỘ A: Quét toàn bộ ô Camera học sinh trong Phòng học WebRTC (#/room/:id) ---
      var statusBoard = h('div', { class: 'po-cctv-grid' });
      var scanStatusTag = h('span', { class: 'tag' }, 'Chưa quét phòng');
      var toggleRoomScanBtn = h('button', { type: 'button', class: 'btn pri' }, App.icon('video'), 'Bật quét AI tất cả Camera trong phòng');

      function discoverRoomVideos() {
        var container = opts.videoRoot || document;
        var tiles = Array.prototype.slice.call(container.querySelectorAll('.sr-tile'));
        var out = [];
        tiles.forEach(function (tile, idx) {
          var vid = tile.querySelector('video');
          if (!vid || vid.readyState < 2 || !vid.videoWidth) return;
          var nameEl = tile.querySelector('.sr-tile-name, b, .nm');
          var studentName = (nameEl && nameEl.textContent.trim()) || ('Học sinh #' + (idx + 1));
          var uid = tile.getAttribute('data-uid') || ('seat_' + idx);
          out.push({ uid: uid, name: studentName, video: vid, tile: tile });
        });
        return out;
      }

      function runOneRoomTileTick() {
        if (!isScanningTiles || !root.isConnected) { stopAll(); return; }
        var feeds = discoverRoomVideos();
        if (!feeds.length) {
          scanStatusTag.className = 'tag warn';
          scanStatusTag.textContent = 'Đang chờ học sinh bật camera trong phòng (0 camera đang mở)';
          App.clear(statusBoard);
          return;
        }
        scanStatusTag.className = 'tag ok';
        scanStatusTag.textContent = 'Đang giám sát trực tiếp ' + feeds.length + ' camera học sinh';

        var target = feeds[tileIndex % feeds.length];
        tileIndex = (tileIndex + 1) % Math.max(1, feeds.length);
        if (!window.MTPose || !MTPose.scanVisualElement) return;

        MTPose.scanVisualElement(target.video, { maxPeople: 2, pose: true, phone: true }).then(function (res) {
          if (!isScanningTiles) return;
          if (!tileTrackers[target.uid]) {
            tileTrackers[target.uid] = MTPose.createTracker({ sustainMs: 1200, cooldownMs: 10000, phoneSustainMs: 0, phoneCooldownMs: 15000 });
          }
          var badgeId = 'po-seat-' + target.uid.replace(/[^a-zA-Z0-9_-]/g, '_');
          var seatCard = statusBoard.querySelector('#' + badgeId);
          if (!seatCard) {
            seatCard = h('div', { id: badgeId, class: 'po-seat-card' });
            statusBoard.appendChild(seatCard);
          }
          var isPhone = res.phones && res.phones.length > 0;
          var labelTxt = !res.reasons.length
            ? 'Bình thường'
            : res.reasons.map(function (r) { return REASON_LABELS[r] || r; }).join(' + ');
          seatCard.className = 'po-seat-card' + (isPhone ? ' is-phone' : (res.reasons.length ? ' is-warn' : ' is-ok'));
          App.clear(seatCard);
          seatCard.appendChild(h('div', { class: 'row sp', style: { gap: '6px' } },
            h('b', null, target.name),
            h('span', { class: 'tag ' + (isPhone ? 'bad' : (res.reasons.length ? 'warn' : 'ok')) }, labelTxt)
          ));
          seatCard.appendChild(h('div', { class: 'row sp', style: { marginTop: '6px', gap: '6px' } },
            h('span', { class: 'small muted' }, 'Người trong khung: ' + res.peopleCount),
            h('button', {
              type: 'button',
              class: 'btn sm',
              onclick: function (ev) {
                App.btnBusy(ev.currentTarget, function () {
                  return MTPose.captureEvidencePhoto(target.video, {
                    phones: res.phones,
                    reasonLabel: isPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : (res.reasons.length ? labelTxt : 'Ảnh kiểm tra phòng thi'),
                    studentName: target.name,
                    roomTitle: roomTitleIn.value.trim(),
                    schoolName: (getSelectedSchool(schoolSelect.value) || {}).name || ''
                  }).then(function (snap) {
                    return reportViolation({
                      force: true,
                      schoolId: schoolSelect.value,
                      roomId: opts.roomId || '',
                      roomTitle: roomTitleIn.value.trim(),
                      studentUid: target.uid,
                      studentName: target.name,
                      reasons: res.reasons.length ? res.reasons : ['kiểm tra thủ công'],
                      violationLabel: res.reasons.length ? labelTxt : 'Giáo viên chụp biên bản kiểm tra trực tiếp',
                      imageDataUrl: snap ? snap.dataUrl : '',
                      imageBlob: snap ? snap.blob : null
                    });
                  });
                });
              }
            }, App.icon('camera'), 'Chụp & Báo cáo')
          ));

          var triggered = tileTrackers[target.uid].push(res.reasons, Date.now());
          triggered.forEach(function (evObj) {
            var evPhone = evObj.reason === 'sử dụng điện thoại';
            var shouldAutoMail = (evPhone && autoReportChk.checked) || (!evPhone && autoPoseChk.checked);
            MTPose.captureEvidencePhoto(target.video, {
              phones: res.phones,
              reasonLabel: evPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : (REASON_LABELS[evObj.reason] || evObj.reason),
              studentName: target.name,
              roomTitle: roomTitleIn.value.trim(),
              schoolName: (getSelectedSchool(schoolSelect.value) || {}).name || ''
            }).then(function (snap) {
              if (shouldAutoMail) {
                reportViolation({
                  schoolId: schoolSelect.value,
                  roomId: opts.roomId || '',
                  roomTitle: roomTitleIn.value.trim(),
                  studentUid: target.uid,
                  studentName: target.name,
                  reasons: [evObj.reason],
                  violationLabel: REASON_LABELS[evObj.reason] || evObj.reason,
                  imageDataUrl: snap ? snap.dataUrl : '',
                  imageBlob: snap ? snap.blob : null
                }).then(function (repRes) {
                  appendLogItem({
                    isPhone: evPhone,
                    studentUid: target.uid,
                    studentName: target.name,
                    reasons: [evObj.reason],
                    label: REASON_LABELS[evObj.reason] || evObj.reason,
                    thumb: snap ? snap.dataUrl : '',
                    reported: true,
                    statusText: repRes && repRes.emailSent
                      ? ('Đã tự động gửi Gmail + ảnh bằng chứng tới: ' + (repRes.recipients || []).join(', '))
                      : 'Đã lưu biên bản tự động cho Nhà trường & Giáo viên'
                  });
                }).catch(function (err) {
                  appendLogItem({
                    isPhone: evPhone,
                    studentUid: target.uid,
                    studentName: target.name,
                    reasons: [evObj.reason],
                    label: REASON_LABELS[evObj.reason] || evObj.reason,
                    thumb: snap ? snap.dataUrl : '',
                    reported: false,
                    statusText: 'Chưa gửi được mail tự động: ' + err.message
                  });
                });
              } else {
                appendLogItem({
                  isPhone: evPhone,
                  studentUid: target.uid,
                  studentName: target.name,
                  reasons: [evObj.reason],
                  label: REASON_LABELS[evObj.reason] || evObj.reason,
                  thumb: snap ? snap.dataUrl : '',
                  reported: false,
                  statusText: 'Phát hiện trong phòng học — bấm nút dưới để gửi biên bản về Trường'
                });
              }
            });
          });
        }).catch(function () {});
      }

      toggleRoomScanBtn.addEventListener('click', function () {
        if (isScanningTiles) {
          isScanningTiles = false;
          if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
          toggleRoomScanBtn.className = 'btn pri';
          App.clear(toggleRoomScanBtn);
          toggleRoomScanBtn.appendChild(App.icon('video'));
          toggleRoomScanBtn.appendChild(document.createTextNode('Bật quét AI tất cả Camera trong phòng'));
          scanStatusTag.className = 'tag';
          scanStatusTag.textContent = 'Đã tạm dừng quét';
          return;
        }
        isScanningTiles = true;
        toggleRoomScanBtn.className = 'btn bad';
        App.clear(toggleRoomScanBtn);
        toggleRoomScanBtn.appendChild(App.icon('x'));
        toggleRoomScanBtn.appendChild(document.createTextNode('Dừng quét phòng học'));
        runOneRoomTileTick();
        scanTimer = setInterval(runOneRoomTileTick, 650);
      });

      var webrtcCard = h('div', { class: 'card col', style: { gap: '10px' } },
        h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
          h('b', null, opts.inStudyRoom ? '1. Quét trực tiếp tất cả Camera Học sinh trong phòng này' : '1. Giám sát Phòng học nhóm trực tuyến (WebRTC nhiều học sinh)'),
          scanStatusTag
        ),
        h('div', { class: 'small muted' },
          opts.inStudyRoom
            ? 'AI sẽ quét luân phiên từng ô camera học sinh đang mở trong phòng để phát hiện điện thoại và hành vi quay cóp.'
            : 'Mở một Phòng học nhóm để học sinh bật camera làm bài, hoặc bấm quét ngay nếu bạn đang giữ cuộc gọi phòng học.'),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          toggleRoomScanBtn,
          !opts.inStudyRoom ? h('a', { class: 'btn', href: '#/rooms' }, App.icon('video'), 'Mở danh sách Phòng học nhóm') : null
        ),
        statusBoard
      );
      body.appendChild(webrtcCard);

      // --- CHẾ ĐỘ B: Camera Giám sát Toàn lớp học (Góc rộng tối đa 8 học sinh) & Kiểm tra Ảnh bằng chứng ---
      if (!opts.compact) {
        var wideVideo = h('video', { class: 'cd-v', 'aria-label': 'Camera góc rộng giám sát phòng học' });
        wideVideo.muted = true;
        wideVideo.setAttribute('playsinline', '');
        var wideTag = h('span', { class: 'tag' }, 'Camera lớp đang tắt');
        var wideStart = h('button', { type: 'button', class: 'btn pri' }, App.icon('camera'), 'Bật Camera giám sát cả lớp (tối đa 8 HS)');
        var wideStop = h('button', { type: 'button', class: 'btn', disabled: true }, 'Tắt Camera lớp');
        var manualSnapBtn = h('button', { type: 'button', class: 'btn', disabled: true }, App.icon('send'), 'Chụp & Báo cáo ngay');
        var studentNameQuick = h('input', { type: 'text', placeholder: 'Tên học sinh / vị trí bàn (vd: Bàn 3 - Lê Minh)', style: { flex: '1 1 200px' } });

        wideStart.addEventListener('click', function () {
          if (!window.MTPose || !MTPose.supported()) {
            App.toast('Thiết bị/trình duyệt chưa cấp quyền camera (cần HTTPS hoặc localhost).', 'err');
            return;
          }
          wideStart.disabled = true;
          wideStop.disabled = false;
          manualSnapBtn.disabled = false;
          wideTag.className = 'tag warn';
          wideTag.textContent = 'Đang khởi động AI nhận diện điện thoại & tư thế lớp học…';
          roomCamMon = MTPose.createMonitor({
            facingMode: 'environment',
            maxPeople: 8,
            detectPhone: true,
            onStatus: function (st) {
              if (st === 'running') {
                wideTag.className = 'tag ok';
                wideTag.textContent = 'Đang giám sát trực tiếp phòng học';
              }
            },
            onFrame: function (reasons, people, extra) {
              var hasPh = extra && extra.phones && extra.phones.length > 0;
              if (hasPh) {
                wideTag.className = 'tag bad';
                wideTag.textContent = 'PHÁT HIỆN ĐIỆN THOẠI (' + extra.phones.length + ' thiết bị · ' + people + ' người)';
              } else if (!people) {
                wideTag.className = 'tag warn';
                wideTag.textContent = 'Đang quét khung hình (chưa thấy người)';
              } else if (!reasons.length) {
                wideTag.className = 'tag ok';
                wideTag.textContent = 'Phòng bình thường (' + people + ' học sinh trong khung)';
              } else {
                wideTag.className = 'tag warn';
                wideTag.textContent = reasons.map(function (r) { return REASON_LABELS[r] || r; }).join(' + ') + ' (' + people + ' HS)';
              }
            },
            onEvent: function (type, meta) {
              if (type === 'camera_stop') return;
              var isPh = type === 'pose_phone' || (meta && meta.reason === 'sử dụng điện thoại');
              var who = studentNameQuick.value.trim() || 'Học sinh trong lớp (' + (meta.people || 1) + ' người trong khung)';
              var lbl = REASON_LABELS[meta.reason] || meta.reason;
              MTPose.captureEvidencePhoto(wideVideo, {
                phones: meta.phones || [],
                reasonLabel: isPh ? 'PHÁT HIỆN ĐIỆN THOẠI' : lbl,
                studentName: who,
                roomTitle: roomTitleIn.value.trim(),
                schoolName: (getSelectedSchool(schoolSelect.value) || {}).name || ''
              }).then(function (snap) {
                var doAuto = (isPh && autoReportChk.checked) || (!isPh && autoPoseChk.checked);
                if (doAuto) {
                  reportViolation({
                    schoolId: schoolSelect.value,
                    roomTitle: roomTitleIn.value.trim(),
                    studentName: who,
                    reasons: [meta.reason],
                    violationLabel: lbl,
                    imageDataUrl: snap ? snap.dataUrl : '',
                    imageBlob: snap ? snap.blob : null
                  }).then(function (r) {
                    appendLogItem({
                      isPhone: isPh,
                      studentName: who,
                      reasons: [meta.reason],
                      label: lbl,
                      thumb: snap ? snap.dataUrl : '',
                      reported: true,
                      statusText: r && r.emailSent ? ('Đã gửi Gmail tới: ' + (r.recipients || []).join(', ')) : 'Đã lưu biên bản cho Trường & GV'
                    });
                  });
                } else {
                  appendLogItem({
                    isPhone: isPh,
                    studentName: who,
                    reasons: [meta.reason],
                    label: lbl,
                    thumb: snap ? snap.dataUrl : '',
                    reported: false
                  });
                }
              });
            }
          });
          roomCamMon.start(wideVideo).then(function (res) {
            if (!res.ok) {
              roomCamMon = null;
              wideStart.disabled = false;
              wideStop.disabled = true;
              manualSnapBtn.disabled = true;
              wideTag.className = 'tag bad';
              wideTag.textContent = 'Không mở được camera';
            }
          });
        });

        wideStop.addEventListener('click', function () {
          if (roomCamMon) { roomCamMon.stop('user'); roomCamMon = null; }
          wideStart.disabled = false;
          wideStop.disabled = true;
          manualSnapBtn.disabled = true;
          wideTag.className = 'tag';
          wideTag.textContent = 'Đã tắt camera lớp';
        });

        manualSnapBtn.addEventListener('click', function () {
          var who = studentNameQuick.value.trim() || 'Học sinh trong phòng thi';
          App.btnBusy(manualSnapBtn, function () {
            return MTPose.captureEvidencePhoto(wideVideo, {
              reasonLabel: 'BIÊN BẢN GIÁO VIÊN GHI NHẬN TRỰC TIẾP',
              studentName: who,
              roomTitle: roomTitleIn.value.trim(),
              schoolName: (getSelectedSchool(schoolSelect.value) || {}).name || ''
            }).then(function (snap) {
              return reportViolation({
                force: true,
                schoolId: schoolSelect.value,
                roomTitle: roomTitleIn.value.trim(),
                studentName: who,
                reasons: ['sử dụng điện thoại'],
                violationLabel: 'Giáo viên ghi nhận vi phạm & gửi ảnh bằng chứng trực tiếp',
                imageDataUrl: snap ? snap.dataUrl : '',
                imageBlob: snap ? snap.blob : null
              }).then(function (r) {
                appendLogItem({
                  isPhone: true,
                  studentName: who,
                  reasons: ['sử dụng điện thoại'],
                  label: 'Biên bản trực tiếp từ Giáo viên',
                  thumb: snap ? snap.dataUrl : '',
                  reported: true,
                  statusText: r && r.emailSent ? ('Đã gửi Gmail tới: ' + (r.recipients || []).join(', ')) : 'Đã lưu biên bản cho Trường & GV'
                });
              });
            });
          });
        });

        // Cho phép Giáo viên tải ảnh chụp bằng chứng từ điện thoại lên để AI quét điện thoại & gửi báo cáo ngay
        var photoInput = h('input', { type: 'file', accept: 'image/*', hidden: true });
        var uploadEvidenceBtn = h('button', {
          type: 'button',
          class: 'btn',
          onclick: function () { photoInput.click(); }
        }, App.icon('upload'), 'Tải / Chụp ảnh bằng chứng gửi về Trường');

        photoInput.addEventListener('change', function () {
          var f = photoInput.files && photoInput.files[0];
          if (!f) return;
          var img = new Image();
          var objUrl = URL.createObjectURL(f);
          img.onload = function () {
            var scanP = (window.MTPose && MTPose.scanVisualElement)
              ? MTPose.scanVisualElement(img, { maxPeople: 6, pose: true, phone: true })
              : Promise.resolve({ reasons: [], phones: [], peopleCount: 0 });
            scanP.then(function (scanRes) {
              var hasPhone = scanRes.phones && scanRes.phones.length > 0;
              var who = studentNameQuick.value.trim() || 'Học sinh bị lập biên bản';
              var lbl = hasPhone
                ? 'Phát hiện điện thoại trong ảnh bằng chứng (' + scanRes.phones.length + ' thiết bị)'
                : (scanRes.reasons.length ? scanRes.reasons.map(function (r) { return REASON_LABELS[r] || r; }).join(' + ') : 'Ảnh bằng chứng gian lận do Giáo viên gửi');
              return MTPose.captureEvidencePhoto(img, {
                phones: scanRes.phones || [],
                reasonLabel: hasPhone ? 'PHÁT HIỆN ĐIỆN THOẠI' : lbl,
                studentName: who,
                roomTitle: roomTitleIn.value.trim(),
                schoolName: (getSelectedSchool(schoolSelect.value) || {}).name || ''
              }).then(function (snap) {
                URL.revokeObjectURL(objUrl);
                return reportViolation({
                  force: true,
                  schoolId: schoolSelect.value,
                  roomTitle: roomTitleIn.value.trim(),
                  studentName: who,
                  reasons: hasPhone ? ['sử dụng điện thoại'] : (scanRes.reasons.length ? scanRes.reasons : ['bằng chứng ảnh']),
                  violationLabel: lbl,
                  imageDataUrl: snap ? snap.dataUrl : '',
                  imageBlob: snap ? snap.blob : null
                }).then(function (r) {
                  appendLogItem({
                    isPhone: hasPhone || true,
                    studentName: who,
                    reasons: ['sử dụng điện thoại'],
                    label: lbl,
                    thumb: snap ? snap.dataUrl : '',
                    reported: true,
                    statusText: r && r.emailSent ? ('Đã gửi Gmail kèm ảnh tới: ' + (r.recipients || []).join(', ')) : 'Đã lưu biên bản kèm ảnh cho Trường & GV'
                  });
                });
              });
            }).catch(function (e) {
              URL.revokeObjectURL(objUrl);
              App.toast(e.message, 'err');
            });
          };
          img.src = objUrl;
          photoInput.value = '';
        });

        body.appendChild(h('div', { class: 'card col', style: { gap: '10px' } },
          h('div', { class: 'row sp', style: { gap: '8px', flexWrap: 'wrap' } },
            h('b', null, '2. Camera Giám sát Toàn lớp học & Gửi Ảnh Bằng chứng Tức thì'),
            wideTag
          ),
          h('div', { class: 'small muted' }, 'Đặt điện thoại/máy tính của giáo viên hướng về lớp học hoặc bàn thi, hoặc chọn/chụp trực tiếp 1 bức ảnh bằng chứng để AI đóng khung điện thoại và gửi về Gmail Nhà trường + Giáo viên.'),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, studentNameQuick, uploadEvidenceBtn, photoInput),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, wideStart, wideStop, manualSnapBtn),
          h('div', { class: 'cd-vw' }, wideVideo)
        ));
      }

      body.appendChild(h('div', { class: 'col', style: { gap: '8px' } },
        h('h3', { style: { margin: '4px 0 0' } }, 'Nhật ký Phát hiện & Gửi Bằng chứng trong Phiên này'),
        liveLog
      ));
    }

    refresh(false).then(draw);
    return root;
  }

  // Tự động nạp ngữ cảnh trường/giáo viên khi người dùng đăng nhập
  if (window.MTCloud && typeof MTCloud.onAuth === 'function') {
    MTCloud.onAuth(function () {
      setTimeout(function () { refresh(true); }, 350);
    });
  } else {
    setTimeout(function () { refresh(false); }, 600);
  }

  window.MTProctorOrg = {
    REASON_LABELS: REASON_LABELS,
    state: state,
    onChange: onChange,
    refresh: refresh,
    canInspectClassroom: canInspectClassroom,
    getSelectedSchoolId: getSelectedSchoolId,
    setSelectedSchoolId: setSelectedSchoolId,
    getSelectedSchool: getSelectedSchool,
    roleBadgeLabel: roleBadgeLabel,
    rolePillLabel: rolePillLabel,
    reportViolation: reportViolation,
    renderOrgPanel: renderOrgPanel,
    renderClassroomProctorPanel: renderClassroomProctorPanel
  };
})();
