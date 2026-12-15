import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Lucian UX/UI #041, #228, #426 ports preserve MIT license headers, theme tokens, and reduced-motion guards', () => {
  const lucianCss = fs.readFileSync(path.join(ROOT, 'css', 'lucian.css'), 'utf8');
  const lucianJs = fs.readFileSync(path.join(ROOT, 'js', 'lucian-ui.js'), 'utf8');

  for (const id of ['#041', '#228', '#426']) {
    assert.ok(lucianCss.includes(`Lucian UX/UI Prompt ${id}`), `Missing MIT license header for ${id} in css/lucian.css`);
    assert.ok(lucianJs.includes(id), `Missing reference to ${id} in js/lucian-ui.js`);
  }

  assert.ok(lucianCss.includes('.u041-bar') && lucianCss.includes('.u041-bub') && lucianCss.includes('radial-gradient'));
  assert.ok(lucianCss.includes('.u228-tile') && lucianCss.includes('(pointer:fine)'));
  assert.ok(lucianCss.includes('.u426-cd') && lucianCss.includes('prefers-reduced-motion'));

  assert.ok(lucianJs.includes('LU.enhanceBottomNav'));
  assert.ok(lucianJs.includes('LU.enhanceSpotlightGrid'));
  assert.ok(lucianJs.includes('LU.statsCard'));
});

test('Mobile app-like polish CSS and HTML/JS hooks stay synchronized across index.html & 404.html', () => {
  const polishCss = fs.readFileSync(path.join(ROOT, 'css', 'app-mobile-polish.css'), 'utf8');
  assert.ok(polishCss.includes('html.is-scrolled .hdr'));
  assert.ok(polishCss.includes('@media (max-width: 899px)'));
  assert.ok(polishCss.includes('@media (max-width: 375px)'));
  assert.ok(polishCss.includes('prefers-reduced-motion: reduce'));
  assert.ok(polishCss.includes('var(--sab'));

  const coreJs = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  assert.ok(coreJs.includes('LucianUI.enhanceBottomNav'));

  const homeJs = fs.readFileSync(path.join(ROOT, 'js', 'v-home.js'), 'utf8');
  assert.ok(homeJs.includes('LucianUI.statsCard'));
  assert.ok(homeJs.includes('LucianUI.enhanceSpotlightGrid'));

  const shellJs = fs.readFileSync(path.join(ROOT, 'js', 'mt-mobile-shell.js'), 'utf8');
  assert.ok(shellJs.includes("toggle('is-scrolled'"));

  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const err = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.equal(idx, err, 'index.html and 404.html must remain byte-identical');
  assert.ok(idx.includes('css/app-mobile-polish.css'));
  assert.ok(
    idx.indexOf('css/app-mobile-polish.css') > idx.indexOf('css/music-player.css'),
    'app-mobile-polish.css must load after music-player.css & user-palette.css'
  );

  // Regression guard: #bnav.u041-host must override nd.css 5-column grid, and music slot must sit inline in header
  const lucianCss = fs.readFileSync(path.join(ROOT, 'css', 'lucian.css'), 'utf8');
  assert.ok(lucianCss.includes('grid-template-columns:none!important') && lucianCss.includes('display:flex!important'));
  const musicCss = fs.readFileSync(path.join(ROOT, 'css', 'music-player.css'), 'utf8');
  assert.ok(/\.hdr-music-slot\s*\{[^}]*position:\s*static/s.test(musicCss));
});

