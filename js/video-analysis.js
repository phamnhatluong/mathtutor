/**
 * MTVideo — phân tích VIDEO đã quay sẵn ngay trong trình duyệt (thay cho video_analyzer.py của alert2.0).
 * Dùng chính bộ luật của js/pose-proctor.js (quay ra sau / liếc sang bên / cúi). Video được đọc cục bộ bằng
 * URL.createObjectURL: KHÔNG tải lên máy chủ nào; ảnh minh chứng chỉ là ảnh nhỏ nằm trong bộ nhớ trang
 * (mất khi đóng/tải lại trang, trừ khi người dùng tự tải báo cáo về).
 *
 * Giữ đúng tham số của bản Python (config.py): ~6 khung/giây, cooldown 3 s cho CÙNG một người (theo thời gian
 * TRONG video), tối đa 60 ảnh minh chứng, tối đa 8 người/khung. Phần thuần logic (createScanner) kiểm thử được bằng Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.MTVideo = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  var CFG = { fps: 6, cooldownSec: 3, maxSnapshots: 60, maxPeople: 8, thumbWidth: 360, seekTimeoutMs: 15000 };

  function timecode(sec) {
    sec = Math.max(0, Math.floor(sec)); var m = Math.floor(sec / 60), s = sec % 60, h = Math.floor(m / 60); m = m % 60;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? p(h) + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
  }

  /** Lõi thuần: nhận từng khung (thời điểm trong video + lý do của từng người) → sự kiện + báo cáo. Tương đương vòng lặp của analyze_video. */
  function createScanner(opts) {
    opts = opts || {};
    var cool = opts.cooldownSec != null ? opts.cooldownSec : CFG.cooldownSec, maxSnap = opts.maxSnapshots != null ? opts.maxSnapshots : CFG.maxSnapshots;
    var last = {}, events = [], counts = {}, analyzed = 0, snaps = 0;
    return {
      frame: function (timeSec, frameIndex, peopleReasons) {
        analyzed++; var out = [];
        (peopleReasons || []).forEach(function (reasons, pi) {
          if (!reasons || !reasons.length) return;
          var seen = last[pi] === undefined ? -1e9 : last[pi];
          if (!(timeSec - seen >= cool)) return;
          last[pi] = timeSec;
          reasons.forEach(function (r) { counts[r] = (counts[r] || 0) + 1; });
          var wantSnapshot = snaps < maxSnap; if (wantSnapshot) snaps++;
          var ev = { time_sec: Math.round(timeSec * 100) / 100, timecode: timecode(timeSec), frame_index: frameIndex, person_index: pi, reasons: reasons.slice(), wantSnapshot: wantSnapshot, thumb: null };
          events.push(ev); out.push(ev);
        });
        return out;
      },
      report: function (durationSec, fps) {
        var minutes = durationSec > 0 ? durationSec / 60 : 0;
        return { duration_sec: Math.round(durationSec * 100) / 100, duration_timecode: timecode(durationSec), fps: fps, analyzed_frames: analyzed, total_alerts: events.length,
          alerts_per_minute: minutes > 0 ? Math.round(events.length / minutes * 100) / 100 : 0, reason_counts: counts, events: events };
      }
    };
  }

  /** Báo cáo → CSV (không kèm ảnh). Ô bắt đầu bằng = + - @ được tiền tố ' để tránh bị Excel hiểu là công thức. */
  function toCsv(rep, fileName) {
    var q = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var rows = [['Tệp', 'Mốc thời gian', 'Giây', 'Người số', 'Dấu hiệu']];
    rep.events.forEach(function (e) { rows.push([fileName || '', e.timecode, e.time_sec, e.person_index + 1, e.reasons.join('; ')]); });
    return '\ufeff' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n');
  }
  function toJson(rep, fileName) {
    var c = JSON.parse(JSON.stringify(rep, function (k, v) { return k === 'thumb' || k === 'wantSnapshot' ? undefined : v; }));
    c.file = fileName || ''; c.note = 'Chỉ là gợi ý từ nhận diện tư thế, không phải kết luận gian lận.'; return JSON.stringify(c, null, 2);
  }

  // ------------------------------------------------------------ phần dùng trình duyệt
  function waitEvent(el, ok, ms, signal) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { clean(); reject(new Error('Quá thời gian chờ video (' + ok + ')')); }, ms);
      function done() { clean(); resolve(); }
      function bad() { clean(); reject(new Error('Trình duyệt không đọc được video này. Hãy dùng MP4 (H.264) hoặc WebM.')); }
      function abort() { clean(); reject(Object.assign(new Error('Đã dừng'), { aborted: true })); }
      function clean() { clearTimeout(t); el.removeEventListener(ok, done); el.removeEventListener('error', bad); if (signal) signal.removeEventListener('abort', abort); }
      el.addEventListener(ok, done); el.addEventListener('error', bad); if (signal) signal.addEventListener('abort', abort);
    });
  }

  /**
   * Phân tích một File video. opts: { onProgress(frac, info), signal }.
   * Duyệt bằng cách tua tới từng mốc 1/fps giây rồi nhận diện (chính xác theo thời gian, không phụ thuộc tốc độ phát).
   */
  function analyzeFile(file, opts) {
    opts = opts || {}; var signal = opts.signal, P = root.MTPose;
    if (!P || !P.createLandmarker) return Promise.reject(new Error('Chưa nạp bộ nhận diện tư thế.'));
    var url = URL.createObjectURL(file), video = document.createElement('video'), landmarker = null;
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
    var canvas = document.createElement('canvas');
    function cleanup() { try { if (landmarker) landmarker.close(); } catch (_) {} video.removeAttribute('src'); try { video.load(); } catch (_) {} URL.revokeObjectURL(url); }
    return waitEvent(video, 'loadedmetadata', CFG.seekTimeoutMs, signal).then(function () {
      var dur = video.duration;
      if (!isFinite(dur) || dur <= 0) throw new Error('Không xác định được thời lượng video (video ghi trực tiếp thường thiếu thông tin này). Hãy dùng tệp MP4/WebM hoàn chỉnh.');
      return Promise.all([
        P.createLandmarker(CFG.maxPeople),
        P.createObjectDetector ? P.createObjectDetector().catch(function () { return null; }) : Promise.resolve(null)
      ]).then(function (models) {
        landmarker = models[0];
        var objDet = models[1];
        var sc = createScanner(), step = 1 / CFG.fps, total = Math.max(1, Math.floor(dur / step)), k = 0, started = Date.now();
        function seek(t) {
          if (Math.abs(video.currentTime - t) < 0.001 && video.readyState >= 2) return Promise.resolve();
          var w = waitEvent(video, 'seeked', CFG.seekTimeoutMs, signal); video.currentTime = t; return w;
        }
        function snap(ev, phones) {
          var w = video.videoWidth || 640, h = video.videoHeight || 480, tw = Math.min(CFG.thumbWidth, w), scale = tw / Math.max(1, w);
          canvas.width = tw; canvas.height = Math.round(tw * h / w);
          var ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          (phones || []).forEach(function (ph) {
            if (!ph || !ph.box) return;
            ctx.strokeStyle = '#DC2626'; ctx.lineWidth = 2.5;
            ctx.strokeRect(Math.round(ph.box.x * scale), Math.round(ph.box.y * scale), Math.round(ph.box.width * scale), Math.round(ph.box.height * scale));
          });
          try { ev.thumb = canvas.toDataURL('image/jpeg', 0.65); } catch (_) {}
        }
        function next() {
          if (signal && signal.aborted) throw Object.assign(new Error('Đã dừng'), { aborted: true });
          if (k > total) return sc.report(dur, CFG.fps);
          var t = Math.min(k * step, Math.max(0, dur - 0.05));
          return seek(t).then(function () {
            var w = video.videoWidth || 640, h = video.videoHeight || 480, res, phones = [];
            try { res = landmarker.detectForVideo(video, Math.round(k * 1000 / CFG.fps)); } catch (e) { res = { landmarks: [] }; }
            if (objDet && typeof objDet.detect === 'function' && (k % 2 === 0)) {
              try { phones = P.extractPhoneDetections(objDet.detect(video), w, h); } catch (_) { phones = []; }
            }
            var people = (res && res.landmarks || []).map(function (lm) { return P.analyze(lm, w, h).reasons; });
            if (phones.length) {
              if (people.length) people[0] = ['sử dụng điện thoại'].concat(people[0]);
              else people.push(['sử dụng điện thoại']);
            }
            sc.frame(t, k, people).forEach(function (ev) { if (ev.wantSnapshot) snap(ev, phones); });
            k++; if (opts.onProgress && (k % 3 === 0 || k > total)) { var el = (Date.now() - started) / 1000; opts.onProgress(Math.min(1, k / (total + 1)), { analyzed: k, total: total + 1, etaSec: k > 5 ? el / k * (total + 1 - k) : null }); }
            return next();
          });
        }
        return next();
      });
    }).then(function (r) { cleanup(); return r; }, function (e) { cleanup(); throw e; });
  }

  return { CFG: CFG, timecode: timecode, createScanner: createScanner, toCsv: toCsv, toJson: toJson, analyzeFile: analyzeFile };
});
