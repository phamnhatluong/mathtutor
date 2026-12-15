/**
 * MTPose — nhận diện tư thế bằng camera NGAY TRONG TRÌNH DUYỆT, hỗ trợ giám sát thi.
 * Port từ repo alert2.0 (pose_engine.py: analyze_person_pose) — cùng ngưỡng, cùng 3 luật:
 *   quay ra sau | liếc sang nhìn bài | cúi xuống.
 *
 * Khác bản Python (có chủ ý, theo nguyên tắc của MathTutor):
 *  - Hình ảnh KHÔNG rời khỏi máy học sinh, KHÔNG ghi hình, KHÔNG chụp ảnh minh chứng.
 *    Chỉ ghi tên sự kiện + thời điểm + thời lượng vào nhật ký thi (cùng chuỗi băm với các sự kiện khác).
 *  - Chỉ báo khi tình trạng KÉO DÀI ≥ sustainMs (bản Python báo từng khung hình) và có thời gian nghỉ (cooldown)
 *    giữa hai lần báo cùng loại → bớt báo nhầm do cử động thoáng qua.
 *  - Mọi sự kiện có mức "notice" (không tính vào số cảnh báo của quy chế). Không kết luận gian lận.
 *  - Chạy bằng CPU (WASM), không cần GPU; chạy ~4 khung/giây.
 *
 * Phần thuần logic (analyze, createTracker) không đụng DOM nên kiểm thử được bằng Node: tests/pose-proctor.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.MTPose = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var CFG = {
    kptConf: 0.4,        // = KPT_CONF_THRESH (config.py)
    glanceFace: 0.12,    // face_span > 0.12 * body_w
    glanceNose: 0.12,    // nose_offset > 0.12 * body_w
    bowRatio: 0.10,      // nose_y > shoulder_mid_y + 0.10 * body_h
    sampleMs: 250,       // ~4 khung/giây
    sustainMs: 1500,     // tư thế phải kéo dài ít nhất ngần này mới báo
    cooldownMs: 8000,    // = ALERT_COOLDOWN_SECONDS (config.py)
    phoneConf: 0.35,     // ngưỡng tin cậy nhận diện điện thoại (COCO 'cell phone')
    phoneSampleEvery: 2, // quét vật thể điện thoại mỗi ~0.5s để nhẹ CPU trên di động
    phoneCooldownMs: 12000, // chống gửi lặp email liên tục cho cùng 1 chiếc điện thoại
    maxPeople: 2,        // bản gốc: 8 (lớp học). Một học sinh/một camera → 2; giám sát phòng học mở tới 8
    version: '0.10.21',  // phiên bản @mediapipe/tasks-vision (ghim cố định; đổi được bằng MT_CONFIG.poseVersion)
    model: 'vendor/mediapipe/pose_landmarker_lite.task',
    objectModel: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite'
  };

  // Nhãn của bản Python + nhận diện điện thoại → loại sự kiện trong nhật ký thi
  var REASON_TO_EVENT = {
    'quay ra sau': 'pose_turn_back',
    'liếc sang nhìn bài': 'pose_glance',
    'cúi xuống': 'pose_bow',
    'sử dụng điện thoại': 'pose_phone'
  };
  var EVENT_TYPES = ['pose_turn_back', 'pose_glance', 'pose_bow', 'pose_phone'];

  // ---------------------------------------------------------------- LUẬT (port 1-1 từ pose_engine.py)
  /**
   * @param landmarks mảng 33 điểm {x,y,visibility} CHUẨN HÓA 0..1 (đầu ra của MediaPipe)
   * @param w,h kích thước khung hình (px) — bản Python tính theo px nên giữ y như vậy để cùng kết quả
   * @returns {reasons:[...], score:n}  (nhãn tiếng Việt như bản gốc)
   */
  function analyze(landmarks, w, h) {
    var kp = [], xs = [], ys = [], i;
    for (i = 0; i < 33; i++) {
      var lm = landmarks && landmarks[i];
      if (!lm) { kp.push({ x: 0, y: 0, c: 0 }); continue; }
      var x = lm.x * w, y = lm.y * h, c = lm.visibility === undefined ? 0 : lm.visibility;
      kp.push({ x: x, y: y, c: c });
      if (c > CFG.kptConf) { xs.push(x); ys.push(y); }
    }
    var bbox = xs.length ? [Math.trunc(Math.min.apply(null, xs)), Math.trunc(Math.min.apply(null, ys)), Math.trunc(Math.max.apply(null, xs)), Math.trunc(Math.max.apply(null, ys))] : [0, 0, 0, 0];
    function pt(idx) { var k = kp[idx]; return k.c <= CFG.kptConf ? null : [k.x, k.y]; }
    var nose = pt(0), leftEar = pt(8), rightEar = pt(7), ls = pt(11), rs = pt(12);
    // Không thấy rõ cả hai vai → không đủ dữ liệu để suy luận
    if (!(ls && rs)) return { reasons: [], score: 0 };
    var bodyW = Math.max(1, bbox[2] - bbox[0]), bodyH = Math.max(1, bbox[3] - bbox[1]);
    var midX = (ls[0] + rs[0]) / 2, midY = (ls[1] + rs[1]) / 2;
    var reasons = [];
    // Thấy vai nhưng không thấy mũi lẫn hai tai → mặt không hướng về camera
    if (!nose && !leftEar && !rightEar) return { reasons: ['quay ra sau'], score: 1 };
    if (nose && leftEar && rightEar) {
      var span = Math.abs(leftEar[0] - rightEar[0]), off = Math.abs(nose[0] - midX);
      if (span > CFG.glanceFace * bodyW && off > CFG.glanceNose * bodyW) reasons.push('liếc sang nhìn bài');
    }
    if (nose && nose[1] > midY + CFG.bowRatio * bodyH) reasons.push('cúi xuống');
    return { reasons: reasons, score: reasons.length };
  }

  /** Gộp kết quả của mọi người trong khung (bản Python phân tích từng người). */
  function analyzeFrame(people, w, h) {
    var set = {}, list = [];
    (people || []).forEach(function (p) { analyze(p, w, h).reasons.forEach(function (r) { if (!set[r]) { set[r] = 1; list.push(r); } }); });
    return list;
  }

  /** Trích xuất danh sách điện thoại phát hiện được từ kết quả ObjectDetector (thuần logic, kiểm thử được bằng Node). */
  function extractPhoneDetections(detResult, w, h, minScore) {
    var thresh = minScore != null ? minScore : CFG.phoneConf;
    var dets = (detResult && Array.isArray(detResult.detections)) ? detResult.detections : [];
    var phones = [];
    var fw = Math.max(1, Number(w) || 640);
    var fh = Math.max(1, Number(h) || 480);
    dets.forEach(function (d) {
      var cats = (d && Array.isArray(d.categories)) ? d.categories : [];
      var hit = null;
      for (var i = 0; i < cats.length; i++) {
        var nm = String((cats[i] && (cats[i].categoryName || cats[i].displayName)) || '').toLowerCase().trim();
        var sc = Number(cats[i] && cats[i].score) || 0;
        if ((nm === 'cell phone' || nm === 'mobile phone' || nm === 'phone' || nm === 'smartphone') && sc >= thresh) {
          hit = { category: nm, score: Math.round(sc * 1000) / 1000 };
          break;
        }
      }
      if (!hit) return;
      var bb = (d && d.boundingBox) || {};
      var bx = Math.max(0, Math.min(fw - 1, Math.round(Number(bb.originX) || 0)));
      var by = Math.max(0, Math.min(fh - 1, Math.round(Number(bb.originY) || 0)));
      var bw = Math.max(8, Math.min(fw - bx, Math.round(Number(bb.width) || 64)));
      var bh = Math.max(8, Math.min(fh - by, Math.round(Number(bb.height) || 64)));
      phones.push({
        label: 'Điện thoại',
        category: 'cell phone',
        score: hit.score,
        box: { x: bx, y: by, width: bw, height: bh }
      });
    });
    return phones;
  }

  // ---------------------------------------------------------------- BỘ LỌC THEO THỜI GIAN
  /**
   * Nhận từng mẫu (reasons đang đúng tại thời điểm now) → trả về các sự kiện cần ghi.
   * Tư thế phải đúng liên tục ≥ sustainMs; riêng 'sử dụng điện thoại' báo TỨC THÌ (phoneSustainMs = 0: thấy điện thoại = báo cáo ngay).
   */
  function createTracker(opts) {
    opts = opts || {};
    var sustain = opts.sustainMs != null ? opts.sustainMs : CFG.sustainMs;
    var cool = opts.cooldownMs != null ? opts.cooldownMs : CFG.cooldownMs;
    var phoneSustain = opts.phoneSustainMs != null ? opts.phoneSustainMs : 0;
    var phoneCool = opts.phoneCooldownMs != null ? opts.phoneCooldownMs : CFG.phoneCooldownMs;
    var since = {}, last = {};
    return {
      push: function (reasons, now) {
        var out = [];
        Object.keys(since).forEach(function (r) { if (reasons.indexOf(r) < 0) delete since[r]; });
        reasons.forEach(function (r) {
          if (since[r] === undefined) since[r] = now;
          var dur = now - since[r];
          var needSustain = r === 'sử dụng điện thoại' ? phoneSustain : sustain;
          var needCool = r === 'sử dụng điện thoại' ? phoneCool : cool;
          if (dur >= needSustain && (last[r] === undefined || now - last[r] >= needCool)) {
            last[r] = now;
            out.push({ type: REASON_TO_EVENT[r] || 'pose_glance', reason: r, durationMs: Math.round(dur) });
          }
        });
        return out;
      },
      reset: function () { since = {}; last = {}; }
    };
  }

  // ---------------------------------------------------------------- CAMERA + MODEL (chỉ chạy trong trình duyệt)
  function conf() { return (root && root.MT_CONFIG) || {}; }
  function abs(u) { try { return new URL(u, document.baseURI).href; } catch (_) { return u; } }
  function supported() {
    return typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (typeof isSecureContext === 'undefined' || !!root.isSecureContext);
  }

  var libPromise = null;
  /** Tải thư viện MediaPipe: ưu tiên bản tự lưu (vendor/mediapipe), sau đó CDN jsDelivr (phiên bản ghim). */
  function loadLib() {
    if (libPromise) return libPromise;
    var c = conf(), ver = c.poseVersion || CFG.version, bases = [];
    if (c.poseLibBase) bases.push(c.poseLibBase);
    bases.push('vendor/mediapipe');
    bases.push('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + ver);
    libPromise = (function next(i, lastErr) {
      if (i >= bases.length) return Promise.reject(lastErr || new Error('Không tải được thư viện nhận diện tư thế'));
      var base = abs(bases[i]).replace(/\/$/, '');
      return import(base + '/vision_bundle.mjs').then(function (m) {
        return m.FilesetResolver.forVisionTasks(base + '/wasm').then(function (fileset) { return { m: m, fileset: fileset }; });
      }).catch(function (e) { return next(i + 1, e); });
    })(0).catch(function (e) { libPromise = null; throw e; });
    return libPromise;
  }

  function createLandmarker(numPoses, runningMode) {
    return loadLib().then(function (L) {
      return L.m.PoseLandmarker.createFromOptions(L.fileset, {
        baseOptions: { modelAssetPath: abs(conf().poseModel || CFG.model), delegate: 'CPU' },
        runningMode: runningMode || 'VIDEO', numPoses: numPoses || CFG.maxPeople,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
      });
    });
  }

  var sharedObjDetectorP = null;
  function createObjectDetector() {
    if (sharedObjDetectorP) return sharedObjDetectorP;
    sharedObjDetectorP = loadLib().then(function (L) {
      if (!L || !L.m || !L.m.ObjectDetector || typeof L.m.ObjectDetector.createFromOptions !== 'function') {
        return null;
      }
      return L.m.ObjectDetector.createFromOptions(L.fileset, {
        baseOptions: { modelAssetPath: conf().objectModel || CFG.objectModel, delegate: 'CPU' },
        runningMode: 'IMAGE',
        scoreThreshold: conf().phoneConf || CFG.phoneConf,
        maxResults: 6,
        categoryAllowlist: ['cell phone']
      });
    }).catch(function () {
      sharedObjDetectorP = null;
      return null;
    });
    return sharedObjDetectorP;
  }

  var sharedImagePoseP = null;
  function getSharedImageLandmarker(maxPeople) {
    if (sharedImagePoseP) return sharedImagePoseP;
    sharedImagePoseP = createLandmarker(maxPeople || 8, 'IMAGE').catch(function (e) {
      sharedImagePoseP = null;
      throw e;
    });
    return sharedImagePoseP;
  }

  /**
   * Quét bất kỳ phần tử hình ảnh/video nào (<video>, <img>, <canvas>) cho giám sát CẢ PHÒNG HỌC (WebRTC tiles / ảnh kiểm tra).
   */
  function scanVisualElement(el, opts) {
    opts = opts || {};
    var wantPose = opts.pose !== false;
    var wantPhone = opts.phone !== false;
    var w = Number(el && (el.videoWidth || el.naturalWidth || el.width)) || 640;
    var h = Number(el && (el.videoHeight || el.naturalHeight || el.height)) || 480;
    if (!el || w < 16 || h < 16) {
      return Promise.resolve({ reasons: [], peopleCount: 0, phones: [], perPersonReasons: [], width: w, height: h });
    }
    return Promise.all([
      wantPose ? getSharedImageLandmarker(opts.maxPeople || 8).catch(function () { return null; }) : Promise.resolve(null),
      wantPhone ? createObjectDetector() : Promise.resolve(null)
    ]).then(function (models) {
      var poseLm = models[0], objDet = models[1];
      var reasonsSet = {}, reasons = [], perPerson = [], peopleCount = 0, phones = [];
      if (poseLm && typeof poseLm.detect === 'function') {
        try {
          var pr = poseLm.detect(el);
          var lms = (pr && pr.landmarks) || [];
          peopleCount = lms.length;
          lms.forEach(function (lm) {
            var ar = analyze(lm, w, h).reasons;
            perPerson.push(ar);
            ar.forEach(function (r) { if (!reasonsSet[r]) { reasonsSet[r] = 1; reasons.push(r); } });
          });
        } catch (_) {}
      }
      if (objDet && typeof objDet.detect === 'function') {
        try {
          var dr = objDet.detect(el);
          phones = extractPhoneDetections(dr, w, h);
          if (phones.length && !reasonsSet['sử dụng điện thoại']) {
            reasonsSet['sử dụng điện thoại'] = 1;
            reasons.unshift('sử dụng điện thoại');
          }
        } catch (_) {}
      }
      return {
        reasons: reasons,
        peopleCount: peopleCount,
        phones: phones,
        perPersonReasons: perPerson,
        width: w,
        height: h
      };
    });
  }

  /**
   * Chụp ảnh bằng chứng từ <video>/<img>/<canvas>, đóng khung đỏ quanh ĐIỆN THOẠI và in tem thời gian + học sinh + phòng thi.
   */
  function captureEvidencePhoto(sourceEl, meta) {
    meta = meta || {};
    return new Promise(function (resolve) {
      try {
        var sw = Number(sourceEl && (sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width)) || 640;
        var sh = Number(sourceEl && (sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height)) || 480;
        var maxW = Math.min(Number(meta.maxWidth) || 640, sw);
        var scale = maxW / Math.max(1, sw);
        var cw = Math.max(240, Math.round(sw * scale));
        var ch = Math.max(180, Math.round(sh * scale));
        var c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        var ctx = c.getContext('2d');
        ctx.drawImage(sourceEl, 0, 0, cw, ch);

        var phones = Array.isArray(meta.phones) ? meta.phones : [];
        phones.forEach(function (ph) {
          if (!ph || !ph.box) return;
          var x = Math.round(ph.box.x * scale);
          var y = Math.round(ph.box.y * scale);
          var w = Math.round(ph.box.width * scale);
          var h = Math.round(ph.box.height * scale);
          ctx.save();
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 3;
          ctx.strokeRect(x, y, w, h);
          var tag = 'ĐIỆN THOẠI ' + Math.round((ph.score || 0.5) * 100) + '%';
          ctx.font = 'bold 12px sans-serif';
          var tw = Math.ceil(ctx.measureText(tag).width) + 12;
          var ty = y >= 24 ? y - 22 : y + 2;
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(x, ty, tw, 20);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(tag, x + 6, ty + 14);
          ctx.restore();
        });

        // Forensic timestamp & student/room banner at bottom
        var barH = 44;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.fillRect(0, ch - barH, cw, barH);
        var isPhone = phones.length > 0 || /điện thoại|phone/i.test(String(meta.reasonLabel || ''));
        ctx.fillStyle = isPhone ? '#EF4444' : '#F59E0B';
        ctx.fillRect(0, ch - barH, 5, barH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px sans-serif';
        var line1 = (meta.reasonLabel || 'CẢNH BÁO GIAN LẬN') + (meta.studentName ? (' · HS: ' + meta.studentName) : '');
        ctx.fillText(line1.slice(0, 72), 12, ch - barH + 17);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '11px sans-serif';
        var ts = new Date().toLocaleString('vi-VN');
        var line2 = [ts, meta.roomTitle || meta.examTitle || 'MathTutor Proctor', meta.schoolName || ''].filter(Boolean).join(' · ');
        ctx.fillText(line2.slice(0, 86), 12, ch - barH + 34);

        var quality = Number(meta.quality) || 0.76;
        var dataUrl = c.toDataURL('image/jpeg', quality);
        if (typeof c.toBlob === 'function') {
          c.toBlob(function (blob) {
            resolve({ dataUrl: dataUrl, blob: blob, width: cw, height: ch });
          }, 'image/jpeg', quality);
        } else {
          resolve({ dataUrl: dataUrl, blob: null, width: cw, height: ch });
        }
      } catch (_) {
        resolve(null);
      }
    });
  }

  /**
   * Bộ giám sát. cb.onEvent(type, meta) — sự kiện cần ghi; cb.onStatus(state, info) — 'loading'|'running'|'stopped'|'error'.
   * start() PHẢI gọi trong thao tác bấm của người dùng (Safari/iOS). Trả về Promise<{ok, reason?}>.
   */
  function createMonitor(cb) {
    cb = cb || {};
    var stream = null, video = null, landmarker = null, objDetector = null, timer = null, running = false;
    var tracker = createTracker({
      sustainMs: cb.sustainMs,
      cooldownMs: cb.cooldownMs,
      phoneSustainMs: cb.phoneSustainMs,
      phoneCooldownMs: cb.phoneCooldownMs
    });
    var lastTime = -1, frameTick = 0, lastPhones = [];
    var detectPhonesOn = cb.detectPhone !== false;
    function status(s, info) { try { if (cb.onStatus) cb.onStatus(s, info || {}); } catch (_) {} }
    function emit(t, m) { try { if (cb.onEvent) cb.onEvent(t, m || {}); } catch (_) {} }

    function loop() {
      if (!running) return;
      var next = function () { if (running) timer = setTimeout(loop, CFG.sampleMs); };
      if (document.hidden || !video || video.readyState < 2 || video.currentTime === lastTime) return next();
      lastTime = video.currentTime;
      frameTick++;
      try {
        var res = landmarker.detectForVideo(video, performance.now());
        var w = video.videoWidth || 640, h = video.videoHeight || 480;
        var reasons = analyzeFrame(res && res.landmarks, w, h);

        if (detectPhonesOn && objDetector && typeof objDetector.detect === 'function' && (frameTick % CFG.phoneSampleEvery === 1)) {
          try {
            var detRes = objDetector.detect(video);
            lastPhones = extractPhoneDetections(detRes, w, h);
          } catch (_) {
            lastPhones = [];
          }
        }
        if (lastPhones.length && reasons.indexOf('sử dụng điện thoại') < 0) {
          reasons = ['sử dụng điện thoại'].concat(reasons);
        }

        var peopleLen = (res && res.landmarks || []).length;
        if (cb.onFrame) { try { cb.onFrame(reasons, peopleLen, { phones: lastPhones }); } catch (_) {} }
        tracker.push(reasons, Date.now()).forEach(function (e) {
          emit(e.type, {
            reason: e.reason,
            ms: e.durationMs,
            people: peopleLen,
            phones: e.reason === 'sử dụng điện thoại' ? lastPhones.slice() : []
          });
        });
      } catch (e) {
        status('error', { message: String(e && e.message || e) }); stop('error'); return;
      }
      next();
    }

    function stop(why) {
      var was = running || !!stream;
      running = false; if (timer) { clearTimeout(timer); timer = null; }
      if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (_) {} }); stream = null; }
      if (video) { try { video.srcObject = null; } catch (_) {} }
      if (landmarker) { try { landmarker.close(); } catch (_) {} landmarker = null; }
      objDetector = null;
      lastPhones = [];
      tracker.reset();
      if (was) status('stopped', { why: why || 'user' });
    }

    function start(videoEl) {
      if (!supported()) return Promise.resolve({ ok: false, reason: 'unsupported' });
      video = videoEl; status('loading');
      var camP = navigator.mediaDevices.getUserMedia({ video: { facingMode: cb.facingMode || 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      return camP.then(function (s) {
        stream = s; video.srcObject = s; video.muted = true; video.setAttribute('playsinline', '');
        s.getVideoTracks().forEach(function (t) { t.addEventListener('ended', function () { if (running) { stop('track_ended'); emit('camera_stop', { why: 'track_ended' }); } }); });
        return video.play().catch(function () {});
      }, function (e) {
        status('error', { message: e && e.name }); return Promise.reject({ stage: 'camera', error: e });
      }).then(function () {
        if (detectPhonesOn) {
          createObjectDetector().then(function (od) { if (running || stream) objDetector = od; }).catch(function () {});
        }
        return createLandmarker(cb.maxPeople || CFG.maxPeople).then(function (lm) { return lm; }, function (e) { return Promise.reject({ stage: 'model', error: e }); });
      }).then(function (lm) {
        if (!stream) { try { lm.close(); } catch (_) {} return { ok: false, reason: 'stopped' }; } // người dùng tắt trong lúc đang tải model
        landmarker = lm; running = true; lastTime = -1; frameTick = 0; status('running'); loop(); return { ok: true };
      }).catch(function (x) {
        var stage = x && x.stage || 'camera', name = x && x.error && x.error.name || '';
        stop('error'); status('error', { stage: stage, name: name });
        return { ok: false, reason: stage === 'camera' && (name === 'NotAllowedError' || name === 'SecurityError') ? 'denied' : stage === 'camera' ? 'camera' : 'model', name: name };
      });
    }
    return { start: start, stop: stop, isRunning: function () { return running; } };
  }

  return {
    CFG: CFG,
    EVENT_TYPES: EVENT_TYPES,
    REASON_TO_EVENT: REASON_TO_EVENT,
    analyze: analyze,
    analyzeFrame: analyzeFrame,
    extractPhoneDetections: extractPhoneDetections,
    createTracker: createTracker,
    createMonitor: createMonitor,
    supported: supported,
    loadLib: loadLib,
    createLandmarker: createLandmarker,
    createObjectDetector: createObjectDetector,
    scanVisualElement: scanVisualElement,
    captureEvidencePhoto: captureEvidencePhoto
  };
});
