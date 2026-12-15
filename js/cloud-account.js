/**
 * MTCloud — tài khoản Firebase (Auth) + lưu theo tài khoản: báo cáo JSON ở Firebase Storage, ảnh minh chứng ở Cloudinary.
 * Cấu hình ở cloud-config.js (window.MT_CLOUD). Chưa cấu hình → mọi hàm "lưu" từ chối nhẹ nhàng, giao diện báo "chưa cấu hình".
 *
 * Bố cục dữ liệu:
 *   Firebase Storage : (chỉ báo cáo JSON) users/<uid>/cheat-reports/<thời-gian>-<camera|video>-<mã>.json   (chỉ chủ tài khoản đọc/ghi: storage.rules)
 *   Cloudinary       : <folder>/<uid>/cheat/<mã-ngẫu-nhiên>    (tag: mathtutor, uid_<uid>)
 * Phần thuần logic (không DOM/Firebase) kiểm thử bằng Node: tests/cloud-core.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.MTCloud = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  function cfg() { return (root && root.MT_CLOUD) || {}; }
  function isPlaceholder(v) { return !v || /^YOUR_/i.test(String(v)) || /YOUR_/.test(String(v)); }
  function firebaseReady() { var f = cfg().firebase || {}; return !isPlaceholder(f.apiKey) && !isPlaceholder(f.projectId) && !isPlaceholder(f.appId) && !isPlaceholder(f.storageBucket); }
  function cloudinaryReady() { var c = cfg().cloudinary || {}; return !isPlaceholder(c.cloudName) && !isPlaceholder(c.uploadPreset); }
  function folderRoot() { var f = String((cfg().cloudinary || {}).folder || 'mathtutor').replace(/[^A-Za-z0-9_\-\/]/g, '').replace(/^\/+|\/+$/g, ''); return f || 'mathtutor'; }

  // ------------------------------------------------------------------ hàm thuần
  var REASONS = ['quay ra sau', 'liếc sang nhìn bài', 'cúi xuống', 'sử dụng điện thoại'];
  function safeUid(uid) { return /^[A-Za-z0-9_\-]{6,128}$/.test(String(uid || '')) ? String(uid) : null; }
  function validImageUrl(u) { return typeof u === 'string' && u.length < 600 && /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_\-]+\/image\/upload\/[^\s"'<>\\]+$/.test(u); }
  function thumbUrl(u, w) { return validImageUrl(u) ? u.replace('/image/upload/', '/image/upload/w_' + (w || 240) + ',c_limit,q_auto,f_auto/') : ''; }
  function publicIdOk(id, uid) { var f = folderRoot(), u = safeUid(uid); if (!u || typeof id !== 'string') return false; var pre = f + '/' + u + '/cheat/'; return id.indexOf(pre) === 0 && /^[A-Za-z0-9_\-]{4,100}$/.test(id.slice(pre.length)); }
  function rnd(n) { var s = '', a = 'abcdefghijklmnopqrstuvwxyz0123456789'; try { var b = new Uint8Array(n); (root.crypto || {}).getRandomValues(b); for (var i = 0; i < n; i++) s += a[b[i] % 36]; } catch (_) { for (var j = 0; j < n; j++) s += a[Math.floor(Math.random() * 36)]; } return s; }

  /** Dựng báo cáo để lưu (chỉ dữ liệu cần thiết; KHÔNG chứa ảnh gốc/dataURL). */
  function buildReport(kind, source, rep) {
    var ev = (rep.events || []).map(function (e) {
      var o = { timecode: String(e.timecode || ''), time_sec: Number(e.time_sec) || 0, person_index: Number(e.person_index) || 0, reasons: (e.reasons || []).map(String) };
      if (e.img && e.img.url && e.img.public_id) o.img = { url: e.img.url, public_id: e.img.public_id };
      return o;
    });
    return { v: 1, kind: kind === 'video' ? 'video' : 'camera', source: String(source || '').slice(0, 200), createdAt: new Date().toISOString(), duration_sec: Number(rep.duration_sec) || 0,
      total_alerts: ev.length, reason_counts: rep.reason_counts || ev.reduce(function (m, e) { e.reasons.forEach(function (r) { m[r] = (m[r] || 0) + 1; }); return m; }, {}),
      events: ev, note: 'Chỉ là dấu hiệu nghi vấn từ nhận diện tư thế, không phải kết luận gian lận.' };
  }
  /** Làm sạch báo cáo đọc từ Storage trước khi hiển thị (không tin dữ liệu: ép kiểu, giới hạn, lọc URL ảnh). */
  function sanitizeReport(o) {
    if (!o || typeof o !== 'object' || o.v !== 1) return null;
    var ev = (Array.isArray(o.events) ? o.events : []).slice(0, 500).map(function (e) {
      e = e || {}; var r = { timecode: String(e.timecode || '').slice(0, 12), time_sec: Number(e.time_sec) || 0, person_index: Math.max(0, Number(e.person_index) | 0), reasons: (Array.isArray(e.reasons) ? e.reasons : []).map(String).filter(function (x) { return REASONS.indexOf(x) >= 0; }) };
      if (e.img && validImageUrl(e.img.url) && typeof e.img.public_id === 'string') r.img = { url: e.img.url, public_id: String(e.img.public_id).slice(0, 200) };
      return r;
    });
    return { v: 1, kind: o.kind === 'video' ? 'video' : 'camera', source: String(o.source || '').slice(0, 200), createdAt: String(o.createdAt || '').slice(0, 40), duration_sec: Number(o.duration_sec) || 0, total_alerts: ev.length, events: ev };
  }
  function reportName(kind) { return Date.now() + '-' + (kind === 'video' ? 'video' : 'camera') + '-' + rnd(6) + '.json'; }
  function parseReportName(n) { var m = /^(\d{10,14})-(camera|video)-([a-z0-9]{6})\.json$/.exec(String(n)); return m ? { at: Number(m[1]), kind: m[2] } : null; }
  function makeQueue(limit) {
    var run = 0, q = [];
    function pump() { while (run < limit && q.length) { (function (t) { run++; Promise.resolve().then(t.fn).then(t.res, t.rej).then(function () { run--; pump(); }); })(q.shift()); } }
    return { add: function (fn) { return new Promise(function (res, rej) { q.push({ fn: fn, res: res, rej: rej }); pump(); }); } };
  }
  var AUTH_MSG = { 'auth/invalid-credential': 'Email hoặc mật khẩu không đúng.', 'auth/wrong-password': 'Email hoặc mật khẩu không đúng.', 'auth/user-not-found': 'Email hoặc mật khẩu không đúng.', 'auth/invalid-email': 'Email không hợp lệ.',
    'auth/email-already-in-use': 'Email này đã có tài khoản. Hãy đăng nhập.', 'auth/weak-password': 'Mật khẩu quá yếu (cần ít nhất 6 ký tự).', 'auth/too-many-requests': 'Thử quá nhiều lần. Hãy đợi một lúc rồi thử lại.',
    'auth/admin-restricted-operation': 'Đăng nhập Khách (Anonymous) chưa bật trong Firebase Console → Authentication → Sign-in method.',
    'auth/credential-already-in-use': 'Thông tin đăng nhập này đã gắn với một tài khoản khác. Hãy đăng nhập trực tiếp bằng tài khoản đó.',
    'auth/provider-already-linked': 'Tài khoản này đã được liên kết với phương thức đăng nhập trên.',
    'auth/requires-recent-login': 'Phiên đăng nhập đã cũ. Hãy đăng xuất và đăng nhập lại để thực hiện thao tác này.',
    'auth/missing-password': 'Vui lòng nhập mật khẩu.',
    'auth/popup-closed-by-user': 'Bạn đã đóng cửa sổ đăng nhập.', 'auth/popup-blocked': 'Trình duyệt chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên.', 'auth/network-request-failed': 'Lỗi mạng. Hãy kiểm tra kết nối.',
    'auth/unauthorized-domain': 'Tên miền này chưa được thêm vào "Authorized domains" trong Firebase Console.', 'auth/operation-not-allowed': 'Cách đăng nhập này chưa được bật trong Firebase Console.', 'auth/user-disabled': 'Tài khoản này đã bị vô hiệu hóa.',
    'storage/unauthorized': 'Không có quyền truy cập Firebase Storage (kiểm tra storage.rules và đã đăng nhập).', 'storage/object-not-found': 'Không tìm thấy dữ liệu.', 'storage/retry-limit-exceeded': 'Mạng chậm, hết thời gian chờ.', 'storage/quota-exceeded': 'Đã hết dung lượng Firebase Storage.' };
  function errMsg(e) { var c = e && e.code; if (c && AUTH_MSG[c]) return AUTH_MSG[c]; return String(e && e.message || e || 'Lỗi không xác định').slice(0, 160); }

  // ------------------------------------------------------------------ Firebase (nạp lười từ gstatic)
  var S = null, fbP = null, authReadyP = null, authReadyResolve = null, state = { ready: false, user: null }, listeners = [];
  function emit() { listeners.slice().forEach(function (f) { try { f(state.user, state.ready); } catch (_) {} }); }
  function setUser(u) {
    state.user = u ? { uid: u.uid, email: u.email || '', displayName: u.displayName || '', emailVerified: !!u.emailVerified, isAnonymous: !!u.isAnonymous } : null;
    state.ready = true;
    if (authReadyResolve) { var r = authReadyResolve; authReadyResolve = null; r(state.user); }
    emit();
  }
  function init() {
    if (!firebaseReady()) return Promise.reject(new Error('NOT_CONFIGURED'));
    if (fbP) return fbP;
    authReadyP = new Promise(function (res) { authReadyResolve = res; });
    var c = cfg(), base = 'https://www.gstatic.com/firebasejs/' + (c.firebaseVersion || '10.14.1') + '/';
    fbP = Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-storage.js'), import(base + 'firebase-firestore.js').catch(function () { return null; })]).then(function (m) {
      var app = m[0].initializeApp(c.firebase), auth = m[1].getAuth(app); try { auth.languageCode = 'vi'; } catch (_) {}
      var db = null;
      if (m[3]) {
        if (m[3].setLogLevel) { try { m[3].setLogLevel('silent'); } catch (_) {} }
        try {
          if (m[3].initializeFirestore && m[3].persistentLocalCache) {
            var cacheCfg = m[3].persistentMultipleTabManager ? { tabManager: m[3].persistentMultipleTabManager() } : undefined;
            db = m[3].initializeFirestore(app, { localCache: m[3].persistentLocalCache(cacheCfg) });
          } else {
            db = m[3].getFirestore(app);
            if (m[3].enableIndexedDbPersistence) m[3].enableIndexedDbPersistence(db).catch(function () {});
          }
        } catch (_) {
          db = m[3].getFirestore(app);
        }
      }
      S = { app: app, auth: auth, storage: m[2].getStorage(app), A: m[1], St: m[2], FS: m[3] || null, db: db };
      m[1].onAuthStateChanged(auth, setUser, function () { setUser(null); });
      return S;
    }).catch(function (e) { fbP = null; state.ready = true; if (authReadyResolve) { authReadyResolve(null); authReadyResolve = null; } emit(); throw e; });
    return fbP;
  }
  function onAuth(cb) { listeners.push(cb); if (state.ready) { try { cb(state.user, true); } catch (_) {} } return function () { listeners = listeners.filter(function (f) { return f !== cb; }); }; }
  function needUser() { if (!S || !state.user) return Promise.reject(new Error('Bạn cần đăng nhập.')); return Promise.resolve(state.user); }
  function wrapAuth(fn) { return init().then(function () { return fn(S.A, S.auth); }).catch(function (e) { throw Object.assign(new Error(errMsg(e)), { code: e && e.code }); }); }

  function signIn(email, pw) { return wrapAuth(function (A, a) { return A.signInWithEmailAndPassword(a, email, pw); }); }
  function signUp(email, pw, name) { return wrapAuth(function (A, a) { return A.createUserWithEmailAndPassword(a, email, pw).then(function (cr) { return name ? A.updateProfile(cr.user, { displayName: String(name).slice(0, 60) }).then(function () { setUser(a.currentUser); }) : null; }); }); }
  function signInGoogle() { return wrapAuth(function (A, a) { return A.signInWithPopup(a, new A.GoogleAuthProvider()); }); }
  function signInAnonymous() { return wrapAuth(function (A, a) { if (!A.signInAnonymously) throw new Error('Anonymous Auth chưa bật.'); return A.signInAnonymously(a); }); }
  function whenAuthReady() { return init().then(function () { return authReadyP; }).then(function () { return state.user; }); }
  function ensureAnonymousOrCurrentUser() {
    return init().then(function () { return authReadyP; }).then(function () {
      if (state.user) return state.user;
      if (S && S.A && S.A.signInAnonymously) {
        return S.A.signInAnonymously(S.auth).then(function (cr) { setUser(cr.user); return state.user; }).catch(function () { return null; });
      }
      return null;
    });
  }
  function linkWithEmail(email, pw, name) {
    return wrapAuth(function (A, a) {
      if (!a.currentUser || !A.EmailAuthProvider || !A.linkWithCredential) throw new Error('Không thể liên kết tài khoản lúc này.');
      var cred = A.EmailAuthProvider.credential(email, pw);
      return A.linkWithCredential(a.currentUser, cred).then(function (cr) {
        if (name && A.updateProfile) {
          return A.updateProfile(cr.user, { displayName: String(name).slice(0, 60) }).then(function () { setUser(a.currentUser); return state.user; });
        }
        setUser(a.currentUser);
        return state.user;
      });
    });
  }
  function linkWithGoogle() {
    return wrapAuth(function (A, a) {
      if (!a.currentUser || !A.linkWithPopup) throw new Error('Không thể liên kết Google lúc này.');
      return A.linkWithPopup(a.currentUser, new A.GoogleAuthProvider()).then(function () {
        setUser(a.currentUser);
        return state.user;
      });
    });
  }
  function resetPassword(email) { return wrapAuth(function (A, a) { return A.sendPasswordResetEmail(a, email); }); }
  function signOut() { return wrapAuth(function (A, a) { return A.signOut(a); }); }

  // ------------------------------------------------------------------ Cloudinary (tải ảnh lên, có hàng đợi để không làm giật khi đang nhận diện)
  var upQ = makeQueue(2);
  /** Tải một Blob ảnh lên Cloudinary (unsigned preset), có hàng đợi + thử lại 1 lần. Trả {url, public_id}. */
  function cdUpload(blob, pid, tags) {
    if (!cloudinaryReady()) return Promise.reject(new Error('Chưa cấu hình Cloudinary (xem README-CLOUD.md).'));
    var c = cfg().cloudinary;
    function once() {
      var extName = (blob && blob.type === 'image/gif') ? 'image.gif' : 'image.jpg';
      var fd = new FormData(); fd.append('file', blob, extName); fd.append('upload_preset', c.uploadPreset); fd.append('public_id', pid); fd.append('tags', tags);
      return fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(c.cloudName) + '/image/upload', { method: 'POST', body: fd }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.secure_url) throw new Error('Cloudinary: ' + (j.error && j.error.message || r.status)); return { url: j.secure_url, public_id: j.public_id || pid }; });
      });
    }
    return upQ.add(function () { return once().catch(function () { return once(); }); });
  }
  function cleanSeg(x) { return String(x || '').replace(/\.[A-Za-z0-9]+$/, '').replace(/[^A-Za-z0-9_\-]/g, '-').slice(0, 60) || 'img'; }
  /**
   * Tải ảnh lên Cloudinary.
   *  - uploadImage(blob)        : ảnh minh chứng của công cụ "Phát hiện gian lận" → {url, public_id}   (<folder>/<uid>/cheat/…)
   *  - uploadImage(path, blob)  : ảnh diễn đàn / chat / trang cá nhân (path dạng "social/<uid>/p-123.jpg" hoặc "chat/<uid>/…") → trả về URL (chuỗi)  (<folder>/<uid>/social|chat/…)
   */
  function uploadImage(a, b) {
    if (typeof a === 'string') {
      var parts = a.split('/').filter(Boolean), kind = parts[0] === 'chat' ? 'chat' : 'social';
      return needUser().then(function (u) {
        var pid = folderRoot() + '/' + u.uid + '/' + kind + '/' + cleanSeg(parts[parts.length - 1]) + '-' + rnd(5);
        return cdUpload(b, pid, 'mathtutor,uid_' + u.uid + ',' + kind).then(function (r) { return r.url; });
      });
    }
    return needUser().then(function (u) { return cdUpload(a, folderRoot() + '/' + u.uid + '/cheat/' + Date.now().toString(36) + rnd(8), 'mathtutor,uid_' + u.uid); });
  }
  function deleteImages(ids) {
    var ep = cfg().deleteEndpoint; if (!ids.length) return Promise.resolve({ deleted: [] });
    if (!ep) return Promise.reject(Object.assign(new Error('Chưa bật hàm xóa ảnh Cloudinary (deleteEndpoint).'), { code: 'NO_ENDPOINT' }));
    return needUser().then(function () { return S.auth.currentUser.getIdToken(); }).then(function (tok) {
      return fetch(ep, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: tok, publicIds: ids }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw Object.assign(new Error(j.error || ('Lỗi ' + r.status)), { code: j.code || 'DELETE_FAILED' }); return j; }); });
  }

  // ------------------------------------------------------------------ Firebase Storage (báo cáo JSON theo tài khoản)
  function dir(uid) { return 'users/' + uid + '/cheat-reports'; }
  function saveReport(rep) {
    return needUser().then(function (u) {
      var name = reportName(rep.kind), json = JSON.stringify(rep);
      if (json.length > 900000) throw new Error('Báo cáo quá lớn để lưu.');
      return S.St.uploadString(S.St.ref(S.storage, dir(u.uid) + '/' + name), json, 'raw', { contentType: 'application/json' }).then(function () { return { name: name }; });
    }).catch(function (e) { throw Object.assign(new Error(errMsg(e)), { code: e && e.code }); });
  }
  function listReports() {
    return needUser().then(function (u) { return S.St.listAll(S.St.ref(S.storage, dir(u.uid))); }).then(function (r) {
      return r.items.map(function (i) { var p = parseReportName(i.name); return p ? { name: i.name, at: p.at, kind: p.kind } : null; }).filter(Boolean).sort(function (a, b) { return b.at - a.at; });
    }).catch(function (e) { throw Object.assign(new Error(errMsg(e)), { code: e && e.code }); });
  }
  function getReport(name) {
    if (!parseReportName(name)) return Promise.reject(new Error('Tên báo cáo không hợp lệ.'));
    return needUser().then(function (u) { return S.St.getBytes(S.St.ref(S.storage, dir(u.uid) + '/' + name), 2 * 1024 * 1024); }).then(function (buf) {
      var rep = sanitizeReport(JSON.parse(new TextDecoder().decode(buf))); if (!rep) throw new Error('Báo cáo không đúng định dạng.'); return rep;
    }).catch(function (e) { throw Object.assign(new Error(errMsg(e)), { code: e && e.code }); });
  }
  /** Xóa báo cáo. Ảnh Cloudinary xóa qua hàm máy chủ; nếu không xóa được ảnh thì KHÔNG xóa báo cáo (trừ khi opts.keepImages = true). */
  function deleteReport(name, opts) {
    opts = opts || {};
    return getReport(name).then(function (rep) {
      var ids = rep.events.filter(function (e) { return e.img; }).map(function (e) { return e.img.public_id; });
      return (opts.keepImages ? Promise.resolve() : deleteImages(ids)).then(function () { return needUser(); }).then(function (u) { return S.St.deleteObject(S.St.ref(S.storage, dir(u.uid) + '/' + name)); });
    }).then(function () { return true; });
  }


  // ------------------------------------------------------------------ Xác minh email + ảnh đại diện
  function sendVerification() { return needUser().then(function () { return S.A.sendEmailVerification(S.auth.currentUser); }).catch(function (e) { throw Object.assign(new Error(errMsg(e)), { code: e && e.code }); }); }
  function reloadUser() { return needUser().then(function () { return S.auth.currentUser.reload(); }).then(function () { return S.auth.currentUser.getIdToken(true).catch(function () {}); }).then(function () { var u = S.auth.currentUser; setUser(u); return state.user; }); }
  function setDisplayName(name) { return needUser().then(function () { return S.A.updateProfile(S.auth.currentUser, { displayName: String(name || '').slice(0, 60) }); }).then(function () { setUser(S.auth.currentUser); }); }
  function dataUrlToBlob(d) {
    var m = /^data:([^;,]+)(;base64)?,(.*)$/.exec(String(d || '')); if (!m) throw new Error('Ảnh không hợp lệ.');
    var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), n = bin.length, u8 = new Uint8Array(n); for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: m[1] });
  }
  /** Ghi avatarUrl vào hồ sơ công khai (publicUsers/<uid>) — cùng chỗ trang cá nhân/diễn đàn đọc. `extra` = {name, className, school} để tạo hồ sơ nếu chưa có. */
  function setPublicAvatar(uid, url, extra) {
    return needFs().then(function () {
      var F = S.FS, d = { uid: uid, avatarUrl: url, updatedAt: Date.now() }; extra = extra || {};
      if (extra.name) d.name = String(extra.name).slice(0, 80); if (extra.className) d.className = String(extra.className).slice(0, 40); if (extra.school) d.school = String(extra.school).slice(0, 100);
      return F.setDoc(F.doc(S.db, 'publicUsers', uid), d, { merge: true });
    });
  }
  /** Tải ảnh đại diện (data URL JPEG) lên Cloudinary rồi lưu URL vào publicUsers. Trả về URL ảnh. */
  function saveAvatar(dataUrl, extra) {
    return needUser().then(function (u) {
      if (String(dataUrl).length > 180000) throw new Error('Ảnh quá lớn.');
      return cdUpload(dataUrlToBlob(dataUrl), folderRoot() + '/' + u.uid + '/avatar/' + Date.now().toString(36) + rnd(5), 'mathtutor,uid_' + u.uid + ',avatar')
        .then(function (r) { return setPublicAvatar(u.uid, r.url, extra).then(function () { return r.url; }); });
    });
  }
  /** Đọc URL ảnh đại diện đã lưu (null nếu chưa có). */
  function loadAvatar() {
    return needFs().then(function () { return S.FS.getDoc(S.FS.doc(S.db, 'publicUsers', state.user.uid)); }).then(function (d) {
      var u = d.exists() ? d.data().avatarUrl : ''; return validImageUrl(u) ? u : null;
    });
  }
  /** Xóa liên kết ảnh đại diện (ảnh trên Cloudinary không bị xóa vì preset không ký). */
  function deleteAvatar() { return needUser().then(function (u) { return setPublicAvatar(u.uid, '', null); }); }

  function sanitizeProfileBg(cfg) {
    if (!cfg || typeof cfg !== 'object') return null;
    var mode = cfg.mode === 'image' ? 'image' : (cfg.mode === 'color' ? 'color' : '');
    if (!mode) return null;
    var motions = ['none', 'kenburns', 'drift', 'breathe', 'wave', 'aurora'];
    var motion = motions.indexOf(cfg.motion) >= 0 ? cfg.motion : 'none';
    var num = function (v, lo, hi, fb) { var n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb; };
    var op = Math.round(num(cfg.opacity, 0.2, 1, 0.9) * 100) / 100;
    var bl = Math.round(num(cfg.blur, 0, 20, mode === 'image' ? 1 : 0));
    var sc = Math.round(num(cfg.scrim, 0, 0.75, mode === 'image' ? 0.18 : 0) * 100) / 100;
    if (mode === 'color') {
      var clr = /^#[0-9a-f]{6}$/i.test(String(cfg.color || '').trim()) ? String(cfg.color).trim().toUpperCase() : '#DC2626';
      return { mode: 'color', color: clr, opacity: op, blur: 0, scrim: 0, motion: motion };
    }
    var u = String(cfg.imageUrl || '').trim();
    if (!validImageUrl(u) || u.length > 900) return null;
    return { mode: 'image', imageUrl: u, opacity: op, blur: bl, scrim: sc, motion: motion };
  }

  /** Lưu nền trang cá nhân công khai (Màu / Ảnh tĩnh / GIF + chuyển động) lên publicUsers/<uid>.profileBg. */
  function saveProfileBg(cfg, extra) {
    return needUser().then(function (u) {
      var upPromise = Promise.resolve(cfg);
      if (cfg && cfg.mode === 'image' && /^data:image\//i.test(String(cfg.imageUrl || ''))) {
        if (String(cfg.imageUrl).length > 5000000) throw new Error('Ảnh nền quá lớn (tối đa ~3.5 MB).');
        upPromise = cdUpload(
          dataUrlToBlob(cfg.imageUrl),
          folderRoot() + '/' + u.uid + '/profile-bg/' + Date.now().toString(36) + rnd(5),
          'mathtutor,uid_' + u.uid + ',profilebg'
        ).then(function (r) {
          return Object.assign({}, cfg, { imageUrl: r.url });
        });
      }
      return upPromise.then(function (resolvedCfg) {
        var clean = sanitizeProfileBg(resolvedCfg);
        if (resolvedCfg && !clean) throw new Error('Cấu hình nền trang cá nhân không hợp lệ.');
        return needFs().then(function () {
          var F = S.FS, d = { uid: u.uid, profileBg: clean, updatedAt: Date.now() }; extra = extra || {};
          if (extra.name) d.name = String(extra.name).slice(0, 80);
          if (extra.className) d.className = String(extra.className).slice(0, 40);
          if (extra.school) d.school = String(extra.school).slice(0, 100);
          return F.setDoc(F.doc(S.db, 'publicUsers', u.uid), d, { merge: true }).then(function () { return clean; });
        });
      });
    });
  }

  /** Đọc cấu hình nền trang cá nhân công khai từ publicUsers/<uid>. */
  function loadProfileBg(uid) {
    return needFs().then(function () {
      var targetUid = uid || (state.user && state.user.uid);
      if (!targetUid) return null;
      return S.FS.getDoc(S.FS.doc(S.db, 'publicUsers', targetUid));
    }).then(function (d) {
      return (d && d.exists && d.exists()) ? sanitizeProfileBg(d.data().profileBg) : null;
    });
  }


  // ------------------------------------------------------------------ Điểm thi lên Firestore (bộ sưu tập examScores)
  function fsErr(e) {
    var c = e && e.code || '';
    if (c === 'permission-denied') return new Error('Firestore từ chối (permission-denied). Hãy dán firestore.rules vào Firebase Console → Firestore → Rules và bấm Publish.');
    if (c === 'unavailable' || c === 'failed-precondition') return new Error('Chưa dùng được Firestore. Hãy tạo cơ sở dữ liệu Firestore trong Firebase Console (Build → Firestore Database → Create database).');
    return new Error((e && e.message) || 'Lỗi Firestore.');
  }
  function needFs() { return needUser().then(function () { if (!S.FS || !S.db) throw new Error('Không nạp được Firestore (kiểm tra mạng hoặc bật Firestore trong Firebase Console).'); return S; }); }
  function saveScore(id, data) { return needFs().then(function () { var F = S.FS; return F.setDoc(F.doc(S.db, 'examScores', id), Object.assign({}, data, { updatedAt: F.serverTimestamp() }), { merge: true }); }).catch(function (e) { throw fsErr(e); }); }
  function listScores(max) {
    return needFs().then(function () { var F = S.FS; return F.getDocs(F.query(F.collection(S.db, 'examScores'), F.orderBy('submittedAt', 'desc'), F.limit(max || 1000))); })
      .then(function (snap) { return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }).catch(function (e) { throw fsErr(e); });
  }
  function deleteScore(id) { return needFs().then(function () { return S.FS.deleteDoc(S.FS.doc(S.db, 'examScores', id)); }).catch(function (e) { throw fsErr(e); }); }


  // ------------------------------------------------------------------ Hồ sơ học sinh (userProfiles/{uid}): lớp, trường
  function getProfile(uid) { return needFs().then(function () { return S.FS.getDoc(S.FS.doc(S.db, 'userProfiles', uid)); }).then(function (d) { return d.exists() ? d.data() : null; }).catch(function (e) { throw fsErr(e); }); }
  function saveProfile(uid, data) { return needFs().then(function () { var F = S.FS; return F.setDoc(F.doc(S.db, 'userProfiles', uid), Object.assign({}, data, { updatedAt: F.serverTimestamp() }), { merge: true }); }).catch(function (e) { throw fsErr(e); }); }
  function listProfiles(max) { return needFs().then(function () { var F = S.FS; return F.getDocs(F.query(F.collection(S.db, 'userProfiles'), F.limit(max || 2000))); }).then(function (snap) { return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }).catch(function (e) { throw fsErr(e); }); }


  // ------------------------------------------------------------------ Truy cập Firestore trực tiếp cho diễn đàn / trò chuyện
  /** Trả về {F: SDK Firestore, db, uid} sau khi đăng nhập; module diễn đàn dùng F.collection/doc/query/onSnapshot... trực tiếp. */
  function fsApi() { return needFs().then(function (st) { return { F: st.FS, db: st.db, uid: state.user && state.user.uid }; }); }
  function getIdToken() {
    if (!S || !S.auth || !S.auth.currentUser || typeof S.auth.currentUser.getIdToken !== 'function') return Promise.resolve('');
    return S.auth.currentUser.getIdToken().catch(function () { return ''; });
  }

  return { getIdToken: getIdToken, uploadImage: uploadImage, fsApi: fsApi, getProfile: getProfile, saveProfile: saveProfile, listProfiles: listProfiles, saveScore: saveScore, listScores: listScores, deleteScore: deleteScore, sendVerification: sendVerification, reloadUser: reloadUser, setDisplayName: setDisplayName, saveAvatar: saveAvatar, loadAvatar: loadAvatar, deleteAvatar: deleteAvatar, saveProfileBg: saveProfileBg, loadProfileBg: loadProfileBg, sanitizeProfileBg: sanitizeProfileBg, state: state, cfg: cfg, firebaseReady: firebaseReady, cloudinaryReady: cloudinaryReady, deleteReady: function () { return !!cfg().deleteEndpoint; }, folderRoot: folderRoot, init: init, onAuth: onAuth, signIn: signIn, signUp: signUp, signInGoogle: signInGoogle, signInAnonymous: signInAnonymous, whenAuthReady: whenAuthReady, ensureAnonymousOrCurrentUser: ensureAnonymousOrCurrentUser, linkWithEmail: linkWithEmail, linkWithGoogle: linkWithGoogle, resetPassword: resetPassword, signOut: signOut,
    uploadImage: uploadImage, deleteImages: deleteImages, saveReport: saveReport, listReports: listReports, getReport: getReport, deleteReport: deleteReport,
    buildReport: buildReport, sanitizeReport: sanitizeReport, thumbUrl: thumbUrl, validImageUrl: validImageUrl, publicIdOk: publicIdOk, safeUid: safeUid, parseReportName: parseReportName, reportName: reportName, makeQueue: makeQueue, errMsg: errMsg, isPlaceholder: isPlaceholder };
});
