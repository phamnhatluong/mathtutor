(function () {
  'use strict';
  var App = window.App = { state: { user: null, status: null }, routes: [], leaveHooks: [] };

  // ---------- DOM ----------
  App.h = function (tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (sk) { if (sk.slice(0, 2) === '--') el.style.setProperty(sk, String(v[sk])); else el.style[sk] = v[sk]; });
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  };
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
  var h = App.h;
  App.md = function (text, cls) { return h('div', { class: 'md ' + (cls || ''), html: window.MDRender(text) }); };
  App.mdInline = function (text) { return h('span', { class: 'md', html: window.MDRender(text).replace(/^<p>|<\/p>$/g, '') }); };
  App.tex = function (t) { return h('span', { html: window.MDRender('$' + t + '$').replace(/^<p>|<\/p>$/g, '') }); };
  App.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  App.pct = function (x) { return x === null || x === undefined ? '–' : Math.round(x * 100) + '%'; };
  App.dt = function (ms) { return ms ? new Date(ms).toLocaleString('vi-VN') : ''; };
  App.mmss = function (s) { s = Math.max(0, Math.floor(s)); var hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60; return (hh ? hh + ':' : '') + String(m).padStart(hh ? 2 : 1, '0') + ':' + String(ss).padStart(2, '0'); };
  App.LEVELS = { 1: 'Nhận biết', 2: 'Thông hiểu', 3: 'Vận dụng', 4: 'Vận dụng cao' };
  App.TYPES = { mcq: 'Trắc nghiệm', tf: 'Đúng/Sai', short: 'Trả lời ngắn', essay: 'Tự luận' };
  // ---------- Icons (đường vẽ kiểu Lucide, ISC) ----------
  var IC = {
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
    gift: '<rect x="3" y="8" width="18" height="4"/><path d="M5 12v9h14v-9M12 8v13M12 8S9 8 8.5 6 10 3 12 8c2-5 4-4 3.5-2S12 8 12 8z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    back: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    forward: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-9 9"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
    cube: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5C9.5 8.4 10.6 8 12 8s2.5.5 2.5 1.6c0 2.4-5 1.4-5 3.8 0 1.1 1.1 1.6 2.5 1.6s2.5-.5 2.5-1.6"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16z"/><path d="M4 21c3-6 6-9 10-11"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16 8-2 6-6 2 2-6z"/>',
    hammer: '<path d="m14 7 3 3M4 20l9-9M13 4l7 7-3 3-7-7z"/>',
    blueprint: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18M13 14h5M13 17h3"/>',
    crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
    star: '<path d="m12 2 3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    chart: '<path d="M3 3v18h18M8 17V9M13 17V5M18 17v-6"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    play: '<path d="m6 3 14 9-14 9z"/>',
    flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
    send: '<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
    clip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
    bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M9.9 4.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M2 2l20 20"/>',
    trend: '<path d="m22 7-8.5 8.5-5-5L2 17M16 7h6v6"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5zM6 12v5c3 2.5 9 2.5 12 0v-5"/>',
    flask: '<path d="M10 2v7.3L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.3V2M8.5 2h7M7 16h10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z"/>',
    video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
    videooff: '<path d="M10.7 6H14a2 2 0 0 1 2 2v2.3l6-3.3v10l-2-1.1M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8c0-.7.4-1.4 1-1.7M2 2l20 20"/>',
    mic: '<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/>',
    micoff: '<path d="m2 2 20 20M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5.1 2.1M5 10a7 7 0 0 0 12 4.9M12 17v4M8 21h8"/>',
    screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6"/>',
    phoneoff: '<path d="M10.7 13.3a14 14 0 0 1-4-4l1.8-1.8a1 1 0 0 0 .2-1.1L7.3 3.6A1 1 0 0 0 6.4 3H4a2 2 0 0 0-2 2 17 17 0 0 0 17 17 2 2 0 0 0 2-2v-2.4a1 1 0 0 0-.6-.9l-2.8-1.4a1 1 0 0 0-1.1.2zM22 2 2 22"/>',
    hand: '<path d="M18 11V6a1.5 1.5 0 0 0-3 0v4M15 10V4.5a1.5 1.5 0 0 0-3 0V10M12 9.5V5.5a1.5 1.5 0 0 0-3 0V12M9 11a1.5 1.5 0 0 0-3 0v3a6 6 0 0 0 12 0v-3"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    thumbup: '<path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9z"/>',
    pin: '<path d="M12 17v5M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    eraser: '<path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8L14.6 2a2 2 0 0 1 2.8 0l4.6 4.6a2 2 0 0 1 0 2.8L11 21M22 21H7M5 11l9 9"/>', palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.04-.23-.29-.38-.63-.38-1.02 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3.5"/>',
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    smartphone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
    sparkles: '<path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/>'
  };
  App.icon = function (name, cls) { var s = document.createElement('span'); s.className = 'ico' + (cls ? ' ' + cls : ''); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + (IC[name] || '') + '</svg>'; return s; };
  App.ic = App.icon;

  App.loading = function (n) {
    var d = h('div', { class: 'u439-sk', role: 'status', 'aria-busy': 'true', 'aria-label': 'Đang chuẩn bị bàn học' });
    for (var i = 0; i < (n || 3); i++) {
      d.appendChild(h('div', { class: 'u439-card' },
        h('div', { class: 'u439-line is-title' }),
        h('div', { class: 'u439-line' }),
        h('div', { class: 'u439-line is-short' })
      ));
    }
    return d;
  };
  /** Khung chờ cho một trang: tiêu đề + lưới thẻ giấy tĩnh tại, tránh nhảy bố cục. */
  App.pageSkeleton = function () {
    var d = h('div', { class: 'u439-sk', role: 'status', 'aria-busy': 'true', 'aria-label': 'Đang mở trang học' });
    d.appendChild(h('div', { class: 'u439-card' },
      h('div', { class: 'u439-line is-short' }),
      h('div', { class: 'u439-line is-title' }),
      h('div', { class: 'u439-line is-box' })
    ));
    var g = h('div', { class: 'grid g3' });
    for (var i = 0; i < 3; i++) {
      g.appendChild(h('div', { class: 'u439-card' },
        h('div', { class: 'u439-line is-title' }),
        h('div', { class: 'u439-line' })
      ));
    }
    d.appendChild(g);
    return d;
  };
  App.empty = function (icon, title, text, action) {
    if (window.LucianUI && LucianUI.empty) return LucianUI.empty(icon, title, text, action);
    return h('div', { class: 'empty' }, App.icon(icon || 'inbox'), h('h3', null, title), text ? h('p', null, text) : null, action || null);
  };
  App.errorBox = function (e, retry) {
    var offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || (e && e.status === 0);
    var msg = offline
      ? 'Mất kết nối mạng. Bài làm và ghi chú trên máy vẫn được giữ nguyên — kiểm tra lại Wi-Fi/4G rồi thử tải lại.'
      : ((e && e.message) || String(e || 'Chưa mở được nội dung này.'));
    return h('div', { class: 'alert bad', role: 'alert' },
      h('b', null, offline ? 'Đang ngoại tuyến: ' : 'Chưa tải được: '),
      msg,
      retry ? h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn sm', type: 'button', onclick: retry }, App.icon('refresh'), 'Thử lại')) : null);
  };

  // ---------- Toast ----------
  App.toast = function (msg, kind) {
    if (window.LucianUI && LucianUI.toast) { LucianUI.toast(msg, kind); return; }
    var t = h('div', { class: 'toast ' + (kind || ''), role: kind === 'err' ? 'alert' : 'status' }, App.icon(kind === 'err' ? 'alert' : kind === 'ok' ? 'check' : 'bulb'), h('span', { style: { flex: 1 } }, msg));
    var box = document.getElementById('toasts'); while (box.children.length > 3) box.firstChild.remove();
    box.appendChild(t);
    function gone() { t.classList.add('out'); setTimeout(function () { t.remove(); }, 220); }
    t.addEventListener('click', gone);
    setTimeout(gone, kind === 'err' ? 7000 : 3500);
  };

  // ---------- API ----------
  App.api = function (method, path, body) {
    var opt = { method: method, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(path, opt).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) {
          if (r.status === 401 && App.state.user) { App.state.user = null; App.renderHeader(); }
          var e = new Error((j && j.error) || 'Đã có lỗi (' + r.status + ')'); e.status = r.status; e.code = j && j.code; throw e;
        }
        return j;
      });
    }, function () { var e = new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'); e.status = 0; throw e; });
  };
  App.get = function (p) { return App.api('GET', p); };
  App.post = function (p, b) { return App.api('POST', p, b === undefined ? {} : b); };

  // ---------- Theme (Light / Dark / System + Lucian #219 Circular Reveal + Live OS & Cross-Tab Sync) ----------
  var themeListeners = [];
  var sysDarkMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var rmMql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  App.getThemePref = function () {
    var pref = null;
    try {
      pref = localStorage.getItem('theme_pref');
      if (!pref) pref = localStorage.getItem('theme');
    } catch (_) {}
    if (pref === 'light' || pref === 'dark' || pref === 'system') return pref;
    return 'system';
  };
  App.resolveTheme = function (pref) {
    if (pref === 'dark' || pref === 'light') return pref;
    return (sysDarkMql && sysDarkMql.matches) ? 'dark' : 'light';
  };
  App.getEffectiveTheme = function () {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  };
  App.onThemeChange = function (fn) {
    if (typeof fn === 'function') themeListeners.push(fn);
    return function () { themeListeners = themeListeners.filter(function (x) { return x !== fn; }); };
  };
  App.syncThemeColor = function (t) {
    var m = document.getElementById('tc');
    if (!m) return;
    var pageHex = (window.MTUserPalette && MTUserPalette.currentPageHex) ? MTUserPalette.currentPageHex(t) : null;
    m.content = pageHex || (t === 'dark' ? '#10141C' : '#F3F6FA');
  };
  function applyThemeInternal(pref, persist) {
    var normPref = (pref === 'light' || pref === 'dark' || pref === 'system') ? pref : 'system';
    var eff = App.resolveTheme(normPref);
    document.documentElement.setAttribute('data-theme', eff);
    document.documentElement.setAttribute('data-theme-pref', normPref);
    if (persist !== false) {
      try {
        localStorage.setItem('theme_pref', normPref);
        localStorage.setItem('theme', eff);
      } catch (_) {}
    }
    if (window.MTUserPalette && MTUserPalette.refreshTheme) MTUserPalette.refreshTheme();
    App.syncThemeColor(eff);
    if (window.LucianUI && LucianUI.syncThemeToggles) LucianUI.syncThemeToggles();
    else if (window.LucianUI && LucianUI.themeToggle) LucianUI.themeToggle();
    themeListeners.slice().forEach(function (fn) { try { fn(eff, normPref); } catch (_) {} });
    return eff;
  }
  App.initTheme = function () {
    var pref = null;
    try {
      pref = localStorage.getItem('theme_pref') || localStorage.getItem('theme');
    } catch (_) {}
    applyThemeInternal(pref || 'system', false);
  };
  App.setThemeMode = function (mode, originEl) {
    var prevEff = App.getEffectiveTheme();
    var normPref = (mode === 'light' || mode === 'dark' || mode === 'system') ? mode : 'system';
    var nextEff = App.resolveTheme(normPref);
    var srcEl = originEl && originEl.nodeType === 1 ? originEl : (originEl && originEl.currentTarget && originEl.currentTarget.nodeType === 1 ? originEl.currentTarget : null);
    var canReveal = !!(srcEl && prevEff !== nextEff && document.startViewTransition && !(rmMql && rmMql.matches));
    if (canReveal) {
      try {
        var r = srcEl.getBoundingClientRect();
        var cx = Math.round(r.left + r.width / 2);
        var cy = Math.round(r.top + r.height / 2);
        var maxR = Math.ceil(Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy)));
        var vt = document.startViewTransition(function () {
          applyThemeInternal(normPref, true);
        });
        vt.ready.then(function () {
          document.documentElement.animate(
            { clipPath: ['circle(0px at ' + cx + 'px ' + cy + 'px)', 'circle(' + maxR + 'px at ' + cx + 'px ' + cy + 'px)'] },
            { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
          );
        }).catch(function () {});
        return nextEff;
      } catch (_) {}
    }
    return applyThemeInternal(normPref, true);
  };
  App.toggleTheme = function (originEl) {
    var next = App.getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    App.setThemeMode(next, originEl);
    if (!(window.LucianUI && LucianUI.themeToggle)) App.renderHeader();
  };

  if (sysDarkMql) {
    var onSysTheme = function () {
      if (App.getThemePref() === 'system') applyThemeInternal('system', true);
    };
    if (sysDarkMql.addEventListener) sysDarkMql.addEventListener('change', onSysTheme);
    else if (sysDarkMql.addListener) sysDarkMql.addListener(onSysTheme);
  }
  window.addEventListener('storage', function (e) {
    if (!e || (e.key !== 'theme' && e.key !== 'theme_pref')) return;
    applyThemeInternal(App.getThemePref(), false);
  });

  // ---------- Router ----------
  var PEER_TAB_MAP = { '/': 1, '/learn': 1, '/exams': 1, '/remedial': 1 };
  var navStack = [];
  var lastRenderedPath = '';
  var pendingNavHint = '';

  function routeDepth(path) {
    var p = String(path || '/');
    if (PEER_TAB_MAP[p]) return 0;
    if (/^\/(lesson|practice|exam|result|attempt|remedial|shared-exam|room)\/.+/.test(p)) return 2;
    if (/^\/(exams\/(new|nguyen-du)|forum\/post\/.+|u\/(?!me$).+)/.test(p)) return 2;
    return 1;
  }

  App.route = function (pattern, view, opts) {
    var keys = []; var re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$');
    App.routes.push({ re: re, keys: keys, view: view, opts: opts || {} });
  };
  App.onLeave = function (fn) { App.leaveHooks.push(fn); };
  App.go = function (hash) { if (location.hash === hash) App.render(); else location.hash = hash; };
  App.replace = function (hash) {
    var norm = String(hash || '#/').charAt(0) === '#' ? String(hash) : ('#' + String(hash || '/'));
    pendingNavHint = 'replace';
    if (navStack.length) navStack[navStack.length - 1] = norm;
    else navStack.push(norm);
    if (window.history && typeof window.history.replaceState === 'function') {
      try {
        window.history.replaceState(null, '', location.pathname + location.search + norm);
      } catch (_) {
        location.replace(norm);
        return;
      }
      App.render();
    } else {
      location.replace(norm);
    }
  };
  App.navigateBack = function (fallbackHash) {
    pendingNavHint = 'pop';
    if (navStack.length >= 2 && window.history && typeof window.history.back === 'function') {
      var prev = String(navStack[navStack.length - 2] || '');
      if (prev && !/^#\/(attempt\/|login|register|forgot|setup)/.test(prev)) {
        navStack.pop();
        window.history.back();
        return;
      }
    }
    App.go(fallbackHash || '#/');
  };
  App.parseHash = function () {
    var raw = location.hash.replace(/^#/, '') || '/'; var q = raw.indexOf('?');
    var path = q >= 0 ? raw.slice(0, q) : raw; var query = {};
    if (q >= 0) new URLSearchParams(raw.slice(q + 1)).forEach(function (v, k) { query[k] = v; });
    return { path: path, query: query };
  };
  App.authGateCard = function (title, reason, nextHash) {
    var nxt = encodeURIComponent(nextHash || (location.hash && location.hash.slice(1)) || '/');
    return h('div', { class: 'card' },
      App.empty('lock', title || 'Cần đăng nhập để sử dụng tính năng này',
        reason || 'Bạn đang xem giao diện ở chế độ khách. Hãy đăng nhập hoặc tạo tài khoản miễn phí để sử dụng đầy đủ các chức năng học tập, làm bài thi và lưu tiến độ.',
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', justifyContent: 'center' } },
          h('a', { class: 'btn pri', href: '#/login?next=' + nxt }, App.icon('user'), 'Đăng nhập'),
          h('a', { class: 'btn', href: '#/register?next=' + nxt }, App.icon('plus'), 'Đăng ký miễn phí'),
          h('a', { class: 'btn', href: '#/' }, 'Về Trang chủ')
        )
      )
    );
  };

  App.authNoticeBanner = function (reason, nextHash) {
    if (App.state.user) return null;
    var nxt = encodeURIComponent(nextHash || (location.hash && location.hash.slice(1)) || '/');
    return h('div', { class: 'alert info row sp', role: 'status', style: { flexWrap: 'wrap', gap: '10px', marginBottom: '12px' } },
      h('div', { style: { flex: '1 1 260px' } },
        App.icon('eye'), ' ',
        h('b', null, 'Chế độ xem giao diện: '),
        reason || 'Bạn có thể xem trước giao diện. Để sử dụng chức năng chính và lưu kết quả, vui lòng đăng nhập hoặc đăng ký.'
      ),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        h('a', { class: 'btn sm pri', href: '#/login?next=' + nxt }, 'Đăng nhập'),
        h('a', { class: 'btn sm', href: '#/register?next=' + nxt }, 'Đăng ký')
      )
    );
  };

  App.requireAuth = function (reason, nextHash) {
    if (App.state.user) return true;
    var nxt = encodeURIComponent(nextHash || (location.hash && location.hash.slice(1)) || '/');
    App.modal('Cần đăng nhập hoặc đăng ký',
      h('div', { class: 'col', style: { gap: '8px' } },
        h('p', { style: { margin: 0 } }, reason || 'Để sử dụng chức năng chính này và lưu kết quả học tập, bạn cần đăng nhập hoặc đăng ký tài khoản.'),
        h('p', { class: 'small muted', style: { margin: 0 } }, 'Đăng ký hoàn toàn miễn phí — chỉ mất vài giây bằng Email hoặc Google.')
      ),
      [
        { label: 'Để sau' },
        { label: 'Đăng ký', onclick: function (c) { c(); App.go('#/register?next=' + nxt); } },
        { label: 'Đăng nhập', cls: 'pri', onclick: function (c) { c(); App.go('#/login?next=' + nxt); } }
      ]
    );
    return false;
  };

  var renderToken = 0;
  App.render = function () {
    var my = ++renderToken; var main = document.getElementById('main');
    App.leaveHooks.splice(0).forEach(function (f) { try { f(); } catch (_) {} });
    document.body.classList.remove('focus'); document.body.classList.remove('exam-strict'); App.closeSheet && App.closeSheet(true);
    var p = App.parseHash(); var route = null; var params = {};
    var curHash = location.hash || '#/';
    var navDir = 'init';
    if (lastRenderedPath) {
      if (pendingNavHint === 'replace' || /^\/attempt\//.test(p.path)) navDir = 'replace';
      else if (pendingNavHint === 'pop') navDir = 'pop';
      else if (PEER_TAB_MAP[lastRenderedPath] && PEER_TAB_MAP[p.path]) navDir = 'tab';
      else if (routeDepth(p.path) > routeDepth(lastRenderedPath)) navDir = 'push';
      else if (routeDepth(p.path) < routeDepth(lastRenderedPath)) navDir = 'pop';
      else navDir = 'tab';
    } else if (/^\/attempt\//.test(p.path)) {
      navDir = 'replace';
    }
    pendingNavHint = '';
    lastRenderedPath = p.path;
    if (!navStack.length || navStack[navStack.length - 1] !== curHash) {
      if (navStack.length >= 2 && navStack[navStack.length - 2] === curHash) navStack.pop();
      else navStack.push(curHash);
      if (navStack.length > 32) navStack.shift();
    }
    if (window.MTMusic && !/^\/attempt\//.test(p.path)) {
      if (window.MTMusic.setExamMode) window.MTMusic.setExamMode(null);
      else if (window.MTMusic.syncVisibility) window.MTMusic.syncVisibility();
    }
    for (var i = 0; i < App.routes.length; i++) { var m = App.routes[i].re.exec(p.path); if (m) { route = App.routes[i]; App.routes[i].keys.forEach(function (k, j) { params[k] = decodeURIComponent(m[j + 1]); }); break; } }
    App.renderHeader();
    if (!route) { App.clear(main).appendChild(h('div', { class: 'card' }, App.empty('search', 'Không tìm thấy trang', 'Đường dẫn này không tồn tại hoặc đã được di chuyển.', h('a', { class: 'btn pri', href: '#/' }, 'Về trang chủ')))); return; }
    if (route.opts.auth && !App.state.user) {
      App.clear(main).appendChild(App.authGateCard('Cần đăng nhập để dùng tính năng này', 'Hãy đăng nhập hoặc đăng ký tài khoản để truy cập "' + (document.title || p.path) + '" và lưu toàn bộ dữ liệu học tập của bạn.', location.hash.slice(1)));
      return;
    }
    if (route.opts.admin && (!App.state.user || App.state.user.role !== 'admin')) { App.clear(main).appendChild(h('div', { class: 'alert bad' }, 'Bạn không có quyền truy cập trang này.')); return; }
    App.clear(main).appendChild(App.pageSkeleton());
    document.title = 'MathTutor — Ôn thi Toán THPT QG';
    Promise.resolve().then(function () { return route.view(params, p.query); }).then(function (node) {
      if (my !== renderToken) return; App.clear(main); if (node) main.appendChild(node);
      main.setAttribute('data-nav-dir', navDir);
      main.classList.remove('pg-in'); void main.offsetWidth; main.classList.add('pg-in');
      if (window.MTMusic && window.MTMusic.syncVisibility) window.MTMusic.syncVisibility();
      window.scrollTo(0, 0);
      var hd = main.querySelector('h1'); if (hd && hd.textContent) document.title = hd.textContent + ' – MathTutor';
    }).catch(function (e) {
      if (my !== renderToken) return;
      if (e && e.status === 401) {
        App.clear(main).appendChild(App.authGateCard('Cần đăng nhập để dùng tính năng này', e.message || 'Hãy đăng nhập hoặc đăng ký để sử dụng đầy đủ tính năng này.', location.hash.slice(1)));
        return;
      }
      App.clear(main).appendChild(App.errorBox(e, function () { App.render(); }));
    });
  };

  // ---------- Sheet (menu phụ / danh sách câu) ----------
  var openSheet = null;
  App.closeSheet = function (instant) {
    if (!openSheet) return; var o = openSheet; openSheet = null;
    if (instant) { o.bg.remove(); o.el.remove(); } else { o.bg.classList.add('closing'); o.el.classList.add('closing'); setTimeout(function () { o.bg.remove(); o.el.remove(); }, 220); }
    document.removeEventListener('keydown', o.key); if (o.prev && o.prev.focus) try { o.prev.focus(); } catch (_) {}
  };
  App.sheet = function (title, body) {
    App.closeSheet(true);
    var bg = h('div', { class: 'sheet-bg', onclick: function () { App.closeSheet(); } });
    var closeBtn = h('button', {
      type: 'button',
      class: 'sheet-x',
      'aria-label': 'Đóng ' + (title || 'bảng chọn'),
      onclick: function () { App.closeSheet(); }
    }, App.icon('x'));
    var hd = h('div', { class: 'sheet-hd' }, h('h3', null, title), closeBtn);
    var el = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, hd, body);
    var key = function (e) { if (e.key === 'Escape') App.closeSheet(); };
    openSheet = { bg: bg, el: el, key: key, prev: document.activeElement };
    document.addEventListener('keydown', key); document.body.appendChild(bg); document.body.appendChild(el);
    var f = el.querySelector('.more a, .more button, a, button:not(.sheet-x)'); if (f) f.focus({ preventScroll: true });
  };

  // ---------- Header / Sidebar / Bottom nav ----------
  /** Hỏi lại trước khi đăng xuất để tránh bấm nhầm (nút nằm cạnh ảnh đại diện). */
  App.confirmLogout = function () {
    App.modal('Đăng xuất?', h('p', null, 'Bạn sẽ cần đăng nhập lại để tiếp tục. Bài đang làm dở sẽ được giữ lại nếu đã tự lưu.'), [{ label: 'Ở lại' }, { label: 'Đăng xuất', cls: 'pri', onclick: function (close) { close(); (window.MTAuth ? MTAuth.signOut() : App.post('/api/auth/logout').then(function () { App.state.user = null; App.go('#/'); })); } }]);
  };
  var NAV_GROUPS = [
    {
      title: 'Học tập',
      items: [
        ['#/', 'Trang chủ', 'home', 'Trang chủ'],
        ['#/learn', 'Học theo chương', 'book', 'Học'],
        ['#/exams', 'Đề thi', 'file', 'Đề thi'],
        ['#/remedial', 'Khắc phục 10x', 'target', 'Luyện 10x']
      ]
    },
    {
      title: 'Trợ giúp & Giám sát',
      items: [
        ['#/practice', 'Luyện tập', 'flask'],
        ['#/tutor', 'Gia sư AI', 'bulb'],
        ['#/formulas', 'Kho công thức', 'list'],
        ['#/casio', 'Casio', 'calc'],
        ['#/cheat', 'Phát hiện gian lận', 'shield']
      ]
    },
    {
      title: 'Thi đua & Cộng đồng',
      items: [
        ['#/leaderboards', 'Bảng xếp hạng', 'trophy'],
        ['#/rooms', 'Phòng học nhóm', 'video'],
        ['#/world', 'Trò chơi 3D', 'cube'],
        ['#/forum', 'Diễn đàn', 'inbox']
      ]
    }
  ];
  var NAV_MORE = [
    ['#/materials', 'Tải đề & Đề cương', 'blueprint'],
    ['#/roadmap', 'Lộ trình 6 bậc', 'compass'],
    ['#/chat', 'Trò chuyện', 'chat'],
    ['#/rewards', 'Trung tâm thưởng', 'gift'],
    ['#/graph', 'Vẽ đồ thị', 'trend'],
    ['#/assess', 'Đánh giá năng lực', 'target'],
    ['#/plan', 'Lộ trình học', 'cal'],
    ['#/stats', 'Thống kê', 'chart'],
    ['#/shared', 'Thư viện đề', 'file'],
    ['#/casio-sim', 'Mô phỏng Casio', 'calc'],
    ['#/u/me', 'Trang cá nhân', 'user']
  ];
  var BN_MAIN = NAV_GROUPS[0].items;
  App._hdrHooks = [];
  App.onHeaderRender = function (fn) { if (typeof fn === 'function') App._hdrHooks.push(fn); };
  function isOn(href, p) {
    if (href === '#/') return p === '/';
    if (href === '#/learn') return p === '/learn' || p.indexOf('/lesson/') === 0;
    if (href === '#/exams') return p.indexOf('/exams') === 0 || p.indexOf('/exam/') === 0 || p.indexOf('/result/') === 0 || p.indexOf('/attempt/') === 0;
    if (href === '#/rooms') return p.indexOf('/rooms') === 0 || p.indexOf('/room/') === 0;
    return ('#' + p).indexOf(href) === 0 && (href !== '#/casio' || p === '/casio');
  }
  function setSbc(on) { document.body.classList.toggle('sbc', on); try { localStorage.setItem('sbc', on ? '1' : '0'); } catch (_) {} }
  try { if (localStorage.getItem('sbc') === '1') document.body.classList.add('sbc'); } catch (_) {}
  function themeBtn(cls) {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return h('button', { class: cls, type: 'button', onclick: App.toggleTheme, 'aria-label': dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối', 'data-tip': dark ? 'Giao diện sáng' : 'Giao diện tối' }, App.icon(dark ? 'sun' : 'moon'));
  }
  App.renderHeader = function () {
    var p = App.parseHash().path; var u = App.state.user; var isAdmin = u && u.role === 'admin'; var st = App.state.status;
    var logo = function () { return h('a', { class: 'logo', href: '#/', 'aria-label': 'MathTutor – trang chủ' }, h('b', { class: 'logo-avt' }, h('img', { src: 'avt.png?v=2', alt: '', width: 34, height: 34 })), h('span', null, 'MathTutor')); };

    // Sidebar (desktop): 3 nhóm gọn (tối đa 4 mục/nhóm) + nhóm mở rộng thu gọn
    var sb = App.clear(document.getElementById('sb'));
    sb.appendChild(logo());
    var nav = h('nav', { 'aria-label': 'Điều hướng chính' });
    NAV_GROUPS.forEach(function (grp, gi) {
      if (gi > 0) nav.appendChild(h('div', { class: 'sect' }, grp.title));
      grp.items.forEach(function (n) {
        var on = isOn(n[0], p);
        var isProctor = n[0] === '#/cheat';
        nav.appendChild(h('a', {
          href: n[0],
          class: (on ? 'on' : '') + (isProctor ? ' is-proctor-nav' : ''),
          'aria-current': on ? 'page' : null,
          'data-tip': n[1]
        }, App.icon(n[2]), h('span', { class: 'lbl' }, n[1]), isProctor ? h('span', { class: 'po-nav-pill' }, 'AI') : null));
      });
    });
    var moreHasActive = NAV_MORE.some(function (n) { return isOn(n[0], p); });
    var moreDet = h('details', { class: 'sb-more', open: moreHasActive || null }, h('summary', null, 'Mở rộng'));
    NAV_MORE.forEach(function (n) {
      var on = isOn(n[0], p);
      moreDet.appendChild(h('a', { href: n[0], class: on ? 'on' : '', 'aria-current': on ? 'page' : null, 'data-tip': n[1] }, App.icon(n[2]), h('span', { class: 'lbl' }, n[1])));
    });
    nav.appendChild(moreDet);
    if (isAdmin) { var on = p.indexOf('/admin') === 0; nav.appendChild(h('a', { href: '#/admin', class: on ? 'on' : '', 'aria-current': on ? 'page' : null, 'data-tip': 'Quản trị' }, App.icon('shield'), h('span', { class: 'lbl' }, 'Quản trị'))); }
    sb.appendChild(nav);
    var foot = h('div', { class: 'sb-foot' });
    foot.appendChild(h('button', {
      type: 'button',
      class: 'sbtn',
      'data-tip': 'Tải App Android / iOS',
      onclick: function () { if (window.MTAppDownload && MTAppDownload.openModal) MTAppDownload.openModal(); else App.go('#/download'); }
    }, App.icon('download'), h('span', { class: 'lbl' }, 'Tải App')));
    if (window.MTStatic) foot.appendChild(h('a', { href: '#/settings', class: p === '/settings' ? 'on' : '', 'data-tip': 'Cài đặt' }, App.icon('gear'), h('span', { class: 'lbl' }, 'Cài đặt')));
    var collapsed = document.body.classList.contains('sbc');
    foot.appendChild(h('button', { type: 'button', class: 'sbtn', 'aria-label': collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên', 'aria-expanded': String(!collapsed), 'data-tip': collapsed ? 'Mở rộng' : 'Thu gọn', onclick: function () { setSbc(!document.body.classList.contains('sbc')); App.renderHeader(); } }, App.icon('panel'), h('span', { class: 'lbl' }, 'Thu gọn')));
    sb.appendChild(foot);
    if (window.LucianUI && LucianUI.enhanceSidebar) LucianUI.enhanceSidebar(sb, function () { setSbc(!document.body.classList.contains('sbc')); App.renderHeader(); });

    // Top bar
    var hd = App.clear(document.getElementById('hdr'));
    hd.appendChild(logo()); hd.appendChild(App.searchBox()); hd.appendChild(h('div', { class: 'hdr-sp' })); if (window.MTUserPalette && MTUserPalette.headerButton) hd.appendChild(MTUserPalette.headerButton());
    hd.appendChild(window.LucianUI && LucianUI.themeToggle ? LucianUI.themeToggle() : themeBtn('hbtn'));
    var musicSlot = h('div', { id: 'mt-music-slot', class: 'hdr-music-slot' });
    if (u) {
      hd.appendChild(h('div', { class: 'hdr-user-wrap' },
        h('a', { class: 'hbtn', href: '#/account', 'aria-label': 'Tài khoản: ' + u.name, 'data-tip': u.name }, (window.MTAuth ? MTAuth.avatarEl(u) : h('span', { class: 'avatar' }, (u.name || '?').trim().charAt(0).toUpperCase()))),
        musicSlot
      ));
      hd.appendChild(h('button', { class: 'hbtn d-only', type: 'button', 'aria-label': 'Đăng xuất', 'data-tip': 'Đăng xuất', onclick: function () { App.confirmLogout(); } }, App.icon('out')));
    } else {
      hd.appendChild(h('div', { class: 'hdr-user-wrap' },
        h('a', { class: 'btn sm', href: '#/register' }, 'Đăng ký'),
        h('a', { class: 'btn sm pri', href: '#/login' }, 'Đăng nhập'),
        musicSlot
      ));
    }

    // Bottom nav (mobile): 4 lối học chính (Trang chủ, Học, Đề thi, Luyện 10x) + Thêm
    var bn = App.clear(document.getElementById('bnav'));
    var mainHit = false;
    BN_MAIN.forEach(function (n) {
      var on = isOn(n[0], p);
      if (on) mainHit = true;
      var tabRootPath = n[0].slice(1) || '/';
      bn.appendChild(h('a', {
        href: n[0],
        class: on ? 'on' : '',
        'aria-current': on ? 'page' : null,
        onclick: function (ev) {
          if (window.MTMobileShell && MTMobileShell.haptic) MTMobileShell.haptic('selection');
          var curP = App.parseHash().path;
          if (curP === tabRootPath) {
            ev.preventDefault();
            if (App.closeSheet) App.closeSheet();
            if ((window.scrollY || 0) > 12) {
              try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { window.scrollTo(0, 0); }
            }
          }
        }
      }, App.icon(n[2]), h('span', null, n[3] || n[1])));
    });
    var moreOn = !mainHit && p !== '/';
    bn.appendChild(h('button', {
      type: 'button',
      class: moreOn ? 'on' : '',
      'aria-haspopup': 'dialog',
      onclick: function () {
        if (window.MTMobileShell && MTMobileShell.haptic) MTMobileShell.haptic('selection');
        App.moreMenu();
      }
    }, App.icon('more'), h('span', null, 'Thêm')));
    if (window.LucianUI && LucianUI.enhanceBottomNav) LucianUI.enhanceBottomNav(bn);

    // Footer
    var f = App.clear(document.getElementById('ftr'));
    f.appendChild(document.createTextNode('MathTutor – câu hỏi kiểm chứng tự động. '));
    if (st) f.appendChild(h('span', { class: 'tag ' + (st.ai.ready ? (st.ai.mock ? 'warn' : 'ok') : 'warn') }, st.ai.ready ? (st.ai.mock ? 'AI: chế độ thử nghiệm' : 'AI: sẵn sàng') : 'AI: chưa bật'));
    f.appendChild(document.createTextNode(' '));
    f.appendChild(h('a', { href: '#/status' }, 'Trạng thái & kiểm chứng'));
    f.appendChild(document.createTextNode(' · '));
    f.appendChild(h('a', {
      href: '#/download',
      onclick: function (e) { if (window.MTAppDownload && MTAppDownload.openModal) { e.preventDefault(); MTAppDownload.openModal(); } }
    }, 'Tải App Android / iOS'));

    // Floating Theme & Palette Pill on Auth Gate (#/login, #/register, #/setup) when main header is hidden
    var gateBar = document.getElementById('gate-theme-bar');
    if (!gateBar && document.body && !document.body.classList.contains('wd-solo')) {
      gateBar = h('div', { id: 'gate-theme-bar', class: 'gate-theme-bar', role: 'toolbar', 'aria-label': 'Tùy chỉnh giao diện' });
      if (window.MTUserPalette && MTUserPalette.headerButton) gateBar.appendChild(MTUserPalette.headerButton());
      gateBar.appendChild((window.LucianUI && LucianUI.createThemeToggle) ? LucianUI.createThemeToggle() : themeBtn('hbtn'));
      document.body.appendChild(gateBar);
    }
    App._hdrHooks.forEach(function (fn) { try { fn(); } catch (_) {} });
  };
  App.moreMenu = function () {
    var curP = App.parseHash().path;
    var u = App.state.user;
    var m = h('div', { class: 'more' });
    function makeLink(href, iconName, label) {
      var active = isOn(href, curP);
      var isProctor = href === '#/cheat';
      return h('a', {
        href: href,
        class: 'more-row' + (active ? ' is-cur' : '') + (isProctor ? ' is-proctor-row' : ''),
        'aria-current': active ? 'page' : null,
        onclick: function () { App.closeSheet(true); }
      },
        h('span', { class: 'more-ic' }, App.icon(iconName)),
        h('span', { class: 'more-lbl' }, label),
        isProctor ? h('span', { class: 'tag bad', style: { fontSize: '.68rem', padding: '2px 7px' } }, 'AI Báo trường') : null,
        h('span', { class: 'more-chv', 'aria-hidden': 'true' }, App.icon('right'))
      );
    }
    function makeAction(iconName, label, fn, danger) {
      return h('button', {
        type: 'button',
        class: 'more-row' + (danger ? ' is-danger' : ''),
        onclick: fn
      },
        h('span', { class: 'more-ic' }, App.icon(iconName)),
        h('span', { class: 'more-lbl' }, label),
        danger ? null : h('span', { class: 'more-chv', 'aria-hidden': 'true' }, App.icon('right'))
      );
    }
    function addSec(title, arr) {
      m.appendChild(h('div', { class: 'more-sec' }, title));
      var grp = h('div', { class: 'more-group' });
      arr.forEach(function (n) { grp.appendChild(makeLink(n[0], n[2], n[1])); });
      m.appendChild(grp);
    }
    addSec('Trợ giúp & Giám sát AI', NAV_GROUPS[1].items);
    addSec('Cộng đồng & Thưởng', NAV_GROUPS[2].items);
    addSec('Mở rộng', NAV_MORE);

    m.appendChild(h('div', { class: 'more-sec' }, 'Tài khoản & Hệ thống'));
    var sysGrp = h('div', { class: 'more-group' });
    if (window.MTUserPalette) {
      sysGrp.appendChild(makeAction('palette', 'Tùy chỉnh màu sắc cá nhân', function () { App.closeSheet(true); MTUserPalette.openModal(); }));
    }
    sysGrp.appendChild(makeAction('download', 'Tải App Android (.apk) & iOS (DNS)', function () {
      App.closeSheet(true);
      if (window.MTAppDownload && MTAppDownload.openModal) MTAppDownload.openModal();
      else App.go('#/download');
    }));
    if (u && u.role === 'admin') sysGrp.appendChild(makeLink('#/admin', 'shield', 'Quản trị'));
    if (u) sysGrp.appendChild(makeLink('#/account', 'user', 'Tài khoản'));
    if (window.MTStatic) sysGrp.appendChild(makeLink('#/settings', 'gear', 'Cài đặt dữ liệu'));
    sysGrp.appendChild(makeLink('#/status', 'check', 'Trạng thái & kiểm chứng'));
    if (u) {
      sysGrp.appendChild(makeAction('out', 'Đăng xuất', function () { App.closeSheet(true); App.confirmLogout(); }, true));
    } else {
      sysGrp.appendChild(makeLink('#/login', 'user', 'Đăng nhập'));
    }
    m.appendChild(sysGrp);
    App.sheet('Menu', m);
  };
  App.searchBox = function () {
    if (window.LucianUI && LucianUI.searchBox) return LucianUI.searchBox();
    var box = h('div', { class: 'search', role: 'search' }); var res = null; var timer = null; var seq = 0;
    var inp = h('input', { type: 'search', placeholder: 'Tìm bài, công thức…', 'aria-label': 'Tìm kiếm bài học, công thức, dạng toán', autocomplete: 'off', enterkeyhint: 'search' });
    function close() { if (res) { res.remove(); res = null; } }
    inp.addEventListener('input', function () {
      clearTimeout(timer); var q = inp.value.trim(); if (q.length < 2) return close();
      var my = ++seq;
      timer = setTimeout(function () {
        App.get('/api/search?q=' + encodeURIComponent(q)).then(function (r) {
          if (my !== seq) return;
          close(); res = h('div', { class: 'search-res' });
          if (!r.results.length) res.appendChild(h('div', { class: 'muted', style: { padding: '12px 14px' } }, 'Không thấy kết quả.'));
          r.results.forEach(function (x) {
            var href = x.kind === 'casio' ? '#/casio?code=' + x.code : x.kind === 'type' ? '#/practice/' + x.code + '?problemType=' + x.problemType : '#/lesson/' + x.code;
            res.appendChild(h('a', { href: href, onclick: function () { close(); inp.blur(); } }, x.tex ? App.tex(x.tex) : null, h('div', null, x.title), h('small', null, ({ lesson: 'Bài học', formula: 'Công thức', type: 'Dạng bài', casio: 'Casio' })[x.kind] + ' · ' + x.sub)));
          });
          box.appendChild(res);
        }).catch(function () { close(); });
      }, 250);
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { close(); inp.blur(); } });
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) close(); });
    box.appendChild(App.icon('search')); box.appendChild(inp); return box;
  };

  // Liên kết 'bỏ qua điều hướng' không được đổi hash (router dùng hash)
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a.skip'); if (a) { e.preventDefault(); var m = document.getElementById('main'); if (m) { m.focus(); m.scrollIntoView(); } } });

  // Bàn phím ảo: ẩn thanh điều hướng dưới khi đang nhập (tránh che nút / nhảy vị trí trên iOS)
  document.addEventListener('focusin', function (e) { var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'checkbox' && t.type !== 'file') document.body.classList.add('kb'); });
  document.addEventListener('focusout', function () { setTimeout(function () { var a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) document.body.classList.remove('kb'); }, 60); });

  // ---------- Modal ----------
  App.modal = function (title, body, buttons) {
    var prev = document.activeElement; var closed = false;
    var bg = h('div', { class: 'modal-bg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    function close() { if (closed) return; closed = true; bg.classList.add('closing'); setTimeout(function () { bg.remove(); }, 210); document.removeEventListener('keydown', onKey); if (prev && prev.focus) try { prev.focus({ preventScroll: true }); } catch (_) {} }
    function onKey(e) {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'Tab') { var f = bg.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,a[href]'); if (!f.length) return; var first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
    }
    var closeX = h('button', { class: 'modal-x', type: 'button', 'aria-label': 'Đóng hộp thoại', onclick: close }, App.icon('x'));
    var m = h('div', { class: 'modal' }, h('div', { class: 'modal-hd' }, h('h3', null, title), closeX), body, h('div', { class: 'acts' }, (buttons || []).map(function (b) { return h('button', { class: 'btn ' + (b.cls || ''), type: 'button', onclick: function () { if (b.onclick) b.onclick(close); else close(); } }, b.label); })));
    bg.appendChild(m); bg.addEventListener('mousedown', function (e) { if (e.target === bg) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bg);
    var f0 = m.querySelector('input,textarea,select') || m.querySelector('.acts .btn.pri') || m.querySelector('.acts .btn') || closeX; if (f0) f0.focus({ preventScroll: true });
    return close;
  };
  var fid = 0;
  App.field = function (label, input, hint) {
    if (input && input.tagName && !input.id) input.id = 'f' + (++fid);
    var lab = h('label', { for: input && input.id }, label);
    return h('div', { class: 'fld' }, lab, input, hint ? h('div', { class: 'small muted', style: { marginTop: '4px' } }, hint) : null);
  };
  App.btnBusy = function (btn, promiseFn) {
    var old = Array.prototype.slice.call(btn.childNodes); var w = btn.offsetWidth;
    btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.style.minWidth = w + 'px';
    App.clear(btn).appendChild(h('span', { class: 'spin', 'aria-hidden': 'true' })); btn.appendChild(document.createTextNode(' Đang xử lý…'));
    function restore() { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.style.minWidth = ''; App.clear(btn); old.forEach(function (n) { btn.appendChild(n); }); }
    return promiseFn().then(function (r) { restore(); return r; }, function (e) { restore(); throw e; });
  };

  /** Nhóm nút chọn có chỉ báo trượt. items: [[value,label],...]; onChange(value). */
  App.seg = function (items, value, onChange, label) {
    if (window.LucianUI && LucianUI.seg) return LucianUI.seg(items, value, onChange, label);
    var wrap = h('div', { class: 'seg slide scroll', role: 'group', 'aria-label': label || null }); var ind = h('span', { class: 'ind', 'aria-hidden': 'true' }); wrap.appendChild(ind); var btns = [];
    function place() { var b = btns.filter(function (x) { return x.getAttribute('aria-pressed') === 'true'; })[0]; if (!b || !b.offsetWidth) return; ind.style.width = b.offsetWidth + 'px'; ind.style.transform = 'translateX(' + b.offsetLeft + 'px)'; }
    items.forEach(function (it) {
      var b = h('button', { type: 'button', 'aria-pressed': String(it[0] === value), onclick: function () { value = it[0]; btns.forEach(function (x, i) { x.setAttribute('aria-pressed', String(items[i][0] === value)); }); place(); onChange(value); } }, it[1]);
      btns.push(b); wrap.appendChild(b);
    });
    var tries = 0; (function wait() { if (wrap.isConnected && wrap.offsetWidth) place(); else if (tries++ < 30) requestAnimationFrame(wait); })();
    window.addEventListener('resize', place); App.onLeave(function () { window.removeEventListener('resize', place); });
    return wrap;
  };
  /** So khớp không dấu, không phân biệt hoa thường. */
  App.fold = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); };
})();
