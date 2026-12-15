/* MTMobileShell — Thích ứng đa nền tảng di động (Android · iOS · PakePlus WebView · PWA).
   - Phát hiện môi trường (platform: ios | android | desktop, shell: pakeplus | pwa | web)
   - Điều phối URL máy chủ /ai & /music khi đóng gói tĩnh (`MT_CONFIG.apiBaseUrl`)
   - Đồng bộ VisualViewport khi bàn phím ảo bật (`--vvh`, `body.kb`) & đóng modal/sheet mượt trên Back/Escape
   - Đăng ký Service Worker an toàn khi chạy qua HTTPS/localhost (bỏ qua tauri:/capacitor:/file:) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.MTMobileShell = factory(root);
})(typeof self !== 'undefined' ? self : this, function (browserWin) {
  'use strict';

  function detectEnvironment(win) {
    win = win || browserWin || {};
    var nav = win.navigator || {};
    var ua = String(nav.userAgent || '');
    var maxTp = Number(nav.maxTouchPoints || 0);
    var platformStr = String(nav.platform || '');
    var loc = win.location || {};
    var proto = String(loc.protocol || '');
    var host = String(loc.hostname || '').toLowerCase();

    var isIos = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platformStr) && maxTp > 1);
    var isAndroid = !isIos && /Android/i.test(ua);
    var platform = isIos ? 'ios' : (isAndroid ? 'android' : 'desktop');

    var isLocalWebView =
      proto === 'tauri:' ||
      proto === 'capacitor:' ||
      proto === 'ionic:' ||
      proto === 'file:' ||
      host === 'tauri.localhost';

    var isExpo = !!(win.MT_EXPO_APP || win.ReactNativeWebView);

    var isPakePlus = !!(
      win.MT_PAKEPLUS ||
      win.__TAURI__ ||
      win.__TAURI_INTERNALS__ ||
      /PakePlus/i.test(ua) ||
      proto === 'tauri:' ||
      host === 'tauri.localhost'
    );

    var isStandalone = false;
    try {
      if (nav.standalone === true) isStandalone = true;
      else if (typeof win.matchMedia === 'function') {
        if (win.matchMedia('(display-mode: standalone)').matches || win.matchMedia('(display-mode: fullscreen)').matches) {
          isStandalone = true;
        }
      }
    } catch (_) {}

    var shell = isExpo ? 'expo' : (isPakePlus ? 'pakeplus' : (isStandalone ? 'pwa' : 'web'));
    var isTouch = maxTp > 0 || isIos || isAndroid;

    return {
      platform: platform,
      shell: shell,
      isTouch: !!isTouch,
      isLocalWebView: !!isLocalWebView,
      isExpo: !!isExpo,
      isPakePlus: !!isPakePlus,
      isStandalone: !!isStandalone,
    };
  }

  function resolveApiBase(cfg, loc) {
    cfg = cfg || (browserWin && browserWin.MT_CONFIG) || {};
    var raw = String(cfg.apiBaseUrl || '').trim();
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '');
    if (loc && typeof loc.origin === 'string' && /^https?:$/i.test(String(loc.protocol || ''))) {
      var h = String(loc.hostname || '').toLowerCase();
      if (h && h !== 'tauri.localhost') return '';
    }
    return '';
  }

  function buildEndpointUrl(kind, cfg, loc) {
    cfg = cfg || (browserWin && browserWin.MT_CONFIG) || {};
    var aiProxy = String(cfg.aiProxyUrl || '').trim();
    var musicProxy = String(cfg.musicProxyUrl || '').trim();
    var apiBase = resolveApiBase(cfg, loc);

    if (kind === 'ai') {
      if (aiProxy) return aiProxy.replace(/\/+$/, '');
      return apiBase ? (apiBase + '/ai') : '/ai';
    }
    if (kind === 'music') {
      if (musicProxy) return musicProxy.replace(/\/+$/, '');
      if (apiBase) return apiBase + '/music';
      if (/^https?:\/\//i.test(aiProxy)) return aiProxy.replace(/\/ai\/?$/, '/music');
      return '/music';
    }
    if (kind === 'proctor') {
      var proctorProxy = String(cfg.proctorProxyUrl || '').trim();
      if (proctorProxy) return proctorProxy.replace(/\/+$/, '');
      if (apiBase) return apiBase + '/proctor-alert';
      if (/^https?:\/\//i.test(aiProxy)) return aiProxy.replace(/\/ai\/?$/, '/proctor-alert');
      return '/proctor-alert';
    }
    return apiBase || '';
  }

  var lastHapticAt = 0;

  function isReducedMotion(win) {
    win = win || browserWin || {};
    try {
      return !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function haptic(kind, win) {
    win = win || browserWin || {};
    if (isReducedMotion(win)) return false;
    var now = Date.now();
    if (now - lastHapticAt < 32) return false;
    lastHapticAt = now;
    var k = String(kind || 'light');
    var fired = false;
    try {
      if (win.ReactNativeWebView && typeof win.ReactNativeWebView.postMessage === 'function') {
        win.ReactNativeWebView.postMessage(JSON.stringify({ type: 'haptic', kind: k }));
        fired = true;
      }
    } catch (_) {}
    try {
      var nav = win.navigator;
      if (nav && typeof nav.vibrate === 'function') {
        var pat = k === 'selection' ? 6
          : k === 'medium' ? 16
          : k === 'success' ? [8, 24, 12]
          : (k === 'warning' || k === 'error') ? [14, 30, 14]
          : 10;
        fired = !!nav.vibrate(pat) || fired;
      }
    } catch (_) {}
    return fired;
  }

  function dismissTopOverlay(doc) {
    if (!doc) return false;
    var lb = doc.querySelector('.lightbox');
    if (lb) { lb.click(); return true; }
    var mb = doc.querySelector('.modal-bg');
    if (mb) {
      var closeX = mb.querySelector('.modal-x');
      var cancelBtn = mb.querySelector('.acts button');
      if (closeX) closeX.click();
      else if (cancelBtn) cancelBtn.click();
      else mb.click();
      return true;
    }
    var sb = doc.querySelector('.sheet-bg');
    if (sb) { sb.click(); return true; }
    var sideOpen = doc.querySelector('.side.open');
    if (sideOpen) {
      var sideClose = sideOpen.querySelector('.m-sheet-only.hbtn, .hbtn');
      if (sideClose) sideClose.click();
      else sideOpen.classList.remove('open');
      return true;
    }
    var mp = doc.getElementById('mt-music-panel');
    if (mp && mp.classList.contains('is-open')) {
      var closeBtn = mp.querySelector('.mt-music-head .hbtn');
      if (closeBtn) closeBtn.click();
      return true;
    }
    var searchOpen = doc.querySelector('#hdr .u429.is-open');
    if (searchOpen) {
      searchOpen.classList.remove('is-open');
      var sIn = searchOpen.querySelector('.u429-in');
      if (sIn) {
        sIn.setAttribute('aria-expanded', 'false');
        if (typeof sIn.blur === 'function') sIn.blur();
      }
      return true;
    }
    return false;
  }

  var PEER_TAB_PATHS = { '/': 1, '/learn': 1, '/exams': 1, '/remedial': 1 };

  function resolveParentHash(hash) {
    var raw = String(hash || '').replace(/^#/, '') || '/';
    var q = raw.indexOf('?');
    var path = q >= 0 ? raw.slice(0, q) : raw;
    if (!path || path.charAt(0) !== '/') path = '/' + path;
    if (PEER_TAB_PATHS[path]) return null;
    if (/^\/(attempt\/|world$|login$|register$|forgot$|setup$)/.test(path)) return null;
    if (/^\/lesson\/.+/.test(path)) return '#/learn';
    if (/^\/practice\/.+/.test(path)) return '#/practice';
    if (/^\/(exam|result)\/.+/.test(path) || /^\/exams\/(new|nguyen-du)/.test(path)) return '#/exams';
    if (/^\/shared-exam\/.+/.test(path)) return '#/shared';
    if (/^\/remedial\/.+/.test(path)) return '#/remedial';
    if (/^\/forum\/post\/.+/.test(path)) return '#/forum';
    if (/^\/room\/.+/.test(path)) return '#/rooms';
    if (/^\/u\/(?!me$).+/.test(path)) return '#/leaderboards';
    return '#/';
  }

  function shouldCommitSheetDismiss(dy, vy, sheetHeight) {
    var h = Math.max(160, Number(sheetHeight) || 320);
    var y = Number(dy) || 0;
    var v = Number(vy) || 0;
    if (y <= 18) return false;
    var projected = y + v * 140;
    return projected > h * 0.30 || v > 0.62;
  }

  function rubberBandSheetOffset(rawDy) {
    var dy = Number(rawDy) || 0;
    return dy >= 0 ? dy : dy * 0.18;
  }

  function attachSheetGestures(win, doc) {
    if (!win || !doc || typeof doc.addEventListener !== 'function') return;
    var state = null;

    function findSheetTarget(el) {
      if (!el || typeof el.closest !== 'function') return null;
      if (el.closest('input, textarea, select, [contenteditable="true"], canvas')) return null;
      var sheet = el.closest('.sheet');
      if (sheet) {
        return {
          kind: 'sheet',
          panel: sheet,
          bg: doc.querySelector('.sheet-bg:not(.q)') || doc.querySelector('.sheet-bg'),
        };
      }
      var vw = Number(win.innerWidth || 0);
      if (vw > 0 && vw < 960) {
        var side = el.closest('.side.open');
        if (side) {
          return {
            kind: 'side',
            panel: side,
            bg: doc.querySelector('.sheet-bg.q'),
          };
        }
      }
      if (vw > 0 && vw < 600) {
        var modal = el.closest('.modal');
        if (modal && modal.querySelector('.modal-x')) {
          return {
            kind: 'modal',
            panel: modal,
            bg: modal.closest('.modal-bg'),
          };
        }
      }
      return null;
    }

    doc.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) { state = null; return; }
      var hit = findSheetTarget(e.target);
      if (!hit || !hit.panel) { state = null; return; }
      var t = e.touches[0];
      var rect = hit.panel.getBoundingClientRect ? hit.panel.getBoundingClientRect() : { top: 0, height: 320 };
      var inGrabZone = (t.clientY - rect.top) <= 54 || !!(e.target && e.target.closest && e.target.closest('.sheet-hd, .modal-hd'));
      state = {
        kind: hit.kind,
        panel: hit.panel,
        bg: hit.bg,
        startX: t.clientX,
        startY: t.clientY,
        originY: t.clientY,
        currentY: 0,
        height: Math.max(180, rect.height || hit.panel.offsetHeight || 320),
        startScrollTop: hit.panel.scrollTop || 0,
        inGrabZone: inGrabZone,
        dragging: false,
        lockedOut: false,
        samples: [{ y: t.clientY, t: Date.now() }],
      };
    }, { passive: true });

    doc.addEventListener('touchmove', function (e) {
      if (!state || state.lockedOut || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - state.startX;
      var dy = t.clientY - state.startY;

      if (!state.dragging) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          state.lockedOut = true;
          return;
        }
        if (!state.inGrabZone) {
          if ((state.panel.scrollTop || 0) > 1 || state.startScrollTop > 1 || dy < -6) {
            state.lockedOut = true;
            return;
          }
        }
        if (dy > 8 || (state.inGrabZone && Math.abs(dy) > 8)) {
          state.dragging = true;
          state.originY = t.clientY;
          state.samples = [{ y: t.clientY, t: Date.now() }];
          state.panel.style.animation = 'none';
          state.panel.style.transition = 'none';
          if (state.bg) {
            state.bg.style.animation = 'none';
            state.bg.style.transition = 'none';
          }
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      var rawY = t.clientY - state.originY;
      var offset = rubberBandSheetOffset(rawY);
      state.currentY = offset;
      state.panel.style.transform = 'translate3d(0,' + offset.toFixed(1) + 'px,0)';
      if (state.bg) {
        var prog = Math.max(0, Math.min(1, offset / state.height));
        state.bg.style.opacity = String((1 - prog * 0.82).toFixed(3));
      }
      var now = Date.now();
      state.samples.push({ y: t.clientY, t: now });
      while (state.samples.length > 5 && (now - state.samples[0].t) > 95) {
        state.samples.shift();
      }
    }, { passive: false });

    function finishGesture(cancelled) {
      if (!state) return;
      var s = state;
      state = null;
      if (!s.dragging || !s.panel) return;

      var first = s.samples[0];
      var last = s.samples[s.samples.length - 1];
      var dt = Math.max(1, (last.t - first.t));
      var vy = s.samples.length >= 2 ? ((last.y - first.y) / dt) : 0;
      var commit = !cancelled && shouldCommitSheetDismiss(s.currentY, vy, s.height);
      var rm = isReducedMotion(win);

      if (commit) {
        haptic('light', win);
        var rem = Math.max(40, s.height - s.currentY);
        var dur = rm ? 10 : Math.max(130, Math.min(230, Math.round(rem / Math.max(0.45, vy))));
        s.panel.style.transition = 'transform ' + dur + 'ms cubic-bezier(0.23, 1, 0.32, 1)';
        s.panel.style.transform = 'translate3d(0, 105%, 0)';
        if (s.bg) {
          s.bg.style.transition = 'opacity ' + dur + 'ms cubic-bezier(0.23, 1, 0.32, 1)';
          s.bg.style.opacity = '0';
        }
        setTimeout(function () {
          s.panel.style.transition = '';
          s.panel.style.transform = '';
          s.panel.style.animation = '';
          if (s.bg) {
            s.bg.style.transition = '';
            s.bg.style.opacity = '';
            s.bg.style.animation = '';
          }
          if (s.kind === 'sheet' && win.App && typeof win.App.closeSheet === 'function') {
            win.App.closeSheet(true);
          } else if (s.kind === 'side') {
            if (s.bg) s.bg.click();
            else s.panel.classList.remove('open');
          } else if (s.kind === 'modal') {
            var xBtn = s.panel.querySelector('.modal-x');
            if (xBtn) xBtn.click();
          }
        }, dur + 12);
      } else {
        var snapDur = rm ? 10 : 260;
        s.panel.style.transition = 'transform ' + snapDur + 'ms cubic-bezier(0.22, 1, 0.36, 1)';
        s.panel.style.transform = 'translate3d(0, 0px, 0)';
        if (s.bg) {
          s.bg.style.transition = 'opacity 220ms cubic-bezier(0.23, 1, 0.32, 1)';
          s.bg.style.opacity = '';
        }
        setTimeout(function () {
          if (!s.panel) return;
          s.panel.style.transition = '';
          s.panel.style.transform = '';
          s.panel.style.animation = '';
          if (s.bg) {
            s.bg.style.transition = '';
            s.bg.style.animation = '';
          }
        }, snapDur + 16);
      }
    }

    doc.addEventListener('touchend', function () { finishGesture(false); }, { passive: true });
    doc.addEventListener('touchcancel', function () { finishGesture(true); }, { passive: true });
  }

  function attachEdgeSwipeBack(win, doc) {
    if (!win || !doc || typeof doc.addEventListener !== 'function') return;
    var gesture = null;
    var pill = null;

    function ensurePill() {
      if (pill && pill.parentNode) return pill;
      if (!doc.body || typeof doc.createElement !== 'function') return null;
      pill = doc.getElementById('mt-edge-back-pill');
      if (!pill) {
        pill = doc.createElement('div');
        pill.id = 'mt-edge-back-pill';
        pill.className = 'mt-edge-back-pill';
        pill.setAttribute('aria-hidden', 'true');
        pill.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path d="m15 18-6-6 6-6"/></svg>';
        doc.body.appendChild(pill);
      }
      return pill;
    }

    function hidePill() {
      if (!pill) return;
      pill.classList.remove('is-active', 'is-armed');
      pill.style.transform = '';
      pill.style.opacity = '';
    }

    doc.addEventListener('touchstart', function (e) {
      gesture = null;
      if (!e.touches || e.touches.length !== 1) return;
      var vw = Number(win.innerWidth || 0);
      var vh = Number(win.innerHeight || 0);
      if (vw >= 900 || isExamActive(win)) return;
      var t = e.touches[0];
      if (t.clientX > 24 || t.clientY < 56 || (vh > 0 && t.clientY > vh - 76)) return;
      if (doc.querySelector('.sheet-bg, .modal-bg, .lightbox, .side.open, #mt-music-panel.is-open')) return;
      if (e.target && e.target.closest && e.target.closest('.mc-stage, canvas, input, textarea, select, .seg.scroll, .u416-tl, .study-style-bar, .tbl-wrap')) return;
      var parentHash = resolveParentHash(win.location && win.location.hash);
      if (!parentHash) return;
      gesture = {
        startX: t.clientX,
        startY: t.clientY,
        dx: 0,
        active: false,
        armed: false,
        parentHash: parentHash,
        t0: Date.now(),
      };
    }, { passive: true });

    doc.addEventListener('touchmove', function (e) {
      if (!gesture || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - gesture.startX;
      var dy = t.clientY - gesture.startY;
      if (!gesture.active) {
        if (dx < -4 || (Math.abs(dy) > 14 && Math.abs(dy) > dx)) {
          gesture = null;
          return;
        }
        if (dx > 12 && dx > Math.abs(dy) * 1.35) {
          gesture.active = true;
          var p0 = ensurePill();
          if (p0) {
            p0.style.top = Math.round(Math.max(88, Math.min((win.innerHeight || 600) - 96, gesture.startY))) + 'px';
            p0.classList.add('is-active');
          }
        } else {
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      gesture.dx = Math.max(0, dx);
      var armed = gesture.dx >= 72;
      if (armed && !gesture.armed) {
        gesture.armed = true;
        haptic('selection', win);
      } else if (!armed && gesture.armed) {
        gesture.armed = false;
      }
      var p = ensurePill();
      if (p) {
        var travel = Math.min(54, gesture.dx * 0.56);
        var sc = armed ? 1 : (0.82 + Math.min(0.16, gesture.dx / 450));
        p.classList.toggle('is-armed', armed);
        p.style.opacity = String(Math.min(1, gesture.dx / 48).toFixed(2));
        p.style.transform = 'translate3d(' + travel.toFixed(1) + 'px, -50%, 0) scale(' + sc.toFixed(3) + ')';
      }
    }, { passive: false });

    function endEdgeSwipe(cancelled) {
      if (!gesture) return;
      var g = gesture;
      gesture = null;
      hidePill();
      if (cancelled || !g.active) return;
      var dt = Math.max(1, Date.now() - g.t0);
      var vx = g.dx / dt;
      if (g.dx >= 72 || (g.dx >= 44 && vx > 0.58)) {
        haptic('light', win);
        if (win.App && typeof win.App.navigateBack === 'function') {
          win.App.navigateBack(g.parentHash);
        } else if (win.location) {
          win.location.hash = g.parentHash;
        }
      }
    }

    doc.addEventListener('touchend', function () { endEdgeSwipe(false); }, { passive: true });
    doc.addEventListener('touchcancel', function () { endEdgeSwipe(true); }, { passive: true });
  }

  function isExamActive(win) {
    if (!win || !win.location) return false;
    var hash = String(win.location.hash || '');
    return /^#\/attempt\//.test(hash);
  }

  function createLiveUpdateWatcher(win, opts) {
    opts = opts || {};
    var fetchFn = opts.fetchImpl || (win && win.fetch ? win.fetch.bind(win) : null);
    var versionUrl = opts.versionUrl || (function () {
      var base = resolveApiBase(win && win.MT_CONFIG, win && win.location);
      return base ? (base + '/app-download?action=version') : '/app-download?action=version';
    })();
    var reloadFn = opts.onReload || function () {
      if (win && win.location && typeof win.location.reload === 'function') {
        win.location.reload();
      }
    };

    var state = {
      initialBuildId: '',
      latestBuildId: '',
      pendingReload: false,
      reloading: false,
      checking: false,
      notifiedPending: false,
    };

    function applyUpdateNow() {
      if (state.reloading) return Promise.resolve(false);
      state.reloading = true;
      state.pendingReload = false;

      var clearP = Promise.resolve();
      if (win && win.caches && typeof win.caches.keys === 'function') {
        clearP = win.caches.keys()
          .then(function (keys) {
            return Promise.all(
              keys.filter(function (k) { return k.indexOf('mathtutor-shell-') === 0; })
                .map(function (k) { return win.caches.delete(k); })
            );
          })
          .catch(function () {});
      }
      if (win && win.navigator && win.navigator.serviceWorker && win.navigator.serviceWorker.controller) {
        try {
          win.navigator.serviceWorker.controller.postMessage({ type: 'MT_CLEAR_RUNTIME_CACHE' });
        } catch (_) {}
      }

      return clearP.then(function () {
        if (win && win.App && typeof win.App.toast === 'function') {
          try { win.App.toast('Đã có bản cập nhật mới — đang làm mới ứng dụng…', 'ok'); } catch (_) {}
        }
        reloadFn(state.latestBuildId);
        return true;
      });
    }

    function checkNow() {
      if (!fetchFn || state.checking || state.reloading) return Promise.resolve(state);
      if (state.pendingReload && !isExamActive(win)) {
        return applyUpdateNow().then(function () { return state; });
      }
      state.checking = true;
      var sep = versionUrl.indexOf('?') >= 0 ? '&' : '?';
      return fetchFn(versionUrl + sep + '_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return (r && r.ok) ? r.json() : null; })
        .then(function (data) {
          state.checking = false;
          var bid = data && data.ok && data.buildId ? String(data.buildId).trim() : '';
          if (!bid) return state;
          state.latestBuildId = bid;
          if (!state.initialBuildId) {
            state.initialBuildId = bid;
            return state;
          }
          if (bid !== state.initialBuildId) {
            if (isExamActive(win)) {
              state.pendingReload = true;
              if (!state.notifiedPending && win && win.App && typeof win.App.toast === 'function') {
                state.notifiedPending = true;
                try {
                  win.App.toast('Đã có phiên bản mới! Hệ thống sẽ tự động cập nhật ngay sau khi bạn nộp bài.', 'ok');
                } catch (_) {}
              }
            } else {
              return applyUpdateNow().then(function () { return state; });
            }
          }
          return state;
        })
        .catch(function () {
          state.checking = false;
          return state;
        });
    }

    function onHashChange() {
      if (state.pendingReload && !isExamActive(win)) {
        applyUpdateNow();
      }
    }

    return {
      state: state,
      checkNow: checkNow,
      onHashChange: onHashChange,
    };
  }

  function calibrateSafeAreaInsets(win, doc, env, maxViewportH) {
    win = win || browserWin || {};
    doc = doc || (win && win.document);
    var rootEl = doc && doc.documentElement;
    if (!rootEl) return { handled: 'none', rawSat: 0, rawSab: 0, remSat: 0 };
    env = env || detectEnvironment(win);

    if (env.isExpo) {
      rootEl.setAttribute('data-safe-inset-handled', 'both');
      rootEl.style.setProperty('--sat', '0px');
      rootEl.style.setProperty('--sab', '0px');
      rootEl.style.setProperty('--sal', '0px');
      rootEl.style.setProperty('--sar', '0px');
      return { handled: 'both', rawSat: 0, rawSab: 0, remSat: 0 };
    }

    var rawSat = 0;
    var rawSab = 0;
    var probeLvh = 0;
    if (doc.body && typeof win.getComputedStyle === 'function') {
      var probe = doc.getElementById('mt-safe-area-probe');
      if (!probe && typeof doc.createElement === 'function') {
        probe = doc.createElement('div');
        probe.id = 'mt-safe-area-probe';
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText =
          'position:fixed;top:0;left:0;width:0;height:100lvh;box-sizing:content-box;visibility:hidden;pointer-events:none;' +
          'padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);';
        doc.body.appendChild(probe);
      }
      if (probe) {
        var cs = win.getComputedStyle(probe);
        rawSat = parseFloat(cs && cs.paddingTop) || 0;
        rawSab = parseFloat(cs && cs.paddingBottom) || 0;
        probeLvh = parseFloat(cs && cs.height) || 0;
      }
    }

    // Compare Display-Zoom-scaled physical screen height against actual WebView frame height (100lvh).
    // - On edge-to-edge fullscreen / Display-Zoom iPhones, scaledPhysH - frameH < 36 => keep full native --sat/--sab.
    // - On pre-inset .mobileconfig WebClips, iOS shrinks the WebView by ~44pt top + ~24pt bottom while still
    //   reporting rawSat (47pt on Notch, 59-62pt on Dynamic Island). Keep remaining (rawSat - estTopHost + 4)
    //   so Dynamic Island iPhones (59-62pt) always clear the hardware pill without a double 100pt forehead.
    var scr = win.screen || {};
    var sw = Number(scr.width || 0);
    var sh = Number(scr.height || 0);
    var vw = Number(win.innerWidth || (rootEl && rootEl.clientWidth) || 0);
    var vh = Number(maxViewportH || win.innerHeight || (rootEl && rootEl.clientHeight) || 0);
    var frameH = probeLvh > 0 ? Math.max(probeLvh, vh) : vh;
    var isLand = vw > 0 && frameH > 0 && vw > frameH;
    var physW = (sw > 0 && sh > 0) ? (isLand ? Math.max(sw, sh) : Math.min(sw, sh)) : 0;
    var physH = (sw > 0 && sh > 0) ? (isLand ? Math.min(sw, sh) : Math.max(sw, sh)) : 0;
    var zoomScale = (physW > 0 && vw > 0 && Math.abs(vw - physW) > 4) ? (vw / physW) : 1;
    var scaledPhysH = physH * zoomScale;

    if ((env.platform === 'ios' || env.platform === 'android') && rawSat >= 18 && scaledPhysH > 0 && frameH > 0) {
      var frameShrink = scaledPhysH - frameH;
      if (frameShrink >= 36) {
        var estBottomHost = rawSab > 0 ? Math.min(rawSab, 26) : 0;
        var estTopHost = Math.max(0, Math.min(44, frameShrink - estBottomHost));
        if (estTopHost >= 20) {
          var remSat = Math.max(6, Math.ceil(rawSat - estTopHost) + 4);
          var bottomAlsoHandled = rawSab <= 0 || frameShrink >= (estTopHost + Math.min(rawSab, 20) - 4);
          var mode = bottomAlsoHandled ? 'both' : 'top';
          rootEl.setAttribute('data-safe-inset-handled', mode);
          rootEl.style.setProperty('--sat', remSat + 'px');
          if (bottomAlsoHandled) {
            rootEl.style.setProperty('--sab', '0px');
          } else {
            rootEl.style.removeProperty('--sab');
          }
          return { handled: mode, rawSat: rawSat, rawSab: rawSab, remSat: remSat, scaledPhysH: scaledPhysH, frameH: frameH };
        }
      }
    }

    rootEl.removeAttribute('data-safe-inset-handled');
    rootEl.style.removeProperty('--sat');
    rootEl.style.removeProperty('--sab');
    return { handled: 'none', rawSat: rawSat, rawSab: rawSab, remSat: rawSat, scaledPhysH: scaledPhysH, frameH: frameH };
  }

  function init(win) {
    win = win || browserWin;
    if (!win || !win.document || win.__MT_MOBILE_SHELL_INITED__) return null;
    win.__MT_MOBILE_SHELL_INITED__ = true;

    var doc = win.document;
    var rootEl = doc.documentElement;
    var env = detectEnvironment(win);

    if (rootEl) {
      rootEl.setAttribute('data-platform', env.platform);
      rootEl.setAttribute('data-app-shell', env.shell);
      if (env.isTouch) rootEl.setAttribute('data-touch', '1');
    }

    // VisualViewport keyboard tracking (`--vvh` + `body.kb`) & double safe-area calibration
    var vv = win.visualViewport;
    var baseH = Math.max(win.innerHeight || 0, (vv && vv.height) || 0);
    function syncViewport() {
      var curH = (vv && vv.height) || win.innerHeight || baseH;
      if (curH > baseH) baseH = curH;
      if (rootEl && curH > 0) {
        rootEl.style.setProperty('--vvh', Math.round(curH) + 'px');
      }
      var active = doc.activeElement;
      var isField = !!(active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) &&
        ['checkbox', 'radio', 'range', 'button', 'submit', 'file', 'color'].indexOf((active.type || '').toLowerCase()) < 0);
      var kbOpen = isField && baseH > 0 && (baseH - curH) > 140;
      if (doc.body) doc.body.classList.toggle('kb', kbOpen);
      if (!kbOpen) {
        calibrateSafeAreaInsets(win, doc, env, baseH);
      }
      if (kbOpen && active && typeof active.scrollIntoView === 'function') {
        setTimeout(function () {
          try { active.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
        }, 60);
      }
    }

    if (vv && typeof vv.addEventListener === 'function') {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }
    win.addEventListener('resize', syncViewport);
    win.addEventListener('orientationchange', function () {
      baseH = win.innerHeight || 0;
      setTimeout(syncViewport, 180);
    });
    doc.addEventListener('focusin', function () { setTimeout(syncViewport, 80); });
    doc.addEventListener('focusout', function () {
      setTimeout(function () {
        if (doc.body && !(doc.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement.tagName))) {
          doc.body.classList.remove('kb');
        }
        syncViewport();
      }, 120);
    });
    syncViewport();

    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') dismissTopOverlay(doc);
    });

    attachSheetGestures(win, doc);
    attachEdgeSwipeBack(win, doc);

    // Sticky mobile app-bar elevation & auto-retracting floating FAB on downward scroll
    var lastScrollY = win.scrollY || 0;
    function syncScrollState() {
      var y = Math.max(0, win.scrollY || 0);
      if (rootEl) {
        rootEl.classList.toggle('is-scrolled', y > 12);
        var dy = y - lastScrollY;
        if (y < 64) {
          rootEl.classList.remove('is-scrolling-down');
        } else if (dy > 14) {
          rootEl.classList.add('is-scrolling-down');
        } else if (dy < -10) {
          rootEl.classList.remove('is-scrolling-down');
        }
      }
      lastScrollY = y;
    }
    win.addEventListener('scroll', syncScrollState, { passive: true });
    syncScrollState();

    // Safe Service Worker registration + Live commit auto-update watcher
    var loc = win.location || {};
    var canRegisterSw = (
      (loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1') &&
      loc.hostname !== 'tauri.localhost' &&
      win.navigator &&
      'serviceWorker' in win.navigator
    );
    if (canRegisterSw) {
      var doReg = function () {
        win.navigator.serviceWorker.register('./sw.js')
          .then(function (reg) { if (reg && typeof reg.update === 'function') reg.update().catch(function () {}); })
          .catch(function () {});
      };
      if (doc.readyState === 'complete') doReg();
      else win.addEventListener('load', doReg, { once: true });
    }

    var canWatchUpdates =
      (/^https?:$/i.test(String(loc.protocol || '')) && loc.hostname !== 'tauri.localhost') ||
      !!resolveApiBase(win.MT_CONFIG, loc);
    if (canWatchUpdates) {
      var watcher = createLiveUpdateWatcher(win);
      win.__MT_CHECK_LIVE_UPDATE__ = watcher.checkNow;
      setTimeout(function () { watcher.checkNow(); }, 1500);
      doc.addEventListener('visibilitychange', function () {
        if (doc.visibilityState === 'visible') watcher.checkNow();
      });
      win.addEventListener('focus', function () { watcher.checkNow(); });
      win.addEventListener('hashchange', watcher.onHashChange);
      setInterval(function () {
        if (!doc.visibilityState || doc.visibilityState === 'visible') {
          watcher.checkNow();
        }
      }, 90000);
    }

    return env;
  }

  if (browserWin && browserWin.document) {
    init(browserWin);
  }

  return {
    detectEnvironment: detectEnvironment,
    calibrateSafeAreaInsets: calibrateSafeAreaInsets,
    resolveApiBase: resolveApiBase,
    buildEndpointUrl: buildEndpointUrl,
    dismissTopOverlay: dismissTopOverlay,
    haptic: haptic,
    resolveParentHash: resolveParentHash,
    shouldCommitSheetDismiss: shouldCommitSheetDismiss,
    rubberBandSheetOffset: rubberBandSheetOffset,
    attachSheetGestures: attachSheetGestures,
    attachEdgeSwipeBack: attachEdgeSwipeBack,
    isExamActive: isExamActive,
    createLiveUpdateWatcher: createLiveUpdateWatcher,
    init: init,
  };
});
