/*
 * Lucian UX/UI Prompt — Interactive Element Ports for MathTutor
 * MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
 * Elements:
 *   #447 Day–night dark mode toggle  (https://lucianlabs.dev/uxui-prompt/#447)
 *   #219 Circular-reveal dark mode   (https://lucianlabs.dev/uxui-prompt/#219)
 *   #429 Search autocomplete         (https://lucianlabs.dev/uxui-prompt/#429)
 *   #435 Toast notifications         (https://lucianlabs.dev/uxui-prompt/#435)
 *   #416 Tabs / Segmented control    (https://lucianlabs.dev/uxui-prompt/#416)
 *   #403 Email sign-in form          (https://lucianlabs.dev/uxui-prompt/#403)
 *   #404 Sign-up password strength   (https://lucianlabs.dev/uxui-prompt/#404)
 *   #401 Google sign-in button       (https://lucianlabs.dev/uxui-prompt/#401)
 *   #425 CTA card                    (https://lucianlabs.dev/uxui-prompt/#425)
 *   #440 First-run empty state       (https://lucianlabs.dev/uxui-prompt/#440)
 *   #417 Collapsible sidebar         (https://lucianlabs.dev/uxui-prompt/#417)
 *   #444 Milestone progress stepper  (https://lucianlabs.dev/uxui-prompt/#444)
 *   #032 Drag-and-drop upload        (https://lucianlabs.dev/uxui-prompt/#032)
 *   #454 Agent task steps            (https://lucianlabs.dev/uxui-prompt/#454)
 *   #041 Notched bottom tab bar      (https://lucianlabs.dev/uxui-prompt/#041)
 *   #228 Cursor-lit glowing borders  (https://lucianlabs.dev/uxui-prompt/#228)
 *   #426 Stats odometer card         (https://lucianlabs.dev/uxui-prompt/#426)
 */
