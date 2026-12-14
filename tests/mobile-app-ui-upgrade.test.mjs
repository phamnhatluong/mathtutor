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
