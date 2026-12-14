/*
 * MTGraph.analyze(src) — khảo sát hàm số y=f(x) bằng số, bám các dạng trong đề cương Toán 12:
 * bậc 3, bậc 4 trùng phương, (ax+b)/(cx+d), (ax²+bx+c)/(dx+e)… Trả về cực trị, tiệm cận (đứng/ngang/xiên),
 * giao với trục, tâm đối xứng, khoảng đơn điệu và một "bản vẽ" (figure) cho App.figure().
 * Mọi kết quả là xấp xỉ số, được làm tròn về số "đẹp" khi sai số rất nhỏ — người học nên đối chiếu bằng đạo hàm.
 */
(function (root) {
  'use strict';
  var ME = root.MathExpr || (typeof require !== 'undefined' ? require('./mathexpr.js') : null);

  function nice(v) {
    if (!isFinite(v)) return v;
    var r = Math.round(v);
    if (Math.abs(v - r) < 1e-6) return r;
    for (var q = 2; q <= 12; q++) { var p = Math.round(v * q); if (Math.abs(v - p / q) < 1e-6) return p / q; }
    return Math.round(v * 10000) / 10000;
  }
  function str(v) {
    if (v === Infinity) return '+∞'; if (v === -Infinity) return '−∞';
    v = nice(v); if (Number.isInteger(v)) return String(v).replace('-', '−');
    for (var q = 2; q <= 12; q++) { var p = Math.round(v * q); if (Math.abs(v - p / q) < 1e-9) return (String(p).replace('-', '−')) + '/' + q; }
    return String(v).replace('-', '−').replace('.', ',');
  }
  function tex(v) {
    if (v === Infinity) return '+\\infty'; if (v === -Infinity) return '-\\infty';
    v = nice(v); if (Number.isInteger(v)) return String(v);
    for (var q = 2; q <= 12; q++) { var p = Math.round(v * q); if (Math.abs(v - p / q) < 1e-9) return (p < 0 ? '-' : '') + '\\dfrac{' + Math.abs(p) + '}{' + q + '}'; }
    return String(v);
  }

  function analyze(src) {
    src = String(src || '').trim().replace(/^y\s*=\s*/i, '').replace(/,/g, '.').replace(/−/g, '-').replace(/\u00d7/g, '*').replace(/\u00f7/g, '/');
    if (!src) throw new Error('Hãy nhập hàm số, ví dụ: x^3-3x+1');
    if (src.length > 200) throw new Error('Biểu thức quá dài.');
    var f = ME.toFunction(src, 'x');
    var ok = function (v) { return typeof v === 'number' && isFinite(v); };
    var probe = 0; for (var t = -3; t <= 3; t += 0.37) if (ok(f(t))) probe++;
    if (!probe) throw new Error('Không tính được giá trị hàm số. Hãy kiểm tra cú pháp (dùng x làm biến, ^ cho lũy thừa, / cho phân số).');
    var D = function (x) { var h = 1e-5 * (1 + Math.abs(x)); return (f(x + h) - f(x - h)) / (2 * h); };

    // ---- tiệm cận đứng: điểm làm |f| bùng nổ
    var STEP = 0.01, LIM = 40, N = Math.round(2 * LIM / STEP), xs = [], ys = [];
    for (var i = 0; i <= N; i++) { var x = -LIM + i * STEP; xs.push(x); ys.push(f(x)); }
    var poles = [];
    for (i = 1; i < N; i++) {
      var bad = !ok(ys[i]) || Math.abs(ys[i]) > 1e4;
      if (!bad) continue;
      // gom nhóm các mẫu liên tiếp bất thường
      var j = i; while (j + 1 < N && (!ok(ys[j + 1]) || Math.abs(ys[j + 1]) > 1e4)) j++;
      var c = (xs[i] + xs[j]) / 2;
      // tinh chỉnh: tìm điểm có |f| lớn nhất quanh nhóm bằng chia nhỏ
      var best = c, bv = -1; for (var k = -60; k <= 60; k++) { var xx = c + k * 0.0005, vv = f(xx); var m = ok(vv) ? Math.abs(vv) : 1e12; if (m > bv) { bv = m; best = xx; } }
      var pn = nice(best);
      var fa = f(pn + 1e-4), fb = f(pn - 1e-4), fa2 = f(pn + 0.3), fb2 = f(pn - 0.3);
      var blowA = ok(fa) && Math.abs(fa) > 50 && Math.abs(fa) > 20 * (1 + (ok(fa2) ? Math.abs(fa2) : 0)), blowB = ok(fb) && Math.abs(fb) > 50 && Math.abs(fb) > 20 * (1 + (ok(fb2) ? Math.abs(fb2) : 0));
      if (blowA && blowB && !poles.some(function (p) { return Math.abs(p - pn) < 0.02; })) poles.push(pn);
      i = j;
    }
    var nearPole = function (x) { return poles.some(function (p) { return Math.abs(x - p) < 0.03; }); };

    // ---- cực trị: đổi dấu của f'
    var crit = [], prevG = null, prevX = null;
    for (i = 0; i <= N; i++) {
      x = xs[i]; if (nearPole(x) || !ok(ys[i])) { prevG = null; continue; }
      var g = D(x); if (!ok(g)) { prevG = null; continue; }
      if (Math.abs(g) < 1e-9) { continue; }
      if (prevG !== null && prevG !== 0 && ((prevG > 0 && g < 0) || (prevG < 0 && g > 0)) && Math.abs(ys[i] - ys[i - 1]) < 1e3) {
        var a = prevX, b = x, ga = prevG; for (k = 0; k < 60; k++) { var mid = (a + b) / 2, gm = D(mid); if ((ga > 0) === (gm > 0)) { a = mid; ga = gm; } else b = mid; }
        var x0 = nice((a + b) / 2), y0 = nice(f(x0));
        if (!crit.some(function (cc) { return Math.abs(cc.x - x0) < 0.02; })) crit.push({ x: x0, y: y0, kind: prevG > 0 ? 'max' : 'min' });
      }
      prevG = g; prevX = x;
    }
    crit.sort(function (p, q) { return p.x - q.x; });

    // ---- giao trục
    var roots = [], pv = null, px = null;
    for (i = 0; i <= N; i++) {
      x = xs[i]; var y = ys[i]; if (!ok(y) || nearPole(x)) { pv = null; continue; }
      if (pv !== null && ((pv < 0 && y > 0) || (pv > 0 && y < 0)) && Math.abs(y - pv) < 1e3) {
        var lo = px, hi = x, fl = pv; for (k = 0; k < 60; k++) { var md = (lo + hi) / 2, fm = f(md); if ((fl > 0) === (fm > 0)) { lo = md; fl = fm; } else hi = md; }
        var r0 = nice((lo + hi) / 2); if (!roots.some(function (r) { return Math.abs(r - r0) < 0.02; })) roots.push(r0);
      } else if (y === 0 && !roots.some(function (r) { return Math.abs(r - x) < 0.02; })) roots.push(nice(x));
      pv = y; px = x;
    }
    crit.forEach(function (c) { if (Math.abs(c.y) < 1e-7 && !roots.some(function (r) { return Math.abs(r - c.x) < 0.02; })) roots.push(c.x); });
    roots.sort(function (p, q) { return p - q; });
    var y0v = f(0), yint = ok(y0v) ? nice(y0v) : null;

    // ---- giới hạn ở vô cực, tiệm cận ngang/xiên
    function endBehavior(sign) {
      var X1 = sign * 1e6, X2 = sign * 2e6, v1 = f(X1), v2 = f(X2);
      if (!ok(v1) || !ok(v2)) return { kind: 'undef' };
      if (Math.abs(v1 - v2) < 1e-4 * (1 + Math.abs(v1))) return { kind: 'horizontal', y: nice(v2) };
      var m = (v2 - v1) / (X2 - X1), n = v2 - m * X2;
      var X3 = sign * 4e6, v3 = f(X3), pred = m * X3 + n;
      if (Math.abs(m) > 1e-5 && Math.abs(m) < 1e4 && Math.abs(v3 - pred) < 1e-3 * (1 + Math.abs(v3)) && Math.abs(v3 - pred) < 1e-2) return { kind: 'slant', m: nice(m), n: nice(n) };
      return { kind: 'infinite', sign: v2 > 0 ? 1 : -1 };
    }
    var left = endBehavior(-1), right = endBehavior(1), asym = [];
    poles.forEach(function (p) { asym.push({ x: p }); });
    [left, right].forEach(function (e) {
      if (e.kind === 'horizontal' && !asym.some(function (a) { return a.y === e.y; })) asym.push({ y: e.y });
      if (e.kind === 'slant' && !asym.some(function (a) { return a.m === e.m && a.n === e.n; })) asym.push({ m: e.m, n: e.n });
    });

    // ---- tâm đối xứng
    var cands = [];
    if (crit.length === 2) cands.push([(crit[0].x + crit[1].x) / 2, (crit[0].y + crit[1].y) / 2]);
    if (poles.length === 1) { var ha = asym.filter(function (a) { return typeof a.y === 'number'; })[0], sl = asym.filter(function (a) { return typeof a.m === 'number'; })[0]; if (ha) cands.push([poles[0], ha.y]); if (sl) cands.push([poles[0], sl.m * poles[0] + sl.n]); }
    if (!crit.length && !poles.length) { var x1 = -1, x2 = 1; var d2 = function (x) { var h = 1e-3; return (f(x + h) - 2 * f(x) + f(x - h)) / (h * h); }; var lo2 = -20, hi2 = 20; if (d2(lo2) * d2(hi2) < 0) { for (k = 0; k < 60; k++) { var md2 = (lo2 + hi2) / 2; if ((d2(lo2) > 0) === (d2(md2) > 0)) lo2 = md2; else hi2 = md2; } cands.push([(lo2 + hi2) / 2, f((lo2 + hi2) / 2)]); } }
    var center = null;
    cands.forEach(function (cd) {
      if (center) return; var cx = nice(cd[0]), cy = nice(cd[1]);
      if ([0.4, 1.3, 2.7].every(function (hh) { var s = f(cx + hh) + f(cx - hh); return ok(s) && Math.abs(s - 2 * cy) < 1e-5 * (1 + Math.abs(cy) + Math.abs(f(cx + hh))); })) center = { x: cx, y: cy };
    });
    // đối xứng qua trục tung (hàm chẵn)
    var even = [0.7, 1.9, 3.3].every(function (hh) { var a1 = f(hh), a2 = f(-hh); return ok(a1) && ok(a2) && Math.abs(a1 - a2) < 1e-8 * (1 + Math.abs(a1)); });

    // ---- đơn điệu
    var bounds = crit.map(function (c) { return c.x; }).concat(poles).sort(function (p, q) { return p - q; });
    var edges = [-Infinity].concat(bounds, [Infinity]), mono = [];
    for (i = 0; i < edges.length - 1; i++) {
      var A = edges[i], Bb = edges[i + 1], mx = A === -Infinity ? (Bb === Infinity ? 0 : Bb - 3) : (Bb === Infinity ? A + 3 : (A + Bb) / 2);
      var dd = D(mx); if (!(ok(dd) && Math.abs(dd) > 1e-9)) dd = D(A === -Infinity || Bb === Infinity ? mx + 0.37 : A + (Bb - A) / 3); if (ok(dd) && Math.abs(dd) > 1e-9) mono.push({ lo: A, hi: Bb, dir: dd > 0 ? 'inc' : 'dec' });
    }

    // ---- khung nhìn
    var inter = crit.map(function (c) { return c.x; }).concat(poles, roots); if (center) inter.push(center.x);
    var xmin = -5, xmax = 5;
    if (inter.length) { xmin = Math.min.apply(null, inter) - 2; xmax = Math.max.apply(null, inter) + 2; }
    xmin = Math.min(xmin, -1); xmax = Math.max(xmax, 1);
    if (xmax - xmin < 7) { var cc2 = (xmin + xmax) / 2; xmin = cc2 - 3.5; xmax = cc2 + 3.5; }
    if (xmax - xmin > 40) { xmin = Math.max(xmin, -20); xmax = Math.min(xmax, 20); }
    xmin = Math.floor(xmin); xmax = Math.ceil(xmax);
    var vals = []; for (i = 0; i <= 400; i++) { var xv = xmin + (xmax - xmin) * i / 400; if (nearPole(xv) || poles.some(function (p) { return Math.abs(xv - p) < 0.35; })) continue; var yv = f(xv); if (ok(yv)) vals.push(yv); }
    var extra = crit.map(function (c) { return c.y; }); if (yint !== null) extra.push(yint);
    vals.sort(function (p, q) { return p - q; });
    var vlo = vals.length ? vals[Math.floor(vals.length * 0.03)] : -5, vhi = vals.length ? vals[Math.floor(vals.length * 0.97)] : 5;
    extra.forEach(function (e) { if (e < vlo) vlo = e; if (e > vhi) vhi = e; });
    asym.forEach(function (a) { if (typeof a.y === 'number') { if (a.y < vlo) vlo = a.y; if (a.y > vhi) vhi = a.y; } });
    if (vlo === vhi) { vlo -= 2; vhi += 2; }
    var padY = (vhi - vlo) * 0.15, ymin = vlo - padY, ymax = vhi + padY;
    if (!poles.length && crit.length) { // hàm đa thức có cực trị: khung vừa đủ quanh các cực trị, hai nhánh ra khỏi khung
      var ys0 = crit.map(function (c) { return c.y; }); if (yint !== null) ys0.push(yint); roots.forEach(function () {}); if (roots.length) ys0.push(0);
      var lo0 = Math.min.apply(null, ys0), hi0 = Math.max.apply(null, ys0), sp = Math.max(hi0 - lo0, 2), pd = Math.max(1.5, sp * 0.45);
      ymin = Math.floor(lo0 - pd); ymax = Math.ceil(hi0 + pd);
    }
    if (poles.length) { // khung đủ cao để hai nhánh áp sát tiệm cận đứng (cách đường dọc ≲ 0,8)
      var mid2 = vals.length ? vals[Math.floor(vals.length / 2)] : 0, dev = 0;
      poles.forEach(function (pp) { [-0.8, 0.8].forEach(function (dx) { var v = f(pp + dx); if (ok(v)) dev = Math.max(dev, Math.abs(v - mid2)); }); });
      var Hh = Math.max(4, Math.min(9, dev * 1.05)); ymin = Math.min(ymin, Math.floor(mid2 - Hh)); ymax = Math.max(ymax, Math.ceil(mid2 + Hh));
      if (ymax - ymin > 22) { ymin = Math.floor(mid2 - 11); ymax = Math.ceil(mid2 + 11); extra.forEach(function (e) { if (e < ymin) ymin = Math.floor(e - 1); if (e > ymax) ymax = Math.ceil(e + 1); }); }
    }
    // giới hạn một phía tại mỗi tiệm cận đứng
    var poleInfo = poles.map(function (pp) { var l = f(pp - 1e-6), r = f(pp + 1e-6); return { x: pp, left: ok(l) ? (l > 0 ? Infinity : -Infinity) : NaN, right: ok(r) ? (r > 0 ? Infinity : -Infinity) : NaN }; });

    var points = [], addPt = function (x, y, label) { if (!points.some(function (p) { return Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6; })) points.push({ x: x, y: y, label: label }); };
    crit.forEach(function (c) { addPt(c.x, c.y, (c.kind === 'max' ? 'CĐ' : 'CT') + '(' + str(c.x) + '; ' + str(c.y) + ')'); });
    if (center) addPt(center.x, center.y, 'I(' + str(center.x) + '; ' + str(center.y) + ')');
    if (yint !== null) addPt(0, yint, '(0; ' + str(yint) + ')');
    roots.slice(0, 4).forEach(function (r) { addPt(r, 0, str(r)); });
    var figure = { kind: 'graph', exprs: [src], xmin: xmin, xmax: xmax, ymin: ymin, ymax: ymax, asymptotes: asym, points: points };

    // ---- bảng biến thiên (khi không có tiệm cận đứng)
    var bbt = null;
    if (!poles.length && crit.length <= 4 && left.kind !== 'undef' && right.kind !== 'undef') {
      var lim = function (e, sign) { return e.kind === 'horizontal' ? tex(e.y) : e.kind === 'slant' ? (e.m * sign > 0 ? '+' : '-') + '\\infty' : (e.sign > 0 ? '+' : '-') + '\\infty'; };
      var xsB = [null].concat(crit.map(function (c) { return c.x; }), [null]), ysB = [lim(left, -1)].concat(crit.map(function (c) { return tex(c.y); }), [lim(right, 1)]);
      bbt = { kind: 'bbt', xs: xsB, ys: ysB, dirs: mono.map(function (m) { return m.dir === 'inc' ? '+' : '-'; }) };
      if (bbt.dirs.length !== xsB.length - 1) bbt = null
      
      
      ;
    }
    return { src: src, crit: crit, poles: poles, poleInfo: poleInfo, roots: roots, yint: yint, left: left, right: right, asymptotes: asym, center: center, even: even, mono: mono, figure: figure, bbt: bbt, fmt: { str: str, tex: tex } };
  }
  root.MTGraph = { analyze: analyze, nice: nice, str: str, tex: tex };
  if (typeof module !== 'undefined') module.exports = root.MTGraph;
})(typeof window !== 'undefined' ? window : globalThis);
