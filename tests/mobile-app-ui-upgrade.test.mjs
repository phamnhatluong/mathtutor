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

  // 5. Calibrate safe-area across Expo, pre-inset iOS WebClip, true fullscreen PWA, and regular Safari
  const MTMobileShell = (await import('../js/mt-mobile-shell.js')).default;
  assert.equal(typeof MTMobileShell.calibrateSafeAreaInsets, 'function');

  function makeMockEnv({ ua, screenW = 393, screenH = 852, innerW = 393, innerH = 780, sat = 50, sab = 34, expo = false }) {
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
    const win = {
      MT_EXPO_APP: expo,
      navigator: { userAgent: ua, platform: 'iPhone', maxTouchPoints: 5 },
      location: { protocol: 'https:', hostname: 'mathtutor-thptnd.vercel.app' },
      screen: { width: screenW, height: screenH },
      innerWidth: innerW,
      innerHeight: innerH,
      getComputedStyle: () => ({ paddingTop: `${sat}px`, paddingBottom: `${sab}px` }),
      document: doc,
    };
    return { win, doc, attrs, styles };
  }

  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

  // Case A: Pre-inset iOS .mobileconfig WebClip (screen 852, WebView 780, leaked sat=50, sab=34) -> zeroes both
  const clip = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 780, sat: 50, sab: 34 });
  const resClip = MTMobileShell.calibrateSafeAreaInsets(clip.win, clip.doc);
  assert.equal(resClip.handled, 'both');
  assert.equal(clip.styles.get('--sat'), '0px');
  assert.equal(clip.styles.get('--sab'), '0px');

  // Case B: True edge-to-edge fullscreen PWA (screen 852, WebView 852, sat=59, sab=34) -> keeps native insets
  const full = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 852, sat: 59, sab: 34 });
  const resFull = MTMobileShell.calibrateSafeAreaInsets(full.win, full.doc);
  assert.equal(resFull.handled, 'none');
  assert.equal(full.styles.has('--sat'), false);
  assert.equal(full.styles.has('--sab'), false);

  // Case C: Regular Mobile Safari tab (screen 852, WebView 715, sat=0, sab=34) -> keeps bottom inset
  const saf = makeMockEnv({ ua: iosUa, screenH: 852, innerH: 715, sat: 0, sab: 34 });
  const resSaf = MTMobileShell.calibrateSafeAreaInsets(saf.win, saf.doc);
  assert.equal(resSaf.handled, 'none');
  assert.equal(saf.styles.has('--sab'), false);

  // Case D: Expo React Native SafeAreaView -> zeroes all 4 insets immediately
  const ex = makeMockEnv({ ua: iosUa, expo: true, screenH: 852, innerH: 759, sat: 59, sab: 34 });
  const resEx = MTMobileShell.calibrateSafeAreaInsets(ex.win, ex.doc);
  assert.equal(resEx.handled, 'both');
  assert.equal(ex.styles.get('--sat'), '0px');
  assert.equal(ex.styles.get('--sab'), '0px');
});