(function () {
  'use strict';

  var LU = window.LucianUI = {};
  var rmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function isRM() { return !!rmQuery.matches; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // =========================================================================
  // #447 — Day–night dark mode toggle (multi-instance safe + #219 origin pass)
  // =========================================================================
  var themeEl = null;
  var themeInstances = [];

  function syncOneThemeEl(el, dark) {
    if (!el) return;
    var btn = el.querySelector('.u447-b');
    if (!btn) return;
    btn.setAttribute('aria-checked', String(dark));
    btn.setAttribute('aria-label', dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
    el.setAttribute('data-tip', dark ? 'Giao diện sáng' : 'Giao diện tối');
  }

  LU.syncThemeToggles = function () {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeInstances = themeInstances.filter(function (el) {
      return el === themeEl || el.isConnected;
    });
    themeInstances.forEach(function (el) { syncOneThemeEl(el, dark); });
  };

  LU.createThemeToggle = function () {
    var wrap = document.createElement('div');
    wrap.className = 'ux u447';
    wrap.innerHTML =
      '<button type="button" class="u447-b" role="switch" aria-checked="false" aria-label="Chế độ tối" title="Chuyển Sáng / Tối">' +
        '<svg class="u447-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' +
        '<svg class="u447-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
      '</button>';
    var btn = wrap.querySelector('.u447-b');
    btn.addEventListener('click', function () {
      if (window.App && App.toggleTheme) App.toggleTheme(btn);
    });
    themeInstances.push(wrap);
    syncOneThemeEl(wrap, document.documentElement.getAttribute('data-theme') === 'dark');
    return wrap;
  };

  LU.themeToggle = function () {
    if (!themeEl) themeEl = LU.createThemeToggle();
    LU.syncThemeToggles();
    return themeEl;
  };

  // =========================================================================
  // #429 — Search autocomplete (global Ctrl+K / ⌘K + arrow nav + gliding pill)
  // =========================================================================
  var searchEl = null;
  var searchKeyBound = false;
  var KIND_ICON = {
    lesson: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    formula: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
    type: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    casio: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01"/>',
    feature: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/>'
  };
  var KIND_LABEL = { lesson: 'Bài học', formula: 'Công thức', type: 'Dạng bài', casio: 'Casio', feature: 'Tính năng' };
  var QUICK_FEATURES = [
    { kind: 'feature', title: 'Tải đề & Đề cương của tôi · AI tạo đề mới', href: '#/materials', kw: 'tai de de cuong ma tran ai tao de moi upload kho de' },
    { kind: 'feature', title: 'Phòng Luyện Khắc Phục 10x', href: '#/remedial', kw: 'khac phuc 10x lo hong sua sai perfection' },
    { kind: 'feature', title: 'Bảng Xếp Hạng Thi Đua (3 Tab)', href: '#/leaderboards', kw: 'bang xep hang dua top diem hoan hao' },
    { kind: 'feature', title: 'Lộ Trình 6 Bậc Đặc Quyền (20%)', href: '#/roadmap', kw: 'lo trinh dac quyen 20% tier mo khoa' },
    { kind: 'feature', title: 'Trò chơi 3D (Knowledge Realm)', href: '#/world', kw: 'coi tri thuc world voxel 3d minecraft xay dung' },
    { kind: 'feature', title: 'Đề thi giữa kì lớp 12 trường THPT Nguyễn Du năm học 2026-2027', href: '#/exams', kw: 'de thi giua ki lop 12 truong thpt nguyen du nam hoc 2026 2027' },
    { kind: 'feature', title: 'Đề cương THPT Nguyễn Du (210 câu)', href: '#/exams/nguyen-du', kw: 'nguyen du de cuong 210 cau giua ki' }
  ];

  LU.searchBox = function () {
    if (searchEl) return searchEl;
    var root = document.createElement('div');
    root.className = 'ux u429 search';
    root.setAttribute('role', 'search');
    var uid = 'u429-' + Math.random().toString(36).slice(2, 7);
    var mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    root.innerHTML =
      '<div class="u429-w">' +
        '<label class="u429-f">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>' +
          '<input class="u429-in" type="search" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="' + uid + '-lb" aria-label="Tìm kiếm bài học, công thức, dạng toán" placeholder="Tìm bài, công thức…" autocomplete="off" spellcheck="false" enterkeyhint="search">' +
          '<kbd class="u429-kb" aria-hidden="true">' + (mac ? '⌘K' : 'Ctrl K') + '</kbd>' +
        '</label>' +
        '<div class="u429-dd"><i class="u429-pill" aria-hidden="true"></i><div class="u429-lb" id="' + uid + '-lb" role="listbox"></div></div>' +
      '</div>' +
      '<p class="u429-live" role="status"></p>';

    var input = root.querySelector('.u429-in');
    var pill = root.querySelector('.u429-pill');
    var lb = root.querySelector('.u429-lb');
    var dd = root.querySelector('.u429-dd');
    var live = root.querySelector('.u429-live');
    var list = [], act = -1, timer = null, seq = 0;

    function hl(str, q) {
      var s = String(str || '');
      var folded = window.App && App.fold ? App.fold(s) : s.toLowerCase();
      var fq = window.App && App.fold ? App.fold(q) : q.toLowerCase();
      var i = folded.indexOf(fq);
      if (i < 0 || !fq) return esc(s);
      return esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length));
    }
    function hrefOf(x) {
      if (x.href) return x.href;
      if (x.kind === 'casio') return '#/casio?code=' + x.code;
      if (x.kind === 'type') return '#/practice/' + x.code + '?problemType=' + x.problemType;
      return '#/lesson/' + x.code;
    }
    function setOpen(v) {
      root.classList.toggle('is-open', v);
      input.setAttribute('aria-expanded', v ? 'true' : 'false');
      if (!v) input.removeAttribute('aria-activedescendant');
    }
    function paint(jump) {
      var opts = lb.querySelectorAll('.u429-o');
      for (var i = 0; i < opts.length; i++) opts[i].setAttribute('aria-selected', i === act ? 'true' : 'false');
      if (jump) { pill.style.transition = 'none'; void pill.offsetWidth; }
      pill.style.setProperty('--py', (Math.max(0, act) * 44) + 'px');
      pill.style.setProperty('--po', act >= 0 && opts.length ? 1 : 0);
      if (jump) { void pill.offsetWidth; pill.style.transition = ''; }
      if (act >= 0 && opts[act]) input.setAttribute('aria-activedescendant', opts[act].id);
      else input.removeAttribute('aria-activedescendant');
    }
    function choose(i) {
      var x = list[i];
      if (!x) return;
      setOpen(false);
      input.blur();
      if (window.App && App.go) App.go(hrefOf(x));
      else location.hash = hrefOf(x);
    }
    function runSearch() {
      var q = input.value.trim();
      if (q.length < 2) { list = []; setOpen(false); return; }
      var my = ++seq;
      if (!window.App || !App.get) return;
      App.get('/api/search?q=' + encodeURIComponent(q)).then(function (r) {
        if (my !== seq) return;
        var fq = window.App && App.fold ? App.fold(q) : q.toLowerCase();
        var featHits = QUICK_FEATURES.filter(function (f) {
          var hay = (window.App && App.fold ? App.fold(f.title) : f.title.toLowerCase()) + ' ' + f.kw;
          return hay.indexOf(fq) >= 0;
        });
        list = featHits.concat(r && r.results ? r.results : []).slice(0, 8);
        if (!list.length) {
          lb.innerHTML = '<div class="u429-no">Không tìm thấy kết quả phù hợp.</div>';
        } else {
          lb.innerHTML = list.map(function (x, i) {
            var ic = KIND_ICON[x.kind] || KIND_ICON.lesson;
            var meta = KIND_LABEL[x.kind] || x.kind;
            return '<a class="u429-o" role="option" id="' + uid + '-o' + i + '" href="' + esc(hrefOf(x)) + '" aria-selected="false" style="--i:' + i + '">' +
              '<span class="u429-ic" aria-hidden="true"><svg viewBox="0 0 24 24">' + ic + '</svg></span>' +
              '<span class="u429-t">' + hl(x.title, q) + '</span>' +
              '<span class="u429-m">' + esc(meta) + '</span>' +
              '<span class="u429-en" aria-hidden="true">↵</span>' +
            '</a>';
          }).join('');
        }
        var was = root.classList.contains('is-open');
        setOpen(true);
        if (!was) {
          var ch = lb.children;
          for (var j = 0; j < ch.length; j++) { ch[j].style.animation = 'none'; void ch[j].offsetWidth; ch[j].style.animation = ''; }
        }
        act = list.length ? 0 : -1;
        paint(true);
        live.textContent = list.length ? ('Tìm thấy ' + list.length + ' kết quả') : 'Không có kết quả';
      }).catch(function () { setOpen(false); });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      if (input.value.trim().length < 2) { list = []; setOpen(false); return; }
      timer = setTimeout(runSearch, 200);
    });
    input.addEventListener('click', function () {
      if (!root.classList.contains('is-open') && input.value.trim().length >= 2) runSearch();
    });
    input.addEventListener('keydown', function (e) {
      var open = root.classList.contains('is-open');
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
        e.preventDefault();
        if (!open) { runSearch(); return; }
        act = (act + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
        paint(false);
        var opt = lb.children[act];
        if (opt && opt.scrollIntoView) opt.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && open && act >= 0) {
        e.preventDefault();
        choose(act);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        input.blur();
      }
    });
    dd.addEventListener('mousedown', function (e) { e.preventDefault(); });
    lb.addEventListener('pointermove', function (e) {
      var o = e.target.closest('.u429-o');
      if (!o) return;
      var i = Array.prototype.indexOf.call(lb.children, o);
      if (i !== act && i >= 0) { act = i; paint(false); }
    });
    lb.addEventListener('click', function (e) {
      var o = e.target.closest('.u429-o');
      if (!o) return;
      e.preventDefault();
      choose(Array.prototype.indexOf.call(lb.children, o));
    });
    root.addEventListener('focusout', function (e) {
      if (!e.relatedTarget || !root.contains(e.relatedTarget)) setOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (!root.contains(e.target)) setOpen(false);
    });

    if (!searchKeyBound) {
      searchKeyBound = true;
      document.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
          if (!searchEl || !searchEl.isConnected) return;
          e.preventDefault();
          var inp = searchEl.querySelector('.u429-in');
          if (inp) { inp.focus({ preventScroll: true }); inp.select(); }
        }
      });
    }

    searchEl = root;
    return root;
  };

  // =========================================================================
  // #435 — Toast notifications (stacking deck, fan-out on hover, swipe)
  // =========================================================================
  var toastState = null;
  function ensureToastRegion() {
    var host = document.getElementById('toasts');
    if (!host) return null;
    if (toastState && toastState.host === host && toastState.rg.isConnected) return toastState;
    host.classList.add('ux', 'u435');
    host.innerHTML = '';
    var rg = document.createElement('section');
    rg.className = 'u435-rg';
    rg.setAttribute('aria-label', 'Thông báo');
    host.appendChild(rg);

    var st = { host: host, rg: rg, toasts: [], open: false, paused: false, leaveT: 0 };
    var GAP = 8, MAX = 3;

    st.layout = function () {
      var live = st.toasts.filter(function (t) { return !t.gone; });
      var n = live.length, ySum = 0;
      for (var k = n - 1; k >= 0; k--) {
        var t = live[k];
        var i = n - 1 - k;
        var h = Math.max(56, t.el.offsetHeight || 56);
        var y = st.open ? -ySum : -i * 11;
        var s = st.open ? 1 : Math.max(0.84, 1 - i * 0.055);
        t.el.style.setProperty('--y', y + 'px');
        t.el.style.setProperty('--s', s.toFixed(3));
        t.el.style.setProperty('--o', i < MAX ? 1 : 0);
        t.el.style.zIndex = String(20 - i);
        t.el.classList.toggle('is-back', !st.open && i > 0);
        ySum += h + GAP;
      }
      rg.style.height = n ? (st.open ? Math.max(76, ySum) : 76) + 'px' : '0px';
    };

    st.timer = function (t) {
      clearTimeout(t.tm);
      t.t0 = Date.now();
      if (!st.paused) t.tm = setTimeout(function () { if (rg.isConnected) st.dismiss(t); }, t.left);
    };

    st.dismiss = function (t, dir, quiet) {
      if (t.gone) return;
      t.gone = true;
      clearTimeout(t.tm);
      var el = t.el;
      el.style.pointerEvents = 'none';
      var done = function () {
        el.remove();
        var idx = st.toasts.indexOf(t);
        if (idx >= 0) st.toasts.splice(idx, 1);
        st.layout();
      };
      st.layout();
      if (isRM() || !el.animate) { done(); return; }
      var y = el.style.getPropertyValue('--y') || '0px';
      var s = parseFloat(el.style.getPropertyValue('--s') || '1') || 1;
      if (dir) {
        var v = Math.max(1.2, Math.abs(t.v || 0)), dist = 380, dur = Math.max(160, Math.min(320, dist / v));
        el.classList.add('is-drag');
        el.animate([
          { transform: 'translate3d(' + (t.dx || 0) + 'px,' + y + ',0) scale(' + s + ')', opacity: 1 },
          { transform: 'translate3d(' + (dir * dist) + 'px,' + y + ',0) scale(' + s + ') rotate(' + (dir * 6) + 'deg)', opacity: 0 }
        ], { duration: dur, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = done;
      } else {
        el.animate([
          { opacity: quiet ? 0 : 1 },
          { transform: 'translate3d(0,calc(' + y + ' + 14px),0) scale(' + (s * 0.94) + ')', opacity: 0 }
        ], { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).onfinish = done;
      }
    };

    st.swipe = function (t) {
      var el = t.el, on = false, x0 = 0, last = [];
      el.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || e.target.closest('button') || t.gone) return;
        on = true; x0 = e.clientX; t.dx = 0; t.v = 0; last = [[e.clientX, e.timeStamp]];
        el.classList.add('is-drag');
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      });
      el.addEventListener('pointermove', function (e) {
        if (!on) return;
        t.dx = e.clientX - x0;
        last.push([e.clientX, e.timeStamp]);
        if (last.length > 5) last.shift();
        el.style.setProperty('--x', t.dx.toFixed(1) + 'px');
        el.style.opacity = String(Math.max(0.35, 1 - Math.abs(t.dx) / 320));
      });
      var end = function () {
        if (!on) return;
        on = false;
        var a = last[0], b = last[last.length - 1];
        t.v = b && a && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
        el.style.opacity = '';
        if (Math.abs(t.dx) > 80 || Math.abs(t.v) > 0.6) {
          st.dismiss(t, (Math.abs(t.v) > 0.6 ? t.v : t.dx) > 0 ? 1 : -1);
          return;
        }
        el.classList.remove('is-drag');
        el.style.setProperty('--x', '0px');
        t.dx = 0;
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    };

    function setOpen(v) {
      if (st.open === v) return;
      st.open = v;
      st.paused = v;
      rg.classList.toggle('is-paused', v);
      st.toasts.forEach(function (t) {
        if (t.gone) return;
        if (v) { clearTimeout(t.tm); t.left = Math.max(600, t.left - (Date.now() - t.t0)); }
        else st.timer(t);
      });
      st.layout();
    }

    rg.addEventListener('pointerenter', function () { clearTimeout(st.leaveT); setOpen(true); });
    rg.addEventListener('pointerleave', function () {
      clearTimeout(st.leaveT);
      st.leaveT = setTimeout(function () { if (!rg.contains(document.activeElement)) setOpen(false); }, 140);
    });
    rg.addEventListener('focusin', function () { setOpen(true); });
    rg.addEventListener('focusout', function (e) { if (!rg.contains(e.relatedTarget)) setOpen(false); });
    rg.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var el = e.target.closest('.u435-t');
      var t = st.toasts.filter(function (x) { return x.el === el; })[0];
      if (t && !t.gone) { e.preventDefault(); e.stopPropagation(); st.dismiss(t); }
    });

    toastState = st;
    return st;
  }

  LU.toast = function (msg, kind) {
    var st = ensureToastRegion();
    if (!st) return;
    var isErr = kind === 'err', isOk = kind === 'ok';
    var life = isErr ? 6500 : 3800;
    var iconPath = isErr
      ? '<path d="M12 8v5M12 16.5h.01"/>'
      : isOk
        ? '<path d="m6 12.5 4 4 8-9"/>'
        : '<path d="M12 16v-4M12 8h.01"/>';

    var el = document.createElement('div');
    el.className = 'u435-t ' + (isErr ? 'is-err' : isOk ? 'is-ok' : 'is-info');
    el.setAttribute('role', isErr ? 'alert' : 'status');
    el.innerHTML =
      '<span class="u435-ic" aria-hidden="true"><span class="ok"><svg viewBox="0 0 24 24">' + iconPath + '</svg></span></span>' +
      '<span class="u435-tx"></span>' +
      '<button type="button" class="u435-x" aria-label="Đóng thông báo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      '<span class="u435-pb" aria-hidden="true"><i style="animation-duration:' + life + 'ms"></i></span>';
    el.querySelector('.u435-tx').textContent = String(msg == null ? '' : msg);

    var t = { el: el, left: life };
    el.querySelector('.u435-x').addEventListener('click', function () { st.dismiss(t); });
    st.swipe(t);
    st.toasts.push(t);

    if (!isRM()) {
      el.classList.add('is-in');
      el.style.setProperty('--y', '84px');
      el.style.setProperty('--s', '.9');
      el.style.setProperty('--o', '0');
      el.style.transition = 'none';
      st.rg.appendChild(el);
      void el.offsetWidth;
      el.style.transition = '';
    } else {
      st.rg.appendChild(el);
    }

    st.timer(t);
    var live = st.toasts.filter(function (x) { return !x.gone; });
    if (live.length > 3) st.dismiss(live[0], 0, true);
    st.layout();
  };

  // =========================================================================
  // #416 — Spring segmented tabs (overflow-x safe thumb + auto-scroll active tab)
  // =========================================================================
  LU.seg = function (items, value, onChange, label) {
    var tl = document.createElement('div');
    tl.className = 'ux u416-tl seg slide scroll';
    tl.setAttribute('role', 'group');
    if (label) tl.setAttribute('aria-label', label);

    var th = document.createElement('span');
    th.className = 'u416-th';
    th.setAttribute('aria-hidden', 'true');
    tl.appendChild(th);

    var btns = [];
    var cur = 0;
    var segRo = null;

    function scrollActiveIntoStrip(b, instant) {
      if (!b || !tl.clientWidth || tl.scrollWidth <= tl.clientWidth + 2) return;
      var targetLeft = Math.max(0, Math.min(
        tl.scrollWidth - tl.clientWidth,
        b.offsetLeft - (tl.clientWidth - b.offsetWidth) / 2
      ));
      try {
        tl.scrollTo({ left: targetLeft, behavior: (instant || isRM()) ? 'auto' : 'smooth' });
      } catch (_) {
        tl.scrollLeft = targetLeft;
      }
    }

    function place(idx, instant) {
      var b = btns[idx];
      if (!b || !b.offsetWidth) return;
      if (instant) { th.style.transition = 'none'; }
      th.style.setProperty('--x', b.offsetLeft + 'px');
      th.style.setProperty('--w', b.offsetWidth + 'px');
      if (instant) { void th.offsetWidth; th.style.transition = ''; }
    }

    function select(idx, focus) {
      if (idx < 0 || idx >= btns.length) return;
      cur = idx;
      value = items[idx][0];
      btns.forEach(function (x, k) {
        x.setAttribute('aria-pressed', String(k === idx));
      });
      place(idx, false);
      scrollActiveIntoStrip(btns[idx], false);
      if (focus) btns[idx].focus({ preventScroll: true });
      if (onChange) onChange(value);
    }

    items.forEach(function (it, idx) {
      if (it[0] === value) cur = idx;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'u416-tab';
      b.setAttribute('aria-pressed', String(it[0] === value));
      b.textContent = it[1];
      b.addEventListener('click', function () { select(idx, false); });
      btns.push(b);
      tl.appendChild(b);
    });

    tl.addEventListener('keydown', function (e) {
      var n = btns.length;
      var to = e.key === 'ArrowRight' ? cur + 1 : e.key === 'ArrowLeft' ? cur - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
      if (to === null) return;
      e.preventDefault();
      select((to + n) % n, true);
    });

    var tries = 0;
    (function wait() {
      if (tl.isConnected && tl.offsetWidth) {
        place(cur, true);
        scrollActiveIntoStrip(btns[cur], true);
      } else if (tries++ < 40) requestAnimationFrame(wait);
    })();

    if (typeof ResizeObserver === 'function') {
      segRo = new ResizeObserver(function () {
        if (!tl.isConnected) { segRo.disconnect(); return; }
        place(cur, true);
      });
      segRo.observe(tl);
      btns.forEach(function (b) { segRo.observe(b); });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (tl.isConnected) place(cur, true);
      }).catch(function () {});
    }

    var onResize = function () { place(cur, true); };
    window.addEventListener('resize', onResize);
    if (window.App && App.onLeave) {
      App.onLeave(function () {
        window.removeEventListener('resize', onResize);
        if (segRo) { segRo.disconnect(); segRo = null; }
      });
    }
    return tl;
  };

  // =========================================================================
  // #440 — First-run empty state (with contextual App.icon badge)
  // =========================================================================
  LU.empty = function (icon, title, text, action) {
    var root = document.createElement('div');
    root.className = 'ux u440 empty';
    root.innerHTML =
      '<div class="u440-ill" aria-hidden="true">' +
        '<svg class="u440-il" viewBox="0 0 160 120">' +
          '<ellipse class="sh" cx="80" cy="116" rx="50" ry="5"/>' +
          '<g class="fol">' +
            '<path class="bk" d="M28 34a8 8 0 0 1 8-8h22a6 6 0 0 1 4.6 2.2l4.6 5.8H124a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8z"/>' +
            '<g class="doc" style="opacity:.92;transform:translateY(-2px)"><rect class="p" x="50" y="28" width="60" height="54" rx="6"/><rect class="hd" x="57" y="35" width="20" height="5" rx="2.5"/><rect class="ln" x="57" y="45" width="44" height="3.5" rx="1.75"/><rect class="ln" x="57" y="53" width="34" height="3.5" rx="1.75"/></g>' +
            '<path class="fr" d="M22 56a8 8 0 0 1 8-8h100a8 8 0 0 1 8 8.6l-4.4 44a8 8 0 0 1-8 7.4H34.4a8 8 0 0 1-8-7.4z"/>' +
            '<path class="fh" d="M30 48h100a8 8 0 0 1 8 8.6l-.3 3H22.1l-.1-3.6A8 8 0 0 1 30 48z"/>' +
          '</g>' +
        '</svg>' +
      '</div>';
    if (icon && window.App && App.icon) {
      var badge = document.createElement('span');
      badge.className = 'u440-badge';
      badge.appendChild(App.icon(icon));
      root.querySelector('.u440-ill').appendChild(badge);
    }
    var h3 = document.createElement('h3');
    h3.textContent = title || '';
    root.appendChild(h3);
    if (text) {
      var p = document.createElement('p');
      p.textContent = text;
      root.appendChild(p);
    }
    if (action) root.appendChild(action);
    return root;
  };

  // =========================================================================
  // #425 — CTA Hero Card (pointer-following glow)
  // =========================================================================
  LU.attachHero = function (cd) {
    if (!cd || isRM()) return;
    cd.addEventListener('pointermove', function (e) {
      var r = cd.getBoundingClientRect();
      if (!r.width || !r.height) return;
      cd.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      cd.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    });
  };

  // =========================================================================
  // #417 — Collapsible sidebar (gliding active pill + floating edge toggle)
  // =========================================================================
  var lastSbY = null;
  LU.enhanceSidebar = function (sb, onToggle) {
    if (!sb) return;
    sb.classList.add('ux', 'u417');
    var nav = sb.querySelector('nav');
    if (nav) {
      var pl = document.createElement('span');
      pl.className = 'u417-pl';
      pl.setAttribute('aria-hidden', 'true');
      nav.insertBefore(pl, nav.firstChild);

      var links = Array.prototype.slice.call(nav.querySelectorAll('a'));
      var active = nav.querySelector('a.on');
      if (active && active.offsetHeight > 0) {
        var navRect = nav.getBoundingClientRect();
        var actRect = active.getBoundingClientRect();
        var targetY = Math.round(actRect.top - navRect.top + nav.scrollTop);
        if (lastSbY !== null && lastSbY !== targetY && !isRM()) {
          pl.style.transition = 'none';
          pl.style.setProperty('--py', lastSbY + 'px');
          pl.style.setProperty('--po', '1');
          void pl.offsetWidth;
          pl.style.transition = '';
          requestAnimationFrame(function () {
            pl.style.setProperty('--py', targetY + 'px');
          });
        } else {
          pl.style.transition = 'none';
          pl.style.setProperty('--py', targetY + 'px');
          pl.style.setProperty('--po', '1');
          void pl.offsetWidth;
          pl.style.transition = '';
        }
        lastSbY = targetY;
      }

      links.forEach(function (a, i) {
        a.addEventListener('keydown', function (e) {
          var to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : null;
          if (to === null || !links[to]) return;
          e.preventDefault();
          links[to].focus();
        });
      });
    }

    var collapsed = document.body.classList.contains('sbc');
    var tg = document.createElement('button');
    tg.type = 'button';
    tg.className = 'u417-tg';
    tg.setAttribute('aria-expanded', String(!collapsed));
    tg.setAttribute('aria-controls', 'sb');
    tg.setAttribute('aria-label', collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên');
    tg.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>';
    tg.addEventListener('click', function () { if (onToggle) onToggle(); });
    sb.appendChild(tg);
  };

  // =========================================================================
  // #403 + #404 — Floating-label auth form + password strength meter
  // =========================================================================
  var EYE_SVG =
    '<svg viewBox="0 0 20 20" aria-hidden="true">' +
      '<g class="lid"><path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z"/><circle cx="10" cy="10" r="2.4"/></g>' +
      '<g class="lash"><path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6"/></g>' +
    '</svg>';

  LU.authForm = function (title, fields, submitLabel, onSubmit, footer, sub) {
    var h = App.h;
    var inputs = {}, wraps = {}, errs = {};
    var form = h('form', { class: 'u403-form', novalidate: true, 'aria-label': title });

    fields.forEach(function (f, i) {
      var id = 'af-' + f.name;
      var inp = h('input', {
        id: id,
        name: f.name,
        type: f.type,
        class: 'u403-in',
        autocomplete: f.ac || 'off',
        required: true,
        'aria-required': 'true',
        'aria-describedby': id + '-e',
        autocapitalize: f.type === 'email' ? 'off' : null,
        autocorrect: f.type === 'email' ? 'off' : null,
        inputmode: f.type === 'email' ? 'email' : null,
        spellcheck: f.type === 'email' ? 'false' : null,
        enterkeyhint: i === fields.length - 1 ? 'go' : 'next'
      });
      var lab = h('label', { for: id }, f.label);
      var box = h('div', { class: 'u403-f' + (f.type === 'password' ? ' u403-pw' : '') }, inp, lab);

      if (f.type === 'password') {
        var eye = h('button', {
          type: 'button',
          class: 'u403-eye',
          'aria-label': 'Hiện mật khẩu',
          'aria-pressed': 'false',
          html: EYE_SVG,
          onclick: function () {
            var show = eye.getAttribute('aria-pressed') !== 'true';
            eye.setAttribute('aria-pressed', String(show));
            eye.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
            inp.type = show ? 'text' : 'password';
          }
        });
        box.appendChild(eye);
      }

      var e = h('div', { class: 'err', id: id + '-e', hidden: true });
      var fld = h('div', { class: 'fld' }, box, e);

      // #404 Password strength meter for new-password (register / reset)
      if (f.type === 'password' && /register|new-password/.test(f.ac || '')) {
        var meterWrap = document.createElement('div');
        meterWrap.className = 'u404-wrap';
        meterWrap.innerHTML =
          '<div class="u404-st"><div class="u404-bars" role="meter" aria-label="Độ mạnh mật khẩu" aria-valuemin="0" aria-valuemax="4" aria-valuenow="0"><i></i><i></i><i></i><i></i></div><em></em></div>' +
          '<ul class="u404-rules">' +
            '<li><svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8"/><path d="M5.6 9.3l2.3 2.3 4.6-4.8"/></svg><span>Ít nhất 8 ký tự</span></li>' +
            '<li><svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8"/><path d="M5.6 9.3l2.3 2.3 4.6-4.8"/></svg><span>Có ít nhất một chữ cái</span></li>' +
            '<li><svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8"/><path d="M5.6 9.3l2.3 2.3 4.6-4.8"/></svg><span>Có ít nhất một chữ số</span></li>' +
          '</ul>';
        var bars = Array.prototype.slice.call(meterWrap.querySelectorAll('.u404-bars i'));
        var meter = meterWrap.querySelector('.u404-bars');
        var lvlEl = meterWrap.querySelector('.u404-st em');
        var ruleEls = Array.prototype.slice.call(meterWrap.querySelectorAll('.u404-rules li'));
        var LV = ['', 'Yếu', 'Trung bình', 'Mạnh', 'Rất mạnh'];
        var CHECK = [
          function (v) { return v.length >= 8; },
          function (v) { return /[A-Za-z]/.test(v); },
          function (v) { return /\d/.test(v); }
        ];
        var syncPw = function () {
          var v = inp.value || '';
          var c0 = CHECK[0](v), c1 = CHECK[1](v), c2 = CHECK[2](v);
          var lv = !v ? 0 : Math.max(1, (c0 ? 1 : 0) + (c1 ? 1 : 0) + (c2 ? 1 : 0) + ((v.length >= 12 || /[^A-Za-z0-9\s]/.test(v)) ? 1 : 0));
          meterWrap.setAttribute('data-lv', String(lv));
          bars.forEach(function (b, k) { b.classList.toggle('is-on', k < lv); });
          meter.setAttribute('aria-valuenow', String(lv));
          meter.setAttribute('aria-valuetext', LV[lv]);
          lvlEl.textContent = LV[lv];
          [c0, c1, c2].forEach(function (ok, k) { ruleEls[k].classList.toggle('is-ok', ok); });
        };
        inp.addEventListener('input', syncPw);
        fld.appendChild(meterWrap);
      }

      form.appendChild(fld);
      inputs[f.name] = inp;
      wraps[f.name] = box;
      errs[f.name] = e;

      function syncUp() {
        box.classList.toggle('is-up', box.classList.contains('is-f') || !!inp.value);
      }
      inp.addEventListener('focus', function () { box.classList.add('is-f'); syncUp(); });
      inp.addEventListener('blur', function () { box.classList.remove('is-f'); syncUp(); if (inp.value) check(f.name, false); });
      inp.addEventListener('input', function () {
        if (box.classList.contains('is-err') || inp.getAttribute('aria-invalid') === 'true') check(f.name, false);
        syncUp();
      });
      // Handle browser autofill
      setTimeout(syncUp, 120);
    });

    function check(name, shake) {
      var inp = inputs[name], box = wraps[name], e = errs[name], v = inp.value.trim(), msg = '';
      if (!v) msg = 'Vui lòng nhập thông tin này.';
      else if (inp.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'Email chưa đúng định dạng.';
      else if (name === 'password' && /register|new-password/.test(inp.autocomplete) && (v.length < 8 || !/[A-Za-z]/.test(v) || !/\d/.test(v))) {
        msg = 'Mật khẩu cần ít nhất 8 ký tự, gồm chữ và số.';
      }
      inp.setAttribute('aria-invalid', msg ? 'true' : 'false');
      box.classList.toggle('is-err', !!msg);
      if (msg && shake) {
        box.classList.remove('is-shake');
        void box.offsetWidth;
        box.classList.add('is-shake');
      }
      e.hidden = !msg;
      App.clear(e);
      if (msg) { e.appendChild(App.icon('alert')); e.appendChild(document.createTextNode(msg)); }
      return !msg;
    }

    var err = h('div', { class: 'alert bad', role: 'alert', hidden: true });
    form.appendChild(err);

    var go = document.createElement('button');
    go.type = 'submit';
    go.className = 'u403-go';
    go.innerHTML = '<span>' + esc(submitLabel) + '</span><i aria-hidden="true"></i><svg viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 11.5l4 4L17 7.5"/></svg>';
    form.appendChild(go);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (go.classList.contains('is-busy')) return;
      err.hidden = true;
      var ok = true, firstBad = null;
      Object.keys(inputs).forEach(function (k) {
        if (!check(k, true)) { ok = false; if (!firstBad) firstBad = inputs[k]; }
      });
      if (!ok) { firstBad.focus(); return; }
      var vals = {};
      Object.keys(inputs).forEach(function (k) { vals[k] = inputs[k].value; });
      go.classList.add('is-busy');
      go.setAttribute('aria-busy', 'true');
      Promise.resolve().then(function () { return onSubmit(vals); }).then(function () {
        go.classList.remove('is-busy');
        go.removeAttribute('aria-busy');
        go.classList.add('is-ok');
        setTimeout(function () { if (go.isConnected) go.classList.remove('is-ok'); }, isRM() ? 400 : 1200);
      }).catch(function (er) {
        go.classList.remove('is-busy');
        go.removeAttribute('aria-busy');
        err.textContent = (er && er.message) || String(er);
        err.hidden = false;
        var pwBox = wraps.password || wraps.email;
        if (pwBox) { pwBox.classList.remove('is-shake'); void pwBox.offsetWidth; pwBox.classList.add('is-shake'); }
      });
    });

    var idHead = h('div', { class: 'sc-student-id-head', 'aria-hidden': 'true' },
      h('span', null, 'Thẻ Học Sinh · Khối THPT'),
      h('span', null, 'TOÁN 10·11·12')
    );

    return h('div', { class: 'auth ux u403' },
      h('div', { class: 'brand' }, h('a', { class: 'logo', href: '#/' }, h('b', { class: 'logo-avt' }, h('img', { src: 'avt.png?v=2', alt: '', width: 34, height: 34 })), h('span', { style: { display: 'inline' } }, 'MathTutor'))),
      h('h1', null, title),
      sub ? h('p', { class: 'sub' }, sub) : null,
      h('div', { class: 'card' }, idHead, form),
      footer ? h('div', { class: 'links small' }, footer) : null
    );
  };

  // =========================================================================
  // #401 — Official Google sign-in button (theme-adaptive + 4-color arc)
  // =========================================================================
  LU.googleBtn = function (onClick) {
    var root = document.createElement('div');
    root.className = 'ux u401';
    root.innerHTML =
      '<button type="button" class="u401-b">' +
        '<span class="u401-ic" aria-hidden="true">' +
          '<svg class="u401-g" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>' +
          '<svg class="u401-arc" viewBox="0 0 20 20"><g><circle cx="10" cy="10" r="8" stroke="#EA4335" stroke-dashoffset="0"/><circle cx="10" cy="10" r="8" stroke="#4285F4" stroke-dashoffset="-12.57"/><circle cx="10" cy="10" r="8" stroke="#34A853" stroke-dashoffset="-25.13"/><circle cx="10" cy="10" r="8" stroke="#FBBC05" stroke-dashoffset="-37.7"/></g></svg>' +
          '<svg class="u401-ck" viewBox="0 0 20 20"><path d="M4.8 10.4l3.4 3.4 7-7.4"/></svg>' +
        '</span>' +
        '<span class="u401-lb"><span class="s0">Tiếp tục với Google</span><span class="s1" aria-hidden="true">Đang kết nối…</span><span class="s2" aria-hidden="true">Đã đăng nhập</span></span>' +
      '</button>';

    var b = root.querySelector('.u401-b');
    var lb = root.querySelector('.u401-lb');
    var sp = lb.querySelectorAll('span');
    function fit(k) { var w = sp[k] && sp[k].offsetWidth; lb.style.width = w ? w + 'px' : ''; }

    b.addEventListener('click', function () {
      if (b.classList.contains('is-busy') || b.classList.contains('is-ok')) return;
      var p = onClick && onClick();
      if (!p || typeof p.then !== 'function') return;
      fit(0); void lb.offsetWidth;
      b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); fit(1);
      p.then(function () {
        b.classList.remove('is-busy'); b.removeAttribute('aria-busy');
        b.classList.add('is-ok'); fit(2);
        setTimeout(function () {
          if (!root.isConnected) return;
          b.classList.remove('is-ok'); fit(0);
          setTimeout(function () { if (!b.classList.contains('is-busy')) lb.style.width = ''; }, 500);
        }, isRM() ? 400 : 1000);
      }).catch(function () {
        b.classList.remove('is-busy'); b.removeAttribute('aria-busy');
        fit(0);
        setTimeout(function () { if (!b.classList.contains('is-busy')) lb.style.width = ''; }, 300);
      });
    });
    return root;
  };

  // =========================================================================
  // #444 — Milestone progress stepper (https://lucianlabs.dev/uxui-prompt/#444)
  // Adapted for 6-Tier 20% Privilege Milestones with responsive 100% max-width
  // =========================================================================
  LU.milestoneStepper = function (steps, currentIdx, onSelect) {
    var root = document.createElement('div');
    root.className = 'ux u444';
    root.innerHTML = '<ol class="u444-st" aria-label="Cột mốc đặc quyền 20%"></ol><p class="u444-live" role="status"></p>';
    var st = root.querySelector('.u444-st');
    var live = root.querySelector('.u444-live');
    var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4 4 9-9.5"/></svg>';
    var nSteps = steps.length || 1;

    steps.forEach(function (s, i) {
      if (i > 0) {
        var ln = document.createElement('li');
        ln.className = 'u444-ln';
        ln.setAttribute('aria-hidden', 'true');
        ln.style.left = 'calc(' + ((i - 0.5) * (100 / nSteps)).toFixed(3) + '% + 18px)';
        ln.style.width = 'calc(' + (100 / nSteps).toFixed(3) + '% - 36px)';
        ln.innerHTML = '<i></i>';
        st.appendChild(ln);
      }
      var li = document.createElement('li');
      li.className = 'u444-s';
      li.innerHTML = '<button type="button" class="u444-dot"><b>' + (i) + '</b>' + CHECK + '</button><span aria-hidden="true"></span>';
      li.querySelector('span').textContent = s.label || String(s);
      if (s.title) li.querySelector('button').title = s.title;
      st.appendChild(li);
    });

    var S = st.querySelectorAll('.u444-s');
    var L = st.querySelectorAll('.u444-ln');
    var D = st.querySelectorAll('.u444-dot');
    var cur = Math.max(0, Math.min(nSteps - 1, Number(currentIdx) || 0));

    function go(n, focus, notify) {
      var from = cur;
      var step = isRM() ? 0 : 0.22;
      cur = n;
      for (var k = 0; k < L.length; k++) {
        var on = k < cur;
        var dl = on && k >= from ? (k - from) * step : !on && k < from ? (from - 1 - k) * step * 0.6 : 0;
        L[k].style.setProperty('--d', dl + 's');
        L[k].classList.toggle('is-on', on);
      }
      for (var j = 0; j < S.length; j++) {
        var done = j < cur;
        var isCur = j === cur;
        var ds = done && j >= from ? (j - from) * step + step : 0;
        var title = (steps[j] && (steps[j].title || steps[j].label)) || ('Bậc ' + j);
        S[j].style.setProperty('--d', ds + 's');
        D[j].style.setProperty('--d', ds + 's');
        S[j].classList.toggle('is-done', done);
        S[j].classList.toggle('is-cur', isCur);
        D[j].setAttribute('aria-label', title + (done ? ', đã mở khóa' : isCur ? ', bậc hiện tại' : ', chưa mở khóa'));
        D[j].tabIndex = isCur ? 0 : -1;
        if (isCur) S[j].setAttribute('aria-current', 'step');
        else S[j].removeAttribute('aria-current');
      }
      live.textContent = (steps[cur] && (steps[cur].title || steps[cur].label)) || '';
      if (focus && D[cur]) D[cur].focus({ preventScroll: true });
      if (notify && typeof onSelect === 'function') onSelect(cur);
    }

    for (var idx = 0; idx < D.length; idx++) {
      (function (i) {
        D[i].addEventListener('click', function () {
          go(i, false, true);
        });
      })(idx);
    }

    st.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      var next = Math.max(0, Math.min(nSteps - 1, cur + d));
      if (next !== cur) go(next, true, true);
    });

    go(cur, false, false);
    return root;
  };

  // =========================================================================
  // #032 — Drag-and-drop upload (https://lucianlabs.dev/uxui-prompt/#032)
  // Adapted to real file extraction/parsing callbacks + responsive layout
  // =========================================================================
  LU.dropzone032 = function (opts) {
    opts = opts || {};
    var root = document.createElement('div');
    root.className = 'ux u032';
    var titlePrefix = opts.titlePrefix || 'Kéo thả tệp vào đây hoặc ';
    var titleAction = opts.titleAction || 'chọn tệp từ máy';
    var subtitle = opts.subtitle || 'Hỗ trợ .pdf, .docx, .txt, .json hoặc ảnh chụp (.png, .jpg) · tối đa 15 MB';
    var accept = opts.accept || '.pdf,.docx,.txt,.md,.json,.csv,.tex,.png,.jpg,.jpeg,.webp';

    root.innerHTML =
      '<button class="u032-zone" type="button">' +
        '<svg class="u032-dash" aria-hidden="true"><rect width="100%" height="100%" rx="21"/></svg>' +
        '<span class="u032-orb" aria-hidden="true"><svg viewBox="0 0 28 28"><path d="M8.5 20.5H7a5 5 0 0 1-.6-10 7 7 0 0 1 13.4-1.6A5.5 5.5 0 0 1 21 20.5h-1.5M14 13v10M10.5 16.5L14 13l3.5 3.5"/></svg></span>' +
        '<b>' + esc(titlePrefix) + '<em>' + esc(titleAction) + '</em></b>' +
        '<small>' + esc(subtitle) + '</small>' +
      '</button>' +
      '<input class="u032-file" type="file" accept="' + esc(accept) + '"' + (opts.multiple ? ' multiple' : '') + ' tabindex="-1" aria-hidden="true">' +
      '<ul class="u032-list" aria-live="polite"></ul>';

    var zone = root.querySelector('.u032-zone');
    var pick = root.querySelector('.u032-file');
    var list = root.querySelector('.u032-list');
    var TYPE = { pdf: '#D93848', png: '#2563EB', jpg: '#0D8A6A', jpeg: '#0D8A6A', docx: '#2550D6', json: '#C96A10', txt: '#4B5565', md: '#4B5565' };

    function fmtSize(b) {
      return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 1024) / 1024)) + ' KB';
    }

    function handleOneFile(file) {
      if (!file) return;
      var ext = (file.name.split('.').pop() || '').toLowerCase();
      var li = document.createElement('li');
      li.className = 'u032-row';
      li.innerHTML =
        '<span class="u032-ic" style="--c:' + (TYPE[ext] || '#5E6778') + '" aria-hidden="true">' + esc(ext.slice(0, 4).toUpperCase() || 'TỆP') + '</span>' +
        '<span class="u032-meta"><b></b><small></small></span>' +
        '<span class="u032-st"><span class="u032-spin" aria-hidden="true"></span></span>' +
        '<span class="u032-bar" aria-hidden="true"></span>';
      li.querySelector('b').textContent = file.name;
      var sm = li.querySelector('small');
      sm.textContent = fmtSize(file.size) + ' · Đang đọc nội dung…';
      li.style.setProperty('--p', '0.35');
      list.insertBefore(li, list.firstChild);
      while (list.children.length > 3) list.lastElementChild.remove();

      function runRead() {
        li.className = 'u032-row';
        var oldRetry = li.querySelector('.u032-retry');
        if (oldRetry) oldRetry.outerHTML = '<span class="u032-st"><span class="u032-spin" aria-hidden="true"></span></span>';
        li.style.setProperty('--p', '0.55');
        sm.textContent = fmtSize(file.size) + ' · Đang trích xuất câu hỏi & KaTeX…';

        Promise.resolve()
          .then(function () { return opts.onFile ? opts.onFile(file) : null; })
          .then(function (summaryNote) {
            li.style.setProperty('--p', '1');
            li.classList.add('done');
            sm.textContent = fmtSize(file.size) + ' · ' + (summaryNote || 'Đã nạp thành công');
            var stEl = li.querySelector('.u032-st');
            if (stEl) stEl.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.4"/></svg>';
          })
          .catch(function (err) {
            li.classList.add('fail');
            sm.textContent = (err && err.message) || 'Không đọc được tệp';
            var stEl = li.querySelector('.u032-st');
            if (stEl) {
              stEl.outerHTML = '<button class="u032-retry" type="button">Thử lại</button>';
              var rb = li.querySelector('.u032-retry');
              if (rb) rb.addEventListener('click', runRead);
            }
          });
      }
      runRead();
    }

    zone.addEventListener('click', function () { pick.click(); });
    pick.addEventListener('change', function () {
      Array.prototype.forEach.call(pick.files || [], handleOneFile);
      pick.value = '';
    });
    var depth = 0;
    zone.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; root.classList.add('is-over'); });
    zone.addEventListener('dragover', function (e) { e.preventDefault(); });
    zone.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; root.classList.remove('is-over'); } });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      depth = 0;
      root.classList.remove('is-over');
      if (e.dataTransfer && e.dataTransfer.files) {
        Array.prototype.forEach.call(e.dataTransfer.files, handleOneFile);
      }
    });

    return { el: root, input: pick, handleFile: handleOneFile };
  };

  // =========================================================================
  // #454 — Agent task steps (https://lucianlabs.dev/uxui-prompt/#454)
  // Adapted for live AI Exam Generation + KaTeX Validation progress
  // =========================================================================
  LU.agentSteps454 = function (opts) {
    opts = opts || {};
    var stepLabels = opts.steps || [
      'Phân tích đề cương & ma trận đặc tả',
      'AI biên soạn câu hỏi & lời giải tiếng Việt',
      'Kiểm tra cú pháp KaTeX & cấu trúc THPT 2025',
      'Lưu vào Kho đề Firebase'
    ];
    var root = document.createElement('div');
    root.className = 'ux u454';
    var trackH = Math.max(0, (stepLabels.length - 1) * 38);

    root.innerHTML =
      '<div class="u454-c">' +
        '<ol class="u454-l" aria-label="Tiến trình AI tạo đề">' +
          '<i class="u454-tr" aria-hidden="true"><i></i></i>' +
          stepLabels.map(function (lbl) {
            return '<li class="u454-s" data-s="wait">' +
              '<span class="u454-ic" aria-hidden="true">' +
                '<i class="u454-d"></i>' +
                '<i class="u454-sp"></i>' +
                '<span class="u454-ck"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg></span>' +
              '</span>' +
              '<span class="u454-t">' + esc(lbl) + '</span>' +
              '<span class="u454-m"></span>' +
            '</li>';
          }).join('') +
        '</ol>' +
        '<div class="u454-f">' +
          '<span class="u454-fi" aria-hidden="true"><i class="u454-pu"></i><svg class="u454-ok" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.2"/><path d="m8 12.3 2.8 2.8L16.2 9.6"/></svg></span>' +
          '<span class="u454-fx">' +
            '<span class="u454-fw"><b>Đang xử lý…</b><small class="u454-el">0s</small></span>' +
            '<span class="u454-fd" aria-hidden="true"><b>Hoàn tất</b><small class="u454-tot"></small></span>' +
          '</span>' +
          '<button type="button" class="u454-re" aria-label="Tạo lại" title="Thử lại"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.8h3.8"/></svg></button>' +
        '</div>' +
      '</div>' +
      '<p class="u454-live" role="status"></p>';

    var stepEls = Array.prototype.slice.call(root.querySelectorAll('.u454-s'));
    var fill = root.querySelector('.u454-tr i');
    var elSec = root.querySelector('.u454-el');
    var totEl = root.querySelector('.u454-tot');
    var fw = root.querySelector('.u454-fw');
    var fd = root.querySelector('.u454-fd');
    var reBtn = root.querySelector('.u454-re');
    var live = root.querySelector('.u454-live');
    var t0 = Date.now();
    var timer = null;

    function startClock() {
      clearInterval(timer);
      t0 = Date.now();
      elSec.textContent = '0s';
      timer = setInterval(function () {
        if (!root.isConnected) { clearInterval(timer); return; }
        elSec.textContent = Math.max(0, Math.floor((Date.now() - t0) / 1000)) + 's';
      }, 1000);
    }

    function setStep(idx, status, metaText, customLabel) {
      var li = stepEls[idx];
      if (!li) return;
      li.dataset.s = status;
      if (customLabel) li.querySelector('.u454-t').textContent = customLabel;
      if (metaText !== undefined) li.querySelector('.u454-m').textContent = metaText;
      if (status === 'run') {
        li.setAttribute('aria-current', 'step');
        live.textContent = li.querySelector('.u454-t').textContent;
      } else {
        li.removeAttribute('aria-current');
      }
      var doneCount = stepEls.filter(function (s) { return s.dataset.s === 'done'; }).length;
      var ratio = stepEls.length > 1 ? Math.min(1, doneCount / (stepEls.length - 1)) : 1;
      fill.style.setProperty('--u454-p', ratio.toFixed(3));
    }

    function reset() {
      root.classList.remove('is-done', 'is-fail');
      fw.removeAttribute('aria-hidden');
      fd.setAttribute('aria-hidden', 'true');
      fw.querySelector('b').textContent = 'Đang xử lý…';
      stepEls.forEach(function (_, i) { setStep(i, 'wait', ''); });
      fill.style.setProperty('--u454-p', '0');
      startClock();
    }

    function finish(summaryText) {
      clearInterval(timer);
      var secs = Math.max(1, Math.round((Date.now() - t0) / 1000));
      fill.style.setProperty('--u454-p', '1');
      totEl.textContent = summaryText || ('· Hoàn thành trong ' + secs + 's');
      root.classList.remove('is-fail');
      root.classList.add('is-done');
      fd.removeAttribute('aria-hidden');
      fw.setAttribute('aria-hidden', 'true');
      live.textContent = 'Đã tạo đề thành công';
    }

    function fail(errText) {
      clearInterval(timer);
      root.classList.add('is-fail');
      fw.querySelector('b').textContent = 'Tạm dừng';
      elSec.textContent = errText || 'Cần kiểm tra lại';
      live.textContent = errText || 'Tạo đề thất bại';
    }

    reBtn.addEventListener('click', function () {
      if (typeof opts.onRetry === 'function') opts.onRetry();
    });

    startClock();
    return { el: root, setStep: setStep, reset: reset, finish: finish, fail: fail };
  };

  // =========================================================================
  // #041 — Notched bottom tab bar (MIT License · lucianlabs.dev/uxui-prompt/#041)
  // =========================================================================
  var bnavPrevX = null;
  var bnavResizeBound = false;
  var bnavLastRef = null;

  LU.enhanceBottomNav = function (bnEl) {
    if (!bnEl) return;
    var items = Array.prototype.slice.call(bnEl.children);
    if (!items.length) return;

    bnEl.classList.add('u041-host');
    var root = document.createElement('div');
    root.className = 'ux u041';
    root.innerHTML =
      '<span class="u041-shadow" aria-hidden="true"></span>' +
      '<div class="u041-bar" aria-hidden="true"></div>' +
      '<span class="u041-bub" aria-hidden="true"></span>';

    var ul = document.createElement('ul');
    ul.className = 'u041-tabs';
    ul.setAttribute('role', 'tablist');
    ul.setAttribute('aria-label', 'Điều hướng ứng dụng');

    var activeIdx = 0;
    var tabs = items.map(function (node, idx) {
      var isOn = node.classList.contains('on');
      if (isOn) activeIdx = idx;
      var li = document.createElement('li');
      li.setAttribute('role', 'none');

      var ico = node.querySelector('.ico');
      var lbl = node.querySelector('span:not(.ico)');
      node.innerHTML = '';
      node.classList.add('u041-tab');
      node.setAttribute('role', 'tab');
      node.setAttribute('aria-selected', String(isOn));
      node.tabIndex = isOn ? 0 : -1;

      var icWrap = document.createElement('span');
      icWrap.className = 'u041-ic';
      icWrap.setAttribute('aria-hidden', 'true');
      if (ico) icWrap.appendChild(ico);

      var lbWrap = document.createElement('span');
      lbWrap.className = 'u041-lab';
      lbWrap.textContent = lbl ? lbl.textContent : '';

      node.appendChild(icWrap);
      node.appendChild(lbWrap);
      li.appendChild(node);
      ul.appendChild(li);
      return node;
    });

    root.appendChild(ul);
    bnEl.innerHTML = '';
    bnEl.appendChild(root);

    var x = 0, v = 0, target = 0, raf = 0, ro = null;
    function center(t) {
      if (!t || !t.parentNode || root.offsetWidth < 120) return 0;
      return t.parentNode.offsetLeft + t.offsetWidth / 2;
    }
    function step() {
      if (!root.isConnected) { if (ro) { ro.disconnect(); ro = null; } raf = 0; return; }
      var a = (target - x) * 0.16 - v * 0.42;
      v += a; x += v;
      bnavPrevX = x;
      root.style.setProperty('--x', x.toFixed(2) + 'px');
      if (Math.abs(target - x) > 0.3 || Math.abs(v) > 0.3) raf = requestAnimationFrame(step);
      else { x = target; v = 0; bnavPrevX = x; root.style.setProperty('--x', x.toFixed(2) + 'px'); raf = 0; }
    }
    function select(i, focus, instant) {
      activeIdx = i;
      tabs.forEach(function (t, k) {
        t.setAttribute('aria-selected', String(k === i));
        t.tabIndex = k === i ? 0 : -1;
      });
      if (focus && tabs[i]) tabs[i].focus();
      var c = center(tabs[i]);
      if (!c) return;
      target = c;
      if (instant || isRM()) {
        x = target; v = 0; bnavPrevX = x;
        root.style.setProperty('--x', x.toFixed(2) + 'px');
        return;
      }
      if (!raf) raf = requestAnimationFrame(step);
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i, false, false); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : 0);
        if (d) {
          e.preventDefault();
          var nxt = (i + d + tabs.length) % tabs.length;
          select(nxt, true, false);
        }
      });
    });

    function align(instant) {
      var c = center(tabs[activeIdx]);
      if (!c) return;
      if (bnavPrevX !== null && bnavPrevX > 0 && !instant && !isRM()) {
        x = bnavPrevX;
        root.style.setProperty('--x', x.toFixed(2) + 'px');
        select(activeIdx, false, false);
      } else {
        select(activeIdx, false, true);
      }
    }

    bnavLastRef = { align: function () { align(true); }, root: root };
    if (!bnavResizeBound) {
      bnavResizeBound = true;
      window.addEventListener('resize', function () {
        if (bnavLastRef && bnavLastRef.root && bnavLastRef.root.isConnected) bnavLastRef.align();
      });
    }
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(function () {
        if (!root.isConnected) { ro.disconnect(); return; }
        align(true);
      });
      ro.observe(root);
    }
    requestAnimationFrame(function () { align(false); });
    setTimeout(function () { if (root.isConnected) align(true); }, 80);
  };

  // =========================================================================
  // #228 — Cursor-lit glowing card borders (MIT License · lucianlabs.dev/uxui-prompt/#228)
  // =========================================================================
  LU.enhanceSpotlightGrid = function (gridEl) {
    if (!gridEl || gridEl.dataset.u228Bound) return;
    if (window.matchMedia && !window.matchMedia('(pointer: fine)').matches) return;
    gridEl.dataset.u228Bound = '1';
    gridEl.classList.add('ux', 'u228-grid');

    var cards = Array.prototype.slice.call(gridEl.children);
    cards.forEach(function (c) { c.classList.add('u228-tile'); });

    var p = { x: -500, y: -500 }, o = 0, oT = 0, raf = 0, last = 0;
    function apply() {
      var rb = gridEl.getBoundingClientRect();
      var k = gridEl.offsetWidth / (rb.width || 1);
      cards.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var lx = p.x - (r.left - rb.left) * k;
        var ly = p.y - (r.top - rb.top) * k;
        el.style.setProperty('--cx', lx.toFixed(1) + 'px');
        el.style.setProperty('--cy', ly.toFixed(1) + 'px');
        el.style.setProperty('--o', o.toFixed(3));
      });
    }
    function frame(now) {
      raf = 0;
      if (!gridEl.isConnected) return;
      var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      o += (oT - o) * (isRM() ? 1 : Math.min(1, dt * (oT ? 8 : 2.5)));
      apply();
      if (Math.abs(oT - o) > 0.005) raf = requestAnimationFrame(frame);
    }
    function kick() {
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    gridEl.addEventListener('pointermove', function (e) {
      var b = gridEl.getBoundingClientRect();
      var k = gridEl.offsetWidth / (b.width || 1);
      p = { x: (e.clientX - b.left) * k, y: (e.clientY - b.top) * k };
      oT = 1; apply(); kick();
    });
    gridEl.addEventListener('pointerleave', function () { oT = 0; kick(); });
  };

  // =========================================================================
  // #426 — Stats odometer card (MIT License · lucianlabs.dev/uxui-prompt/#426)
  // =========================================================================
  LU.statsCard = function (items) {
    var list = (items || []).slice(0, 3);
    var root = document.createElement('div');
    root.className = 'ux u426';
    var ul = document.createElement('ul');
    ul.className = 'u426-cd';

    var DIG = '01234567890123456789'.split('').map(function (d) { return '<b>' + d + '</b>'; }).join('');
    var stats = [];
    var cells = list.map(function (it) {
      var li = document.createElement('li');
      li.className = 'u426-c';
      var valStr = String(it.value == null ? '0' : it.value);
      var lblStr = String(it.label || '');
      li.setAttribute('data-v', valStr);
      li.setAttribute('aria-label', valStr + ' ' + lblStr);

      var n = document.createElement('span');
      n.className = 'u426-n';
      n.setAttribute('aria-hidden', 'true');
      var cols = [], k = 0;
      valStr.split('').forEach(function (ch) {
        if (/\d/.test(ch)) {
          var c = document.createElement('span');
          c.className = 'u426-col';
          c.innerHTML = '<span>' + DIG + '</span>';
          c.firstChild.style.setProperty('--k', k++);
          c.firstChild.setAttribute('data-d', ch);
          n.appendChild(c);
          cols.push(c.firstChild);
        } else {
          var iEl = document.createElement('i');
          iEl.textContent = ch;
          if (ch === '★') iEl.className = 'st';
          n.appendChild(iEl);
        }
      });
      stats.push(cols);

      var sm = document.createElement('small');
      sm.textContent = lblStr;
      li.appendChild(n);
      li.appendChild(sm);
      ul.appendChild(li);
      return li;
    });

    root.appendChild(ul);

    function roll(cols, from) {
      cols.forEach(function (c) {
        var d = +c.getAttribute('data-d');
        c.style.transition = 'none';
        c.style.setProperty('--d', from === null ? d : from);
      });
      void root.offsetWidth;
      cols.forEach(function (c) {
        c.style.transition = '';
        c.style.setProperty('--d', +c.getAttribute('data-d') + 10);
      });
    }

    var shown = false;
    function reveal() {
      if (shown) return;
      shown = true;
      if (isRM()) {
        stats.forEach(function (cols) {
          cols.forEach(function (c) { c.style.setProperty('--d', +c.getAttribute('data-d') + 10); });
        });
        return;
      }
      stats.forEach(function (cols) { roll(cols, 0); });
    }

    cells.forEach(function (li, i) {
      var busy = 0;
      li.addEventListener('pointerenter', function () {
        if (!shown || isRM() || Date.now() - busy < 900) return;
        busy = Date.now();
        roll(stats[i], null);
      });
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) {
        if (en[0] && en[0].isIntersecting) { reveal(); io.disconnect(); }
      }, { threshold: 0.35 });
      io.observe(root);
    } else {
      reveal();
    }

    return root;
  };
})();