test('Phone video regressions: #416 scrollable thumb width, page-head column flex-basis, bottom dock curtain, and double safe-area calibration', async () => {
  const lucianCss = fs.readFileSync(path.join(ROOT, 'css', 'lucian.css'), 'utf8');
  const lucianJs = fs.readFileSync(path.join(ROOT, 'js', 'lucian-ui.js'), 'utf8');
  const polishCss = fs.readFileSync(path.join(ROOT, 'css', 'app-mobile-polish.css'), 'utf8');
  const mobileCss = fs.readFileSync(path.join(ROOT, 'css', 'mobile.css'), 'utf8');
  const learnJs = fs.readFileSync(path.join(ROOT, 'js', 'v-learn.js'), 'utf8');

  // 1. #416 thumb uses explicit --w + translate3d(--x) instead of right:var(--r) which breaks when scrollWidth > clientWidth
  assert.ok(lucianCss.includes('width:var(--w,0px)') && lucianCss.includes('translate3d(var(--x,4px),0,0)'));
  assert.ok(!lucianCss.includes('right:var(--r,4px)'));
  assert.ok(lucianJs.includes("setProperty('--w', b.offsetWidth + 'px')"));
  assert.ok(lucianJs.includes('scrollActiveIntoStrip'));

  // 2. #/learn progress bar no longer injects inline flex: 0 1 280px that turns into 280px vertical height in column mode
  assert.ok(learnJs.includes("class: 'page-head-prog'"));
  assert.ok(!learnJs.includes("flex: '0 1 280px'"));
  assert.ok(/\.page-head\s*>\s*\*\s*\{[^}]*flex:\s*0\s+0\s+auto\s*!important/s.test(polishCss));

  // 3. Bottom dock curtain prevents buttons/headings from peeking beneath .u041-bar
  assert.ok(lucianCss.includes('.bnav.u041-host::before'));

  // 4. mobile.css routes .hdr/.bnav safe padding through calibrated --sat/--sab variables
  assert.ok(/\.hdr\s*\{[^}]*padding-top:\s*var\(--sat,\s*0px\)/s.test(mobileCss));

  // 5. Calibrate safe-area across Expo, Dynamic Island / Notch WebClips, Display Zoom, fullscreen PWA, and regular Safari
  const MTMobileShell = (await import('../js/mt-mobile-shell.js')).default;
  assert.equal(typeof MTMobileShell.calibrateSafeAreaInsets, 'function');

  function makeMockEnv({ ua, screenW = 393, screenH = 852, innerW = 393, innerH = 780, lvh = 0, sat = 50, sab = 34, expo = false }) {
    const attrs = new Map();
    const styles = new Map();
    const rootEl = {
      clientWidth: innerW,
      clientHeight: innerH,
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      getAttribute: (k) => attrs.get(k) || null,
      style: {
        setProperty: (k, v) => styles.set(k, String(v)),
        removeProperty: (k) => styles.delete(k),
        getPropertyValue: (k) => styles.get(k) || '',
      },
    };
    let probeEl = null;
    const doc = {
      documentElement: rootEl,
      body: { appendChild: (el) => { probeEl = el; } },
      getElementById: (id) => (id === 'mt-safe-area-probe' ? probeEl : null),
      createElement: () => ({ id: '', style: {}, setAttribute: () => {} }),
    };
    const effLvh = lvh || innerH;
    const win = {
      MT_EXPO_APP: expo,
      navigator: { userAgent: ua, platform: 'iPhone', maxTouchPoints: 5 },
      location: { protocol: 'https:', hostname: 'mathtutor-thptnd.vercel.app' },
      screen: { width: screenW, height: screenH },
      innerWidth: innerW,
      innerHeight: innerH,
      getComputedStyle: () => ({ paddingTop: `${sat}px`, paddingBottom: `${sab}px`, height: `${effLvh}px` }),
      document: doc,
    };
    return { win, doc, attrs, styles };
  }

  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

  // Case A1: Pre-inset .mobileconfig WebClip on Dynamic Island iPhone 15/16 (screen 852, lvh 780, sat=59, sab=34)
  // Must keep remSat = 19px (so 45 + 19 = 64pt clears 48-51pt Dynamic Island) while zeroing redundant bottom inset
  const clipDynamic = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 780, lvh: 780, sat: 59, sab: 34 });
  const resDynamic = MTMobileShell.calibrateSafeAreaInsets(clipDynamic.win, clipDynamic.doc);
  assert.equal(resDynamic.handled, 'both');
  assert.equal(clipDynamic.styles.get('--sat'), '19px');
  assert.equal(clipDynamic.styles.get('--sab'), '0px');

  // Case A2: Pre-inset .mobileconfig WebClip on Notch iPhone 12/13/14 (screen 844, lvh 774, sat=47, sab=34)
  // Keeps compact 7px top buffer (45 + 7 = 52pt below 34pt Notch) instead of double 94pt white forehead
  const clipNotch = makeMockEnv({ ua: iosUa, screenW: 390, screenH: 844, innerW: 390, innerH: 774, lvh: 774, sat: 47, sab: 34 });
  const resNotch = MTMobileShell.calibrateSafeAreaInsets(clipNotch.win, clipNotch.doc);
  assert.equal(resNotch.handled, 'both');
  assert.equal(clipNotch.styles.get('--sat'), '7px');
  assert.equal(clipNotch.styles.get('--sab'), '0px');

  // Case B1: Edge-to-edge fullscreen PWA even when innerHeight reports unobscured 759 < 852 while 100lvh is 852
  const full = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 759, lvh: 852, sat: 59, sab: 34 });
  const resFull = MTMobileShell.calibrateSafeAreaInsets(full.win, full.doc);
  assert.equal(resFull.handled, 'none');
  assert.equal(full.styles.has('--sat'), false);
  assert.equal(full.styles.has('--sab'), false);

  // Case B2: iPhone with Display Zoom ON (screen 393x852, zoomed viewport 320x694, sat=48) -> must NOT strip --sat!
  const zoomed = makeMockEnv({ ua: iosUa, screenW: 393, screenH: 852, innerW: 320, innerH: 694, lvh: 694, sat: 48, sab: 28 });
  const resZoom = MTMobileShell.calibrateSafeAreaInsets(zoomed.win, zoomed.doc);
  assert.equal(resZoom.handled, 'none');
  assert.equal(zoomed.styles.has('--sat'), false);

  // Case C: Regular Mobile Safari tab (screen 852, WebView 715, sat=0, sab=34) -> keeps bottom inset
  const saf = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 715, lvh: 797, sat: 0, sab: 34 });
  const resSaf = MTMobileShell.calibrateSafeAreaInsets(saf.win, saf.doc);
  assert.equal(resSaf.handled, 'none');
  assert.equal(saf.styles.has('--sab'), false);

  // Case D: Expo React Native SafeAreaView -> zeroes all 4 insets immediately
  const ex = makeMockEnv({ ua: iosUa, expo: true, screenH: 852, innerH: 759, lvh: 759, sat: 59, sab: 34 });
  const resEx = MTMobileShell.calibrateSafeAreaInsets(ex.win, ex.doc);
  assert.equal(resEx.handled, 'both');
  assert.equal(ex.styles.get('--sat'), '0px');
  assert.equal(ex.styles.get('--sab'), '0px');

  // CSS must NOT force --sat: 0px !important on [data-safe-inset-handled] (only on [data-app-shell="expo"])
  assert.ok(!polishCss.includes('html[data-safe-inset-handled="both"] {\n  --sat: 0px !important;'));
  assert.ok(!/data-safe-inset-handled[^\n{]*\{\s*--sat:\s*0px\s*!important/s.test(polishCss));
});

test('Appllama mobile laws: sheet physics, edge swipe-back grammar, haptics, one-way doors, HIG Inset Grouped lists, and mobile card tables', async () => {
  const MTMobileShell = (await import('../js/mt-mobile-shell.js')).default;
  const polishCss = fs.readFileSync(path.join(ROOT, 'css', 'app-mobile-polish.css'), 'utf8');
  const coreJs = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const examJs = fs.readFileSync(path.join(ROOT, 'js', 'v-exam.js'), 'utf8');
  const miscJs = fs.readFileSync(path.join(ROOT, 'js', 'v-misc.js'), 'utf8');
  const lbJs = fs.readFileSync(path.join(ROOT, 'js', 'v-leaderboards.js'), 'utf8');
  const learnJs = fs.readFileSync(path.join(ROOT, 'js', 'v-learn.js'), 'utf8');

  // 1. Sheet gesture physics: rubber-band upward pull & projected momentum flick commit
  assert.equal(MTMobileShell.rubberBandSheetOffset(100), 100);
  assert.equal(MTMobileShell.rubberBandSheetOffset(-100), -18);
  assert.equal(MTMobileShell.shouldCommitSheetDismiss(30, 0.05, 400), false); // short slow drag snaps back
  assert.equal(MTMobileShell.shouldCommitSheetDismiss(140, 0.05, 400), true); // deep drag (>30% height) dismisses
  assert.equal(MTMobileShell.shouldCommitSheetDismiss(38, 0.85, 400), true); // fast flick commits even on short drag
  assert.equal(MTMobileShell.shouldCommitSheetDismiss(10, 0.9, 400), false); // micro-jitter <=18px never dismisses

  // 2. Left-edge swipe-back route hierarchy: blocks peer tabs, 3D world, auth walls, and active exam attempts
  assert.equal(MTMobileShell.resolveParentHash('#/'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/learn'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/exams'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/remedial'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/attempt/42'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/world'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/login'), null);
  assert.equal(MTMobileShell.resolveParentHash('#/lesson/12-c1-b1'), '#/learn');
  assert.equal(MTMobileShell.resolveParentHash('#/exam/9'), '#/exams');
  assert.equal(MTMobileShell.resolveParentHash('#/result/9'), '#/exams');
  assert.equal(MTMobileShell.resolveParentHash('#/exams/new'), '#/exams');
  assert.equal(MTMobileShell.resolveParentHash('#/remedial/drill-1'), '#/remedial');
  assert.equal(MTMobileShell.resolveParentHash('#/forum/post/abc'), '#/forum');
  assert.equal(MTMobileShell.resolveParentHash('#/formulas'), '#/');

  // 3. Haptics punctuation respects prefers-reduced-motion and posts to Expo / vibrates on mobile
  const posted = [];
  let vibrated = null;
  const rmWin = {
    matchMedia: () => ({ matches: true }),
    ReactNativeWebView: { postMessage: (s) => posted.push(s) },
    navigator: { vibrate: (p) => { vibrated = p; return true; } },
  };
  assert.equal(MTMobileShell.haptic('selection', rmWin), false);
  assert.equal(posted.length, 0);
  assert.equal(vibrated, null);

  const okWin = {
    matchMedia: () => ({ matches: false }),
    ReactNativeWebView: { postMessage: (s) => posted.push(JSON.parse(s)) },
    navigator: { vibrate: (p) => { vibrated = p; return true; } },
  };
  assert.equal(MTMobileShell.haptic('selection', okWin), true);
  assert.equal(posted[0].type, 'haptic');
  assert.equal(posted[0].kind, 'selection');
  assert.equal(vibrated, 6);

  // 4. Navigation laws: peer tab fade vs push/pop, active tab re-tap scroll-to-top, and App.replace one-way doors
  assert.ok(coreJs.includes('App.replace = function'));
  assert.ok(coreJs.includes('App.navigateBack = function'));
  assert.ok(coreJs.includes("setAttribute('data-nav-dir', navDir)"));
  assert.ok(coreJs.includes("scrollTo({ top: 0, behavior: 'smooth' })"));
  assert.ok(examJs.includes("(App.replace || App.go)('#/result/' + p.id)"));
  assert.ok(miscJs.includes('var navReplace = App.replace || App.go'));

  // 5. Apple HIG Inset Grouped Menu & Press Feedback Law (list rows highlight without scaling; buttons scale 0.97)
  assert.ok(coreJs.includes("class: 'more-group'") && coreJs.includes("class: 'more-ic'") && coreJs.includes("class: 'more-chv'"));
  assert.ok(learnJs.includes("class: 'les-chv'"));
  assert.ok(polishCss.includes('transform: scale(0.97)'));
  assert.ok(/\.les:active[\s\S]*?transform:\s*none\s*!important/s.test(polishCss));
  assert.ok(/\.sheet\s+\.more-group\s+a:active[\s\S]*?transform:\s*none\s*!important/s.test(polishCss));

  // 6. Multi-column list tables adapt into mobile stacked cards on <= 639px
  assert.ok(examJs.includes("class: 't m-stack-tbl'"));
  assert.ok(lbJs.includes("class: 't lb-table m-stack-tbl'"));
  assert.ok(polishCss.includes('table.t.m-stack-tbl td[data-label]::before'));
});
