/*
 * MTExt — phần mở rộng backend (migration, kho công thức, đánh giá năng lực, lộ trình, giám sát thi, đề chia sẻ, nhật ký quản trị).
 * Viết độc lập với trình duyệt: chỉ cần một bộ điều hợp CSDL có get/all/run/exec/tx (như src/static/db.js) → chạy được trong
 * trình duyệt (sql.js), trong Node (kiểm thử) hoặc di chuyển sang Vercel Function + CSDL (Postgres/Turso) khi cần lưu trữ dùng chung.
 *
 * LƯU Ý TRUNG THỰC: ở bản tĩnh dữ liệu nằm trong IndexedDB của MỘT trình duyệt, chỉ có 1 người dùng cục bộ.
 * Vì vậy phân quyền/nhật ký ở đây đúng về LOGIC nhưng KHÔNG chống được người tự sửa dữ liệu trong trình duyệt của họ.
 * Muốn có phân quyền và nhật ký thi đáng tin cậy cần máy chủ có lưu trữ bền vững (xem DEPLOY.md).
 */
(function (root) {
  'use strict';
  var NOW = function () { return Date.now(); };
  function HttpErr(status, msg) { var e = new Error(msg); e.status = status; return e; }
  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
  function J(s, d) { try { return s ? JSON.parse(s) : d; } catch (_) { return d; } }
  function hash53(str, seed) { var h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0); for (var i = 0; i < str.length; i++) { var ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); }

  // ================= MIGRATION (chạy lặp an toàn) =================
  var MIGRATIONS = [
    { v: 1, name: 'ext-core', sql: [
      "CREATE TABLE IF NOT EXISTS formulas (id TEXT PRIMARY KEY, grade INTEGER, topic TEXT, lesson_code TEXT, level TEXT, diff INTEGER, verification_status TEXT NOT NULL DEFAULT 'review_required', origin TEXT NOT NULL DEFAULT 'official', locked INTEGER NOT NULL DEFAULT 0, search_text TEXT, data_json TEXT NOT NULL, updated_at INTEGER)",
      "CREATE TABLE IF NOT EXISTS assessments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'diagnostic', grade INTEGER, status TEXT NOT NULL DEFAULT 'running', started_at INTEGER, finished_at INTEGER, state_json TEXT, report_json TEXT)",
      "CREATE TABLE IF NOT EXISTS assessment_items (id INTEGER PRIMARY KEY AUTOINCREMENT, assessment_id INTEGER NOT NULL, position INTEGER, question_id INTEGER, lesson_code TEXT, role TEXT, level INTEGER, correct INTEGER, ms INTEGER, answered_at INTEGER)",
      "CREATE TABLE IF NOT EXISTS plan_prefs (user_id INTEGER PRIMARY KEY, prefs_json TEXT, updated_at INTEGER)",
      "CREATE TABLE IF NOT EXISTS user_roles (user_id INTEGER NOT NULL, role TEXT NOT NULL, granted_by INTEGER, granted_at INTEGER, PRIMARY KEY (user_id, role))",
      "CREATE TABLE IF NOT EXISTS proctor_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER NOT NULL, user_id INTEGER NOT NULL, started_at INTEGER, ended_at INTEGER, consent_at INTEGER, policy_json TEXT, last_chain TEXT)",
      "CREATE TABLE IF NOT EXISTS proctor_events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, seq INTEGER NOT NULL, type TEXT NOT NULL, severity TEXT NOT NULL, at INTEGER NOT NULL, meta_json TEXT, status TEXT NOT NULL DEFAULT 'logged', chain TEXT, UNIQUE(session_id, seq))",
      "CREATE TABLE IF NOT EXISTS shared_exams (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT, source_exam_id INTEGER, grade INTEGER, duration_min INTEGER, difficulty INTEGER, kind TEXT, question_ids_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', version INTEGER NOT NULL DEFAULT 1, author_credit TEXT, copyright_note TEXT, review_note TEXT, reviewed_by INTEGER, created_at INTEGER, updated_at INTEGER)",
      "CREATE TABLE IF NOT EXISTS shared_exam_versions (shared_id INTEGER NOT NULL, version INTEGER NOT NULL, question_ids_json TEXT NOT NULL, note TEXT, at INTEGER, PRIMARY KEY (shared_id, version))",
      "CREATE TABLE IF NOT EXISTS content_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER, target_kind TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER)",
      "CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, user_id INTEGER, action TEXT NOT NULL, target TEXT, detail_json TEXT)"
    ] },
    { v: 2, name: 'ext-indexes', sql: [
      'CREATE INDEX IF NOT EXISTS ix_formulas_grade ON formulas(grade, topic)',
      'CREATE INDEX IF NOT EXISTS ix_pevents_session ON proctor_events(session_id, seq)',
      'CREATE INDEX IF NOT EXISTS ix_shared_status ON shared_exams(status, updated_at)',
      'CREATE INDEX IF NOT EXISTS ix_assess_items ON assessment_items(assessment_id, position)'
    ] },
    { v: 3, name: 'exam-snapshots', sql: [
      // Bản chụp đề tại thời điểm bắt đầu làm: đề đã bắt đầu không đổi dù ngân hàng sau đó thay đổi.
      "CREATE TABLE IF NOT EXISTS attempt_snapshots (attempt_id INTEGER PRIMARY KEY, exam_id INTEGER, snapshot_json TEXT NOT NULL, taken_at INTEGER)"
    ] }
  ];
  function getVersion(db) { try { var r = db.get("SELECT value FROM settings WHERE key='ext_schema_version'"); return r ? Number(r.value) || 0 : 0; } catch (_) { return 0; } }
  function setVersion(db, v) { db.run("INSERT INTO settings (key,value) VALUES ('ext_schema_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(v)); }
  /** Chạy các migration còn thiếu. Không bao giờ xóa/đổi dữ liệu cũ. Trả về {from,to,applied[]}. */
  function migrate(db) {
    var from = getVersion(db), applied = [];
    MIGRATIONS.forEach(function (m) {
      if (m.v <= from) return;
      db.tx(function () { m.sql.forEach(function (s) { db.exec(s); }); setVersion(db, m.v); });
      applied.push(m.name);
    });
    seedFormulas(db);
    return { from: from, to: getVersion(db), applied: applied };
  }

  // ================= KHO CÔNG THỨC =================
  function seedFormulas(db) {
    var F = root.MT_FORMULAS || [], ST = root.MT_FORMULA_STATUS || {}; if (!F.length) return 0;
    var n = 0;
    db.tx(function () {
      F.forEach(function (f) {
        var ex = db.get('SELECT locked FROM formulas WHERE id=?', f.id);
        if (ex && ex.locked) return; // quản trị đã chỉnh tay: không ghi đè
        var st = ST[f.id] || 'review_required';
        var txt = fold([f.title, f.topic, f.chapter, f.usage, f.latex, (f.recognize || []).join(' '), (f.vars ? Object.keys(f.vars).join(' ') : '')].join(' '));
        db.run("INSERT INTO formulas (id,grade,topic,lesson_code,level,diff,verification_status,origin,search_text,data_json,updated_at) VALUES (?,?,?,?,?,?,?,'official',?,?,?) ON CONFLICT(id) DO UPDATE SET grade=excluded.grade, topic=excluded.topic, lesson_code=excluded.lesson_code, level=excluded.level, diff=excluded.diff, verification_status=CASE WHEN formulas.verification_status='teacher_reviewed' THEN formulas.verification_status ELSE excluded.verification_status END, search_text=excluded.search_text, data_json=excluded.data_json, updated_at=excluded.updated_at",
          f.id, f.grade, f.topic, f.lesson || null, f.level, f.diff, st, txt, JSON.stringify(f), NOW());
        n++;
      });
    });
    return n;
  }
  function formulaRow(r) { var d = J(r.data_json, {}); d.verification_status = r.verification_status; d.origin = r.origin; return d; }
  function searchFormulas(db, q) {
    var where = [], p = [];
    if (q.grade) { where.push('grade=?'); p.push(Number(q.grade)); }
    if (q.topic) { where.push('topic=?'); p.push(q.topic); }
    if (q.lesson) { where.push('lesson_code=?'); p.push(q.lesson); }
    if (q.level) { where.push('level=?'); p.push(q.level); }
    if (q.status) { where.push('verification_status=?'); p.push(q.status); }
    if (q.diff) { where.push('diff=?'); p.push(Number(q.diff)); }
    var words = fold(q.q || '').split(/\s+/).filter(Boolean);
    words.forEach(function (w) { where.push('search_text LIKE ?'); p.push('%' + w.replace(/[%_]/g, '') + '%'); });
    var rows = db.all('SELECT * FROM formulas ' + (where.length ? 'WHERE ' + where.join(' AND ') : '') + ' ORDER BY grade, diff, id LIMIT 200', ...p);
    return rows.map(formulaRow);
  }
  /** Trích ngữ cảnh công thức cho gia sư AI: ưu tiên công thức khớp từ khóa; dùng nội dung CÓ CẤU TRÚC của kho, kèm trạng thái kiểm chứng. */
  function formulaContext(db, text, max) {
    max = max || 4;
    var words = fold(text).split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; });
    if (!words.length) return '';
    var rows = db.all('SELECT * FROM formulas').map(function (r) { var s = 0; words.forEach(function (w) { if (r.search_text.indexOf(w) >= 0) s++; }); return { r: r, s: s }; })
      .filter(function (x) { return x.s >= 2; }).sort(function (a, b) { return b.s - a.s; }).slice(0, max);
    return rows.map(function (x) { var f = formulaRow(x.r); return '- [' + f.id + '] ' + f.title + ': $' + f.latex + '$ | Điều kiện: ' + (f.conditions.join('; ') || 'không') + ' | Lỗi hay gặp: ' + f.mistakes.slice(0, 2).join('; ') + ' | Trạng thái: ' + f.verification_status; }).join('\n');
  }

  // ================= HỒ SƠ NĂNG LỰC =================
  var LEVELS = [null, 'Chưa có kiến thức nền', 'Đang hình thành kiến thức', 'Hiểu cơ bản', 'Vận dụng được', 'Thành thạo'];
  var MIN_ATTEMPTS = 3; // dưới ngưỡng này: "chưa đủ dữ liệu đánh giá"
  function wilsonLB(c, n) { if (!n) return 0; var z = 1.28, p = c / n; return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n); }
  function masteryFor(n, c, lastAt, nowMs) {
    if (n < MIN_ATTEMPTS) return { level: null, label: 'Chưa đủ dữ liệu đánh giá', reason: 'mới có ' + n + ' câu (cần ≥ ' + MIN_ATTEMPTS + ')' };
    var lb = wilsonLB(c, n), lvl = lb < 0.2 ? 1 : lb < 0.4 ? 2 : lb < 0.6 ? 3 : lb < 0.75 ? 4 : 5;
    if (lvl === 5 && n < 8) lvl = 4; // "thành thạo" cần đủ nhiều câu
    var stale = lastAt && nowMs - lastAt > 14 * 86400000 && lvl >= 3;
    return { level: lvl, label: LEVELS[lvl], accuracy: c / n, lowerBound: lb, reviewDue: !!stale, reason: 'đúng ' + c + '/' + n + ' câu (cận dưới tin cậy ' + Math.round(lb * 100) + '%)' };
  }
  function mastery(db, userId) {
    var nowMs = NOW();
    var lessons = db.all('SELECT l.id,l.code,l.name,g.number grade FROM lessons l JOIN chapters c ON c.id=l.chapter_id JOIN semesters s ON s.id=c.semester_id JOIN grades g ON g.id=s.grade_id WHERE l.published=1 ORDER BY g.number,s.number,c.position,l.position');
    var st = {}; db.all('SELECT lesson_id,SUM(attempts) a,SUM(correct) c,MAX(last_at) t FROM topic_stats WHERE user_id=? GROUP BY lesson_id', userId).forEach(function (r) { st[r.lesson_id] = r; });
    var out = lessons.map(function (l) { var s = st[l.id] || { a: 0, c: 0, t: null }; var m = masteryFor(s.a || 0, s.c || 0, s.t, nowMs); return Object.assign({ code: l.code, name: l.name, grade: l.grade, attempts: s.a || 0, correct: s.c || 0, lastAt: s.t || null }, m); });
    var assessed = out.filter(function (x) { return x.level !== null; });
    return { lessons: out, assessedCount: assessed.length, total: out.length, enough: assessed.length >= 3,
      note: assessed.length >= 3 ? 'Mức độ tính từ số câu bạn đã làm thật (cận dưới khoảng tin cậy), không dựa trên một câu riêng lẻ.' : 'Chưa đủ dữ liệu đánh giá: hãy làm bài đánh giá đầu vào hoặc luyện thêm.' };
  }

  // ================= ĐÁNH GIÁ ĐẦU VÀO THÍCH ỨNG =================
  var MAX_ITEMS = 14, MAX_PROBES = 8;
  function lessonOrder(db, maxGrade) {
    return db.all('SELECT l.id,l.code,l.name,g.number grade FROM lessons l JOIN chapters c ON c.id=l.chapter_id JOIN semesters s ON s.id=c.semester_id JOIN grades g ON g.id=s.grade_id WHERE l.published=1 AND g.number<=? ORDER BY g.number,s.number,c.position,l.position', maxGrade);
  }
  function pickProbeLessons(db, grade) {
    var all = lessonOrder(db, grade);
    // ưu tiên lớp hiện tại và 1 lớp dưới; trải đều
    var cur = all.filter(function (l) { return l.grade === grade; }), prev = all.filter(function (l) { return l.grade === grade - 1; });
    var pick = [];
    function spread(arr, k) { if (!arr.length) return; var step = Math.max(1, arr.length / k); for (var i = 0; i < k && Math.floor(i * step) < arr.length; i++) pick.push(arr[Math.floor(i * step)]); }
    spread(cur, Math.min(6, cur.length)); spread(prev, Math.min(2, prev.length));
    if (pick.length < 4) all.slice(0, 6).forEach(function (l) { if (!pick.some(function (p) { return p.code === l.code; })) pick.push(l); });
    return pick.slice(0, MAX_PROBES);
  }
  function Ass(db, call) {
    function fetchQuestion(lessonCode, level) {
      var types = ['mcq', 'short', 'tf'];
      return (async function () {
        for (var i = 0; i < types.length; i++) {
          try { var r = await call('GET', '/api/practice/next?lesson=' + encodeURIComponent(lessonCode) + '&level=' + level + '&type=' + types[i]); if (r && r.status === 200) return r.json; } catch (_) { /* thử loại khác */ }
        }
        return null;
      })();
    }
    function load(userId, id) { var a = db.get('SELECT * FROM assessments WHERE id=? AND user_id=?', id, userId); if (!a) throw HttpErr(404, 'Không tìm thấy bài đánh giá'); a.state = J(a.state_json, {}); return a; }
    function save(a) { db.run('UPDATE assessments SET state_json=?, status=?, finished_at=?, report_json=? WHERE id=?', JSON.stringify(a.state), a.status, a.finished_at || null, a.report ? JSON.stringify(a.report) : null, a.id); }
    async function nextItem(a) {
      var st = a.state;
      while (st.queue.length) {
        var job = st.queue.shift();
        var q = await fetchQuestion(job.lesson, job.level);
        if (!q) { st.skipped.push(job.lesson + ':L' + job.level); continue; }
        st.current = { jobRole: job.role, lesson: job.lesson, level: job.level, questionId: q.id, shownAt: NOW(), pos: st.done + 1 };
        db.run('INSERT INTO assessment_items (assessment_id,position,question_id,lesson_code,role,level) VALUES (?,?,?,?,?,?)', a.id, st.current.pos, q.id, job.lesson, job.role, job.level);
        return q;
      }
      st.current = null; return null;
    }
    function prereqOf(lessonCode) { var r = db.all('SELECT p.code FROM lesson_prereqs x JOIN lessons l ON l.id=x.lesson_id JOIN lessons p ON p.id=x.prereq_id WHERE l.code=?', lessonCode); return r.length ? r[0].code : null; }
    function report(a) {
      var items = db.all('SELECT * FROM assessment_items WHERE assessment_id=? AND correct IS NOT NULL ORDER BY position', a.id);
      var by = {}; items.forEach(function (it) { var b = by[it.lesson_code] || (by[it.lesson_code] = { code: it.lesson_code, n: 0, c: 0, probes: [], notes: [] }); b.n++; if (it.correct) b.c++; b.probes.push({ role: it.role, level: it.level, correct: !!it.correct }); });
      var topics = Object.keys(by).map(function (k) { var b = by[k], l = db.get('SELECT name FROM lessons WHERE code=?', k) || {}; var main = b.probes.filter(function (p) { return p.role === 'probe'; })[0]; var basic = b.probes.filter(function (p) { return p.role === 'basic'; })[0]; var pre = b.probes.filter(function (p) { return p.role === 'prereq'; })[0];
        var kind = null; if (main && !main.correct) { if (basic && basic.correct) kind = 'vận dụng/tính toán (làm được câu cơ bản nhưng sai câu vận dụng)'; else if (basic && !basic.correct) kind = pre && !pre.correct ? 'kiến thức tiên quyết' : 'khái niệm/công thức của bài này'; else kind = 'chưa phân loại được'; }
        return { code: k, name: l.name, asked: b.n, correct: b.c, score: b.n ? b.c / b.n : null, errorKind: kind, note: 'Dựa trên ' + b.n + ' câu — chỉ là gợi ý, không phải kết luận về năng lực.' }; });
      var total = items.length, right = items.filter(function (i) { return i.correct; }).length;
      var strong = topics.filter(function (t) { return t.score === 1 && t.asked >= 1 && !t.errorKind; }).map(function (t) { return t.code; });
      var weak = topics.filter(function (t) { return t.errorKind; }).map(function (t) { return t.code; });
      return { total: total, correct: right, score10: total ? Math.round(right / total * 100) / 10 : null, topics: topics, strong: strong, weak: weak, skipped: a.state.skipped,
        enough: total >= 6, caution: total >= 6 ? 'Kết quả mang tính sàng lọc ban đầu từ ' + total + ' câu; sẽ chính xác hơn khi bạn luyện thêm.' : 'Chưa đủ dữ liệu đánh giá (mới ' + total + ' câu hợp lệ).',
        next: weak.slice(0, 4) };
    }
    return {
      async start(user, body) {
        var grade = [9, 10, 11, 12].indexOf(Number(body.grade)) >= 0 ? Number(body.grade) : (user.grade || 10);
        var open = db.get("SELECT id FROM assessments WHERE user_id=? AND status='running'", user.id); if (open) db.run("UPDATE assessments SET status='abandoned' WHERE id=?", open.id);
        var lessons = pickProbeLessons(db, grade); if (!lessons.length) throw HttpErr(409, 'Không có bài học để đánh giá');
        var st = { queue: lessons.map(function (l) { return { lesson: l.code, level: 2, role: 'probe' }; }), done: 0, skipped: [], current: null, stretch: 0, handled: {} };
        var r = db.run("INSERT INTO assessments (user_id,kind,grade,status,started_at,state_json) VALUES (?,?,?,?,?,?)", user.id, 'diagnostic', grade, 'running', NOW(), JSON.stringify(st));
        var a = load(user.id, Number(r.lastInsertRowid)); var q = await nextItem(a); save(a);
        if (!q) { a.status = 'abandoned'; save(a); throw HttpErr(409, 'Chưa có câu hỏi phù hợp để đánh giá'); }
        return { assessmentId: a.id, grade: grade, maxItems: MAX_ITEMS, question: q, position: 1 };
      },
      async answer(user, id, body) {
        var a = load(user.id, id); if (a.status !== 'running' || !a.state.current) throw HttpErr(409, 'Bài đánh giá đã kết thúc');
        var cur = a.state.current; if (Number(body.questionId) !== cur.questionId) throw HttpErr(400, 'Sai câu hỏi hiện tại');
        var res = await call('POST', '/api/practice/answer', { questionId: cur.questionId, answer: body.answer });
        if (res.status !== 200) throw HttpErr(res.status, (res.json && res.json.error) || 'Không chấm được');
        var correct = !!res.json.correct, ms = Math.min(600000, Math.max(0, NOW() - cur.shownAt));
        db.run('UPDATE assessment_items SET correct=?, ms=?, answered_at=? WHERE assessment_id=? AND position=?', correct ? 1 : 0, ms, NOW(), a.id, cur.pos);
        a.state.done++;
        var st = a.state, h = st.handled[cur.lesson] || (st.handled[cur.lesson] = {});
        if (cur.jobRole === 'probe' && !correct) st.queue.unshift({ lesson: cur.lesson, level: 1, role: 'basic' });          // phân biệt khái niệm vs vận dụng
        else if (cur.jobRole === 'basic' && !correct) { var pre = prereqOf(cur.lesson); if (pre && !h.pre) { h.pre = 1; st.queue.unshift({ lesson: pre, level: 1, role: 'prereq' }); } }
        else if (cur.jobRole === 'probe' && correct && st.stretch < 3 && !h.stretch) { h.stretch = 1; st.stretch++; st.queue.push({ lesson: cur.lesson, level: 3, role: 'stretch' }); } // làm tốt → tăng độ khó
        var q = null; if (st.done < MAX_ITEMS) q = await nextItem(a); else st.current = null;
        if (!q) { a.status = 'done'; a.finished_at = NOW(); a.report = report(a); }
        save(a);
        return { correct: correct, reveal: res.json.reveal, partial: res.json.partial, finished: !q, position: st.done + 1, maxItems: MAX_ITEMS, question: q, report: q ? null : a.report, assessmentId: a.id };
      },
      get(user, id) { var a = load(user.id, id); var rep = a.report_json ? J(a.report_json, null) : null; return { id: a.id, status: a.status, grade: a.grade, startedAt: a.started_at, finishedAt: a.finished_at, report: rep, progress: { done: a.state.done, max: MAX_ITEMS } }; },
      latest(user) { var a = db.get("SELECT * FROM assessments WHERE user_id=? AND status='done' ORDER BY id DESC LIMIT 1", user.id); return a ? { id: a.id, finishedAt: a.finished_at, grade: a.grade, report: J(a.report_json, null) } : null; }
    };
  }

  // ================= LỘ TRÌNH CÁ NHÂN HÓA =================
  var DEFAULT_PREFS = { grade: 10, goal: 'on-thi', deadline: null, minutesPerDay: 45, studyDays: [1, 2, 3, 4, 5, 6], startDate: null };
  function normPrefs(p, cur) {
    p = Object.assign({}, DEFAULT_PREFS, cur || {}, p || {});
    p.grade = [9, 10, 11, 12].indexOf(Number(p.grade)) >= 0 ? Number(p.grade) : 10;
    p.minutesPerDay = Math.min(240, Math.max(10, Math.round(Number(p.minutesPerDay) || 45)));
    p.studyDays = (Array.isArray(p.studyDays) ? p.studyDays : DEFAULT_PREFS.studyDays).map(Number).filter(function (d) { return d >= 0 && d <= 6; }).filter(function (d, i, a) { return a.indexOf(d) === i; });
    if (!p.studyDays.length) throw HttpErr(400, 'Hãy chọn ít nhất một ngày học trong tuần');
    if (p.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(p.deadline)) throw HttpErr(400, 'Ngày mục tiêu không hợp lệ (YYYY-MM-DD)');
    p.goal = ['on-thi', 'cung-co', 'mat-goc', 'nang-cao'].indexOf(p.goal) >= 0 ? p.goal : 'on-thi';
    return p;
  }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseYmd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); }
  var EST = { learn: 25, practice: 20, review: 15, checkin: 20 };
  function buildPlan(db, userId, prefs, nowDate) {
    var M = mastery(db, userId), byCode = {}; M.lessons.forEach(function (l) { byCode[l.code] = l; });
    var progress = {}; db.all('SELECT l.code,p.status FROM learning_progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=?', userId).forEach(function (r) { progress[r.code] = r.status; });
    var prereq = {}; db.all('SELECT l.code a,p.code b FROM lesson_prereqs x JOIN lessons l ON l.id=x.lesson_id JOIN lessons p ON p.id=x.prereq_id').forEach(function (r) { (prereq[r.a] = prereq[r.a] || []).push(r.b); });
    var scope = M.lessons.filter(function (l) { return l.grade <= prefs.grade && l.grade >= prefs.grade - 1; });
    var tasks = [], seen = {};
    function push(kind, l, why, extra) { var k = kind + ':' + l.code; if (seen[k]) return; seen[k] = 1; tasks.push(Object.assign({ id: 't' + (tasks.length + 1), kind: kind, lesson: l.code, name: l.name, minutes: EST[kind], why: why, done: false }, extra || {})); }
    function needs(l) { return l.level === null ? (progress[l.code] ? 'practice' : 'learn') : l.level <= 3 ? 'practice' : null; }
    // 0) kết quả bài chẩn đoán gần nhất: ưu tiên bài bị đánh dấu có lỗ hổng (chỉ là gợi ý, cần xác nhận thêm bằng luyện tập)
    var ar = db.get("SELECT report_json FROM assessments WHERE user_id=? AND status='done' ORDER BY id DESC LIMIT 1", userId), arep = ar ? J(ar.report_json, null) : null;
    if (arep) (arep.topics || []).filter(function (t) { return t.errorKind; }).forEach(function (t) {
      var l = byCode[t.code]; if (!l || l.grade > prefs.grade || l.grade < prefs.grade - 1) return;
      (prereq[t.code] || []).forEach(function (pc) { var p = byCode[pc]; if (p && (p.level === null || p.level <= 3)) push(progress[pc] ? 'practice' : 'learn', p, 'Nền tảng của "' + l.name + '" (bài chẩn đoán gợi ý còn lỗ hổng)'); });
      push('practice', l, 'Bài chẩn đoán gợi ý: ' + t.errorKind);
    });
    // 1) lỗ hổng: bài yếu (đã có dữ liệu) kèm tiên quyết yếu/chưa học trước
    var weak = scope.filter(function (l) { return l.level !== null && l.level <= 3; }).sort(function (a, b) { return a.level - b.level; });
    weak.forEach(function (l) {
      (prereq[l.code] || []).forEach(function (pc) { var p = byCode[pc]; if (p && (p.level === null || p.level <= 3)) { if (p.level === null && !progress[pc]) push('learn', p, 'Kiến thức nền của "' + l.name + '"'); else push('practice', p, 'Củng cố nền của "' + l.name + '" (' + p.label + ')'); } });
      push('practice', l, 'Mức hiện tại: ' + l.label + ' — ' + l.reason);
    });
    // 2) nội dung chưa có dữ liệu theo thứ tự chương trình (tiên quyết đứng trước)
    scope.filter(function (l) { return l.level === null; }).forEach(function (l) {
      (prereq[l.code] || []).forEach(function (pc) { var p = byCode[pc]; if (p && p.level === null && !progress[pc]) push('learn', p, 'Kiến thức nền của "' + l.name + '"'); });
      if (!progress[l.code]) push('learn', l, 'Bài chưa học'); push('practice', l, 'Luyện sau khi học bài (chưa có dữ liệu)');
    });
    // 3) ôn tập: bài đã vững nhưng lâu chưa ôn
    scope.filter(function (l) { return l.level >= 4 && l.reviewDue; }).forEach(function (l) { push('review', l, 'Lâu chưa ôn (> 14 ngày)'); });
    if (prefs.goal === 'nang-cao') scope.filter(function (l) { return l.level === 4; }).forEach(function (l) { push('practice', l, 'Nâng từ "Vận dụng được" lên "Thành thạo"'); });
    // xếp lịch
    var start = parseYmd(prefs.startDate || ymd(nowDate)), end = prefs.deadline ? parseYmd(prefs.deadline) : new Date(start.getTime() + 27 * 86400000);
    if (end < start) throw HttpErr(400, 'Ngày mục tiêu phải sau ngày bắt đầu');
    var horizon = Math.min(120, Math.round((end - start) / 86400000) + 1);
    var cap = Math.floor(prefs.minutesPerDay * 0.85); // chừa 15% dự phòng
    var days = [], queue = tasks.slice(), reviewIns = [], weekIdx = 0;
    for (var d = 0; d < horizon; d++) {
      var date = new Date(start.getTime() + d * 86400000);
      if (prefs.studyDays.indexOf(date.getDay()) < 0) continue;
      var day = { date: ymd(date), weekday: date.getDay(), tasks: [], minutes: 0, buffer: prefs.minutesPerDay - cap };
      // ôn ngắt quãng các bài đã học 3 và 7 ngày trước trong kế hoạch
      reviewIns.filter(function (r) { return r.on <= d; }).forEach(function (r) { if (day.minutes + EST.review <= cap) { day.tasks.push({ id: 'r' + r.code + d, kind: 'review', lesson: r.code, name: r.name, minutes: EST.review, why: 'Ôn ngắt quãng sau khi học', done: false }); day.minutes += EST.review; r.on = 1e9; } });
      reviewIns = reviewIns.filter(function (r) { return r.on < 1e9; });
      while (queue.length && day.minutes + queue[0].minutes <= cap) { var t = queue.shift(); day.tasks.push(t); day.minutes += t.minutes; if (t.kind === 'learn' || t.kind === 'practice') { reviewIns.push({ code: t.lesson, name: t.name, on: d + 3 }); } }
      if (!day.tasks.length && queue.length) { var t0 = queue.shift(); t0 = Object.assign({}, t0, { minutes: Math.min(t0.minutes, cap), why: t0.why + ' (rút gọn cho vừa thời gian)' }); day.tasks.push(t0); day.minutes += t0.minutes; }
      days.push(day);
    }
    // bài kiểm tra nhỏ cuối mỗi tuần học (ngày học cuối tuần dương lịch)
    days.forEach(function (day, i) { var next = days[i + 1]; if (day.tasks.length && (!next || parseYmd(next.date).getDay() < parseYmd(day.date).getDay()) && day.minutes + EST.checkin <= prefs.minutesPerDay) { day.tasks.push({ id: 'c' + i, kind: 'checkin', lesson: null, name: 'Kiểm tra nhanh cuối tuần (10 câu các dạng đã học)', minutes: EST.checkin, why: 'Cập nhật hồ sơ năng lực và điều chỉnh lộ trình', done: false }); day.minutes += EST.checkin; } });
    var totalMin = tasks.reduce(function (s, t) { return s + t.minutes; }, 0), planned = days.reduce(function (s, d) { return s + d.minutes; }, 0);
    return { generatedAt: NOW(), prefs: prefs, basis: 'năng lực tính từ dữ liệu làm bài thật + quan hệ tiên quyết + thời gian rảnh bạn khai báo', days: days, unscheduled: queue.map(function (t) { return { kind: t.kind, lesson: t.lesson, name: t.name }; }),
      stats: { tasks: tasks.length, totalMinutes: totalMin, plannedMinutes: planned, studyDays: days.length, dataSufficient: M.enough },
      warnings: [].concat(queue.length ? ['Không đủ thời gian trước ngày mục tiêu cho ' + queue.length + ' nhiệm vụ. Hãy tăng thời gian mỗi ngày, thêm ngày học hoặc lùi mục tiêu.'] : [], M.enough ? [] : ['Chưa đủ dữ liệu đánh giá năng lực — lộ trình đang dựa nhiều vào thứ tự chương trình. Hãy làm bài đánh giá đầu vào để cá nhân hóa tốt hơn.'], !tasks.length ? ['Không có nhiệm vụ nào: các bài trong phạm vi đều đã ổn. Hãy thử mức nâng cao hoặc đổi lớp.'] : []),
      disclaimer: 'Lộ trình là gợi ý theo quy tắc, không hứa trước kết quả hay điểm thi.' };
  }

  // ================= GIÁM SÁT PHIÊN THI =================
  var EVENT_TYPES = { session_start: 'info', session_end: 'info', consent: 'info', fullscreen_enter: 'info', fullscreen_exit: 'warning', tab_hidden: 'warning', tab_visible: 'info', reload: 'warning', offline: 'notice', online: 'info', pause: 'info', resume: 'info', autosave_failed: 'notice', copy_attempt: 'notice',
    // Camera tư thế (tùy chọn, chạy trên máy học sinh — tích hợp từ alert2.0). Đều ở mức 'notice': KHÔNG tính vào số cảnh báo của quy chế.
    camera_start: 'info', camera_stop: 'info', camera_denied: 'notice', camera_error: 'notice', pose_glance: 'notice', pose_bow: 'notice', pose_turn_back: 'notice', pose_phone: 'notice' };
  var POLICY = { requireFullscreen: true, onFullscreenExit: 'warn', maxWarnings: 3, camera: { optional: true, recordsVideo: false, uploadsFrames: false, note: 'Camera tư thế chạy trên máy học sinh, tùy chọn; không ghi hình, không gửi ảnh; chỉ ghi tên sự kiện và thời điểm.' }, note: 'Các sự kiện chỉ để giáo viên/quản trị xem xét; không có kết luận gian lận tự động.' };

  // ================= ĐỀ CHIA SẺ =================
  var SHARED_FLOW = { draft: ['pending'], pending: ['approved', 'rejected', 'draft'], approved: ['draft'], rejected: ['draft'] };

  // ================= ĐIỀU PHỐI =================
  function create(db, call) {
    var ass = Ass(db, call);
    function roles(user) { var r = [user.role]; db.all('SELECT role FROM user_roles WHERE user_id=?', user.id).forEach(function (x) { r.push(x.role); }); return r; }
    function can(user, need) { var r = roles(user); if (r.indexOf('admin') >= 0) return true; if (need === 'moderator') return r.indexOf('moderator') >= 0; if (need === 'contributor') return r.indexOf('contributor') >= 0 || r.indexOf('moderator') >= 0 || true; return true; }
    function audit(user, action, target, detail) { db.run('INSERT INTO audit_log (at,user_id,action,target,detail_json) VALUES (?,?,?,?,?)', NOW(), user ? user.id : null, action, target || null, JSON.stringify(detail || {})); }
    function need(user, level) { if (!user) throw HttpErr(401, 'Cần đăng nhập'); if (level === 'admin' && roles(user).indexOf('admin') < 0) throw HttpErr(403, 'Chỉ quản trị viên'); if (level === 'moderator' && !can(user, 'moderator')) throw HttpErr(403, 'Cần quyền kiểm duyệt'); }
    var routes = [];
    function add(m, path, f) { var keys = []; var re = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$'); routes.push({ m: m, re: re, keys: keys, f: f }); }
    function str(v, name, max, min) { v = String(v === undefined || v === null ? '' : v).trim(); if (v.length < (min || 0)) throw HttpErr(400, name + ' quá ngắn'); if (v.length > max) throw HttpErr(400, name + ' quá dài (tối đa ' + max + ' ký tự)'); return v; }
    function int(v, name) { var n = Number(v); if (!Number.isInteger(n)) throw HttpErr(400, name + ' không hợp lệ'); return n; }

    // --- Công thức
    add('GET', '/api/formulas', function (c) { return { formulas: searchFormulas(db, c.query), total: db.get('SELECT COUNT(*) n FROM formulas').n, statusNote: 'review_required = chưa ai rà soát; numeric_checked = đã đối chiếu số tự động; teacher_reviewed = có người kiểm duyệt xác nhận.' }; });
    add('GET', '/api/formulas/facets', function () { return { grades: db.all('SELECT grade,COUNT(*) n FROM formulas GROUP BY grade ORDER BY grade'), topics: db.all('SELECT topic,grade,COUNT(*) n FROM formulas GROUP BY topic,grade ORDER BY grade,topic'), status: db.all('SELECT verification_status s,COUNT(*) n FROM formulas GROUP BY 1'), checklist: (root.MT_FORMULA_CHECKLIST || []).map(function (x) { var have = x[1].filter(function (id) { return db.get('SELECT 1 FROM formulas WHERE id=?', id); }); return { name: x[0], have: have.length, of: x[1].length }; }), missing: root.MT_FORMULA_MISSING || [] }; });
    add('GET', '/api/formulas/:id', function (c) { var r = db.get('SELECT * FROM formulas WHERE id=?', c.params.id); if (!r) throw HttpErr(404, 'Không có công thức này'); var f = formulaRow(r); f.relatedFull = (f.related || []).map(function (id) { var x = db.get('SELECT data_json FROM formulas WHERE id=?', id); return x ? { id: id, title: J(x.data_json, {}).title } : null; }).filter(Boolean); f.prereqFull = (f.prereq || []).map(function (id) { var x = db.get('SELECT data_json FROM formulas WHERE id=?', id); return x ? { id: id, title: J(x.data_json, {}).title } : null; }).filter(Boolean); return f; });
    add('POST', '/api/admin/formulas/:id/status', function (c) { need(c.user, 'moderator'); var st = str(c.body.status, 'Trạng thái', 30); if (['review_required', 'numeric_checked', 'teacher_reviewed', 'disputed'].indexOf(st) < 0) throw HttpErr(400, 'Trạng thái không hợp lệ'); var r = db.get('SELECT id FROM formulas WHERE id=?', c.params.id); if (!r) throw HttpErr(404, 'Không có công thức'); db.run('UPDATE formulas SET verification_status=?, locked=1, updated_at=? WHERE id=?', st, NOW(), c.params.id); audit(c.user, 'formula.status', c.params.id, { status: st, note: str(c.body.note || '', 'Ghi chú', 300) }); return { ok: true }; });

    // --- Hồ sơ năng lực & đánh giá
    add('GET', '/api/mastery', function (c) { need(c.user, 'user'); return mastery(db, c.user.id); });
    add('POST', '/api/assess/start', async function (c) { need(c.user, 'user'); return ass.start(c.user, c.body || {}); });
    add('POST', '/api/assess/:id/answer', async function (c) { need(c.user, 'user'); return ass.answer(c.user, int(c.params.id, 'id'), c.body || {}); });
    add('GET', '/api/assess/latest', function (c) { need(c.user, 'user'); return { assessment: ass.latest(c.user) }; });
    add('GET', '/api/assess/:id', function (c) { need(c.user, 'user'); return ass.get(c.user, int(c.params.id, 'id')); });

    // --- Lộ trình v2
    add('GET', '/api/plan2', function (c) { need(c.user, 'user'); var r = db.get('SELECT plan_json FROM study_plans WHERE user_id=? ORDER BY id DESC LIMIT 1', c.user.id); var plan = r ? J(r.plan_json, null) : null; var pr = db.get('SELECT prefs_json FROM plan_prefs WHERE user_id=?', c.user.id); return { plan: plan && plan.days && plan.prefs ? plan : null, prefs: Object.assign({}, DEFAULT_PREFS, pr ? J(pr.prefs_json, {}) : {}, { grade: (pr && J(pr.prefs_json, {}).grade) || c.user.grade || 10 }) }; });
    add('POST', '/api/plan2', function (c) {
      need(c.user, 'user'); var pr = db.get('SELECT prefs_json FROM plan_prefs WHERE user_id=?', c.user.id); var prefs = normPrefs(c.body && c.body.prefs, pr ? J(pr.prefs_json, {}) : null);
      var plan = buildPlan(db, c.user.id, prefs, new Date());
      db.run('INSERT INTO plan_prefs (user_id,prefs_json,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET prefs_json=excluded.prefs_json, updated_at=excluded.updated_at', c.user.id, JSON.stringify(prefs), NOW());
      db.run('INSERT INTO study_plans (user_id,plan_json,created_at) VALUES (?,?,?)', c.user.id, JSON.stringify(plan), NOW()); return { plan: plan };
    });
    add('POST', '/api/plan2/task', function (c) { need(c.user, 'user'); var r = db.get('SELECT id,plan_json FROM study_plans WHERE user_id=? ORDER BY id DESC LIMIT 1', c.user.id); if (!r) throw HttpErr(404, 'Chưa có lộ trình'); var plan = J(r.plan_json, null), hit = false; (plan.days || []).forEach(function (d) { d.tasks.forEach(function (t) { if (t.id === c.body.taskId && d.date === c.body.date) { t.done = !!c.body.done; hit = true; } }); }); if (!hit) throw HttpErr(404, 'Không thấy nhiệm vụ'); db.run('UPDATE study_plans SET plan_json=? WHERE id=?', JSON.stringify(plan), r.id); return { ok: true }; });

    // --- Giám sát thi
    add('GET', '/api/proctor/policy', function () { return { policy: POLICY, eventTypes: Object.keys(EVENT_TYPES), limits: ['Trình duyệt thông thường không cho website khóa thiết bị: người dùng vẫn có thể thoát toàn màn hình, đổi ứng dụng hoặc dùng phím hệ thống.', 'Nhật ký ghi nhận những gì trình duyệt cho phép; một sự kiện đơn lẻ (ví dụ mất mạng, bấm nhầm) không phải bằng chứng gian lận.', 'Ở bản chạy hoàn toàn trên trình duyệt, nhật ký lưu cục bộ và không chống được việc tự sửa; cần máy chủ để bảo vệ đáng tin cậy.', 'Camera nhận diện tư thế (nếu học sinh bật) chỉ đoán từ vị trí đầu/vai nên dễ nhầm (ánh sáng, góc đặt máy, thói quen cúi nhìn nháp). Sự kiện tư thế chỉ là gợi ý để người xem xét, không phải bằng chứng.'] }; });
    add('POST', '/api/proctor/start', function (c) {
      need(c.user, 'user'); var aid = int(c.body.attemptId, 'attemptId'); var at = db.get('SELECT id,user_id,status FROM exam_attempts WHERE id=?', aid); if (!at || at.user_id !== c.user.id) throw HttpErr(404, 'Không tìm thấy lượt thi');
      if (c.body.consent !== true) throw HttpErr(400, 'Cần xác nhận đã đọc quy chế trước khi thi có giám sát');
      var s = db.get('SELECT * FROM proctor_sessions WHERE attempt_id=?', aid);
      if (!s) { var r = db.run('INSERT INTO proctor_sessions (attempt_id,user_id,started_at,consent_at,policy_json,last_chain) VALUES (?,?,?,?,?,?)', aid, c.user.id, NOW(), NOW(), JSON.stringify(POLICY), 'genesis'); s = db.get('SELECT * FROM proctor_sessions WHERE id=?', Number(r.lastInsertRowid)); logEvent(s, 'consent', {}); logEvent(s, 'session_start', {}); }
      else logEvent(s, 'resume', { reason: 'mở lại phiên' });
      return { sessionId: s.id, policy: POLICY };
    });
    function logEvent(s, type, meta, clientAt) {
      if (!(type in EVENT_TYPES)) throw HttpErr(400, 'Loại sự kiện không hợp lệ');
      var seq = (db.get('SELECT COALESCE(MAX(seq),0) m FROM proctor_events WHERE session_id=?', s.id).m) + 1;
      var at = NOW(), m = JSON.stringify(Object.assign({}, meta || {}, clientAt ? { clientAt: Number(clientAt) || null } : {}));
      if (m.length > 600) m = JSON.stringify({ truncated: true });
      var prev = db.get('SELECT last_chain c FROM proctor_sessions WHERE id=?', s.id).c, chain = hash53(prev + '|' + seq + '|' + type + '|' + at + '|' + m);
      db.run('INSERT INTO proctor_events (session_id,seq,type,severity,at,meta_json,chain) VALUES (?,?,?,?,?,?,?)', s.id, seq, type, EVENT_TYPES[type], at, m, chain);
      db.run('UPDATE proctor_sessions SET last_chain=?, ended_at=CASE WHEN ?=\'session_end\' THEN ? ELSE ended_at END WHERE id=?', chain, type, at, s.id);
      return seq;
    }
    add('POST', '/api/proctor/event', function (c) {
      need(c.user, 'user'); var s = db.get('SELECT * FROM proctor_sessions WHERE id=? AND user_id=?', int(c.body.sessionId, 'sessionId'), c.user.id); if (!s) throw HttpErr(404, 'Không có phiên giám sát');
      if (s.ended_at) throw HttpErr(409, 'Phiên đã kết thúc');
      var recent = db.get('SELECT COUNT(*) n FROM proctor_events WHERE session_id=? AND at>?', s.id, NOW() - 10000).n; if (recent > 40) throw HttpErr(429, 'Quá nhiều sự kiện');
      var seq = logEvent(s, String(c.body.type), c.body.meta && typeof c.body.meta === 'object' ? c.body.meta : {}, c.body.clientAt);
      var w = db.get("SELECT COUNT(*) n FROM proctor_events WHERE session_id=? AND severity='warning'", s.id).n;
      return { seq: seq, warnings: w, maxWarnings: POLICY.maxWarnings, overLimit: w > POLICY.maxWarnings };
    });
    function summary(s) {
      var ev = db.all('SELECT seq,type,severity,at,meta_json,status FROM proctor_events WHERE session_id=? ORDER BY seq', s.id).map(function (e) { return { seq: e.seq, type: e.type, severity: e.severity, at: e.at, meta: J(e.meta_json, {}), status: e.status }; });
      var counts = {}; ev.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });
      // kiểm tra tính toàn vẹn chuỗi (phát hiện sửa/xóa sự kiện giữa chừng)
      var rows = db.all('SELECT seq,type,at,meta_json,chain FROM proctor_events WHERE session_id=? ORDER BY seq', s.id), prev = 'genesis', ok = true; rows.forEach(function (r) { var exp = hash53(prev + '|' + r.seq + '|' + r.type + '|' + r.at + '|' + r.meta_json); if (exp !== r.chain) ok = false; prev = r.chain; });
      return { sessionId: s.id, attemptId: s.attempt_id, startedAt: s.started_at, endedAt: s.ended_at, consentAt: s.consent_at, events: ev, counts: counts, warnings: ev.filter(function (e) { return e.severity === 'warning'; }).length, chainIntact: ok,
        interpretation: 'Chỉ thống kê sự kiện, không kết luận gian lận. Mất mạng/tải lại có thể do sự cố kỹ thuật; cần người xem xét kèm ngữ cảnh.' };
    }
    add('GET', '/api/proctor/attempt/:id', function (c) { need(c.user, 'user'); var s = db.get('SELECT * FROM proctor_sessions WHERE attempt_id=?', int(c.params.id, 'id')); if (!s) return { session: null }; if (s.user_id !== c.user.id && roles(c.user).indexOf('admin') < 0 && roles(c.user).indexOf('moderator') < 0) throw HttpErr(403, 'Không có quyền xem'); return { session: summary(s) }; });
    add('POST', '/api/proctor/end', function (c) { need(c.user, 'user'); var s = db.get('SELECT * FROM proctor_sessions WHERE id=? AND user_id=?', int(c.body.sessionId, 'sessionId'), c.user.id); if (!s) throw HttpErr(404, 'Không có phiên'); if (!s.ended_at) logEvent(s, 'session_end', {}); return { ok: true }; });
    add('GET', '/api/admin/proctor', function (c) { need(c.user, 'moderator'); var rows = db.all('SELECT s.*, (SELECT COUNT(*) FROM proctor_events e WHERE e.session_id=s.id AND e.severity=\'warning\') w FROM proctor_sessions s ORDER BY s.id DESC LIMIT 100'); audit(c.user, 'proctor.list', null, {}); return { sessions: rows.map(function (s) { return { id: s.id, attemptId: s.attempt_id, userId: s.user_id, startedAt: s.started_at, endedAt: s.ended_at, warnings: s.w }; }) }; });
    add('POST', '/api/admin/proctor/event/:sid/:seq', function (c) { need(c.user, 'moderator'); var st = String(c.body.status); if (['logged', 'reviewed_ok', 'reviewed_concern'].indexOf(st) < 0) throw HttpErr(400, 'Trạng thái không hợp lệ'); var r = db.run('UPDATE proctor_events SET status=? WHERE session_id=? AND seq=?', st, int(c.params.sid, 'sid'), int(c.params.seq, 'seq')); if (!r.changes) throw HttpErr(404, 'Không có sự kiện'); audit(c.user, 'proctor.review', c.params.sid + '#' + c.params.seq, { status: st }); return { ok: true }; });

    // --- Đề chia sẻ
    function sharedRow(r, withIds) { var ids = J(r.question_ids_json, []); var o = { id: r.id, title: r.title, description: r.description, grade: r.grade, durationMin: r.duration_min, difficulty: r.difficulty, kind: r.kind, questions: ids.length, status: r.status, version: r.version, owner: r.author_credit, ownerId: r.owner_id, updatedAt: r.updated_at, copyrightNote: r.copyright_note, reviewNote: r.review_note, attempts: db.get("SELECT COUNT(*) n FROM generated_exams WHERE name LIKE ?", '%[đề chia sẻ #' + r.id + ']%').n }; if (withIds) o.questionIds = ids; return o; }
    function checkShared(ids) {
      var problems = []; if (ids.length < 5) problems.push('Đề cần ít nhất 5 câu (hiện có ' + ids.length + ').'); if (ids.length > 60) problems.push('Đề tối đa 60 câu.');
      if (new Set(ids).size !== ids.length) problems.push('Có câu bị trùng trong đề.');
      var texts = {}; ids.forEach(function (id) { var q = db.get('SELECT id,moderation,verification_status,answer,correct_index,type,statements_json,stem,stem_hash FROM questions WHERE id=?', id); if (!q) { problems.push('Câu #' + id + ' không tồn tại.'); return; } if (q.moderation !== 'approved') problems.push('Câu #' + id + ' chưa được duyệt (' + q.moderation + ').'); if (q.verification_status !== 'verified') problems.push('Câu #' + id + ' chưa kiểm chứng đáp án.'); var hasAns = q.type === 'mcq' ? q.correct_index !== null : q.type === 'tf' ? !!q.statements_json : q.answer !== null && q.answer !== ''; if (!hasAns) problems.push('Câu #' + id + ' thiếu đáp án.'); if (texts[q.stem_hash]) problems.push('Câu #' + id + ' trùng nội dung với câu #' + texts[q.stem_hash] + '.'); texts[q.stem_hash] = id; });
      return problems;
    }
    add('GET', '/api/shared', function (c) {
      var q = c.query, where = ["status='approved'"], p = [];
      if (q.grade) { where.push('grade=?'); p.push(Number(q.grade)); } if (q.kind) { where.push('kind=?'); p.push(q.kind); } if (q.maxDuration) { where.push('duration_min<=?'); p.push(Number(q.maxDuration)); } if (q.difficulty) { where.push('difficulty=?'); p.push(Number(q.difficulty)); } if (q.author) { where.push('author_credit LIKE ?'); p.push('%' + q.author + '%'); } if (q.since) { where.push('updated_at>=?'); p.push(Number(q.since)); }
      if (q.q) { where.push('(title LIKE ? OR description LIKE ?)'); p.push('%' + q.q + '%', '%' + q.q + '%'); }
      return { exams: db.all('SELECT * FROM shared_exams WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC LIMIT 100', ...p).map(function (r) { return sharedRow(r); }), scope: 'Chỉ gồm đề đã được duyệt trong dữ liệu của trình duyệt này.' };
    });
    add('GET', '/api/shared/mine', function (c) { need(c.user, 'user'); return { exams: db.all('SELECT * FROM shared_exams WHERE owner_id=? ORDER BY updated_at DESC', c.user.id).map(function (r) { return sharedRow(r, true); }) }; });
    add('GET', '/api/shared/queue', function (c) { need(c.user, 'moderator'); return { exams: db.all("SELECT * FROM shared_exams WHERE status='pending' ORDER BY updated_at").map(function (r) { return sharedRow(r, true); }), reports: db.all("SELECT * FROM content_reports WHERE status='open' ORDER BY id DESC LIMIT 50") }; });
    add('GET', '/api/shared/:id', function (c) { var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); if (!r) throw HttpErr(404, 'Không tìm thấy đề'); var mod = c.user && (roles(c.user).indexOf('admin') >= 0 || roles(c.user).indexOf('moderator') >= 0); if (r.status !== 'approved' && !(c.user && (c.user.id === r.owner_id || mod))) throw HttpErr(404, 'Không tìm thấy đề'); var o = sharedRow(r, false); o.versions = db.all('SELECT version,note,at FROM shared_exam_versions WHERE shared_id=? ORDER BY version', r.id); return o; });
    add('POST', '/api/shared', function (c) { // tạo bản nháp từ một đề đã tạo của chính người dùng
      need(c.user, 'user'); var exId = int(c.body.examId, 'examId'); var ex = db.get('SELECT * FROM generated_exams WHERE id=? AND user_id=?', exId, c.user.id); if (!ex) throw HttpErr(404, 'Không tìm thấy đề của bạn');
      var ids = db.all('SELECT question_id q FROM generated_exam_items WHERE exam_id=? ORDER BY position', exId).map(function (x) { return x.q; });
      var cfg = J(ex.config_json, {}); var title = str(c.body.title || ex.name.replace(/\s*\[đề chia sẻ #\d+\]/, ''), 'Tiêu đề', 120, 3);
      var r = db.run('INSERT INTO shared_exams (owner_id,title,description,source_exam_id,grade,duration_min,difficulty,kind,question_ids_json,status,version,author_credit,copyright_note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', c.user.id, title, str(c.body.description || '', 'Mô tả', 600), exId, Number(c.body.grade) || cfg.grade || null, ex.duration_min, Math.min(4, Math.max(1, Number(c.body.difficulty) || 2)), str(c.body.kind || 'luyện tập', 'Loại đề', 30), JSON.stringify(ids), 'draft', 1, str(c.body.author || c.user.name, 'Tác giả', 60), str(c.body.copyrightNote || 'Câu hỏi do MathTutor sinh/biên soạn; người đăng cam kết không chứa nội dung vi phạm bản quyền.', 'Bản quyền', 300), NOW(), NOW());
      var id = Number(r.lastInsertRowid); db.run('INSERT INTO shared_exam_versions (shared_id,version,question_ids_json,note,at) VALUES (?,?,?,?,?)', id, 1, JSON.stringify(ids), 'bản nháp đầu tiên', NOW()); return { id: id, problems: checkShared(ids) };
    });
    function ownerOnly(c, r) { if (!r) throw HttpErr(404, 'Không tìm thấy đề'); if (r.owner_id !== c.user.id && roles(c.user).indexOf('admin') < 0) throw HttpErr(403, 'Chỉ chủ sở hữu mới được sửa đề'); }
    add('POST', '/api/shared/:id/update', function (c) {
      need(c.user, 'user'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); ownerOnly(c, r); if (r.status === 'pending') throw HttpErr(409, 'Đề đang chờ duyệt; hãy rút lại trước khi sửa');
      var b = c.body || {}; var wasApproved = r.status === 'approved';
      db.run("UPDATE shared_exams SET title=?, description=?, grade=?, difficulty=?, kind=?, copyright_note=?, status='draft', version=version+?, updated_at=? WHERE id=?", b.title ? str(b.title, 'Tiêu đề', 120, 3) : r.title, b.description !== undefined ? str(b.description, 'Mô tả', 600) : r.description, b.grade ? Number(b.grade) : r.grade, b.difficulty ? Math.min(4, Math.max(1, Number(b.difficulty))) : r.difficulty, b.kind ? str(b.kind, 'Loại', 30) : r.kind, b.copyrightNote ? str(b.copyrightNote, 'Bản quyền', 300) : r.copyright_note, wasApproved ? 1 : 0, NOW(), r.id);
      if (Array.isArray(b.questionIds)) { var ids = b.questionIds.map(Number).filter(Number.isInteger); db.run('UPDATE shared_exams SET question_ids_json=? WHERE id=?', JSON.stringify(ids), r.id); }
      var cur = db.get('SELECT version,question_ids_json q FROM shared_exams WHERE id=?', r.id); db.run('INSERT INTO shared_exam_versions (shared_id,version,question_ids_json,note,at) VALUES (?,?,?,?,?) ON CONFLICT(shared_id,version) DO UPDATE SET question_ids_json=excluded.question_ids_json, at=excluded.at', r.id, cur.version, cur.q, str(b.note || 'chỉnh sửa', 'Ghi chú', 200), NOW());
      return { ok: true, problems: checkShared(J(cur.q, [])) };
    });
    add('POST', '/api/shared/:id/check', function (c) { need(c.user, 'user'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); ownerOnly(c, r); return { problems: checkShared(J(r.question_ids_json, [])) }; });
    add('POST', '/api/shared/:id/submit', function (c) { need(c.user, 'user'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); ownerOnly(c, r); if (r.status !== 'draft') throw HttpErr(409, 'Chỉ bản nháp mới gửi duyệt được'); var pr = checkShared(J(r.question_ids_json, [])); if (pr.length) throw Object.assign(HttpErr(422, 'Đề chưa đạt kiểm tra: ' + pr[0]), { problems: pr }); db.run("UPDATE shared_exams SET status='pending', updated_at=? WHERE id=?", NOW(), r.id); return { ok: true }; });
    add('POST', '/api/shared/:id/withdraw', function (c) { need(c.user, 'user'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); ownerOnly(c, r); if (r.status !== 'pending' && r.status !== 'approved') throw HttpErr(409, 'Không thể rút lại'); db.run("UPDATE shared_exams SET status='draft', updated_at=? WHERE id=?", NOW(), r.id); return { ok: true }; });
    add('POST', '/api/shared/:id/review', function (c) {
      need(c.user, 'moderator'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); if (!r) throw HttpErr(404, 'Không tìm thấy đề'); var dec = String(c.body.decision); if (['approved', 'rejected'].indexOf(dec) < 0) throw HttpErr(400, 'Quyết định không hợp lệ'); if (r.status !== 'pending') throw HttpErr(409, 'Đề không ở trạng thái chờ duyệt');
      if (r.owner_id === c.user.id && roles(c.user).indexOf('admin') < 0) throw HttpErr(403, 'Không tự duyệt đề của chính mình');
      if (dec === 'approved') { var pr = checkShared(J(r.question_ids_json, [])); if (pr.length) throw HttpErr(422, 'Đề không đạt kiểm tra: ' + pr[0]); }
      db.run('UPDATE shared_exams SET status=?, reviewed_by=?, review_note=?, updated_at=? WHERE id=?', dec, c.user.id, str(c.body.note || '', 'Ghi chú', 400), NOW(), r.id); audit(c.user, 'shared.review', String(r.id), { decision: dec }); return { ok: true };
    });
    add('POST', '/api/shared/:id/start', function (c) { // làm đề công khai: sao chép thành đề riêng → dùng luồng thi sẵn có
      need(c.user, 'user'); var r = db.get('SELECT * FROM shared_exams WHERE id=?', int(c.params.id, 'id')); if (!r || r.status !== 'approved') throw HttpErr(404, 'Đề không công khai');
      var ids = J(r.question_ids_json, []); var ex = db.run("INSERT INTO generated_exams (user_id,name,config_json,matrix_json,mode,duration_min,version,created_at) VALUES (?,?,?,?,?,?,?,?)", c.user.id, r.title + ' [đề chia sẻ #' + r.id + ']', JSON.stringify({ sharedId: r.id, sharedVersion: r.version }), '{}', 'strict', r.duration_min || 45, 1, NOW());
      var exId = Number(ex.lastInsertRowid); ids.forEach(function (qid, i) { db.run('INSERT INTO generated_exam_items (exam_id,position,question_id,section,points) VALUES (?,?,?,?,?)', exId, i + 1, qid, 'mcq', 1); }); return { examId: exId };
    });
    add('POST', '/api/shared/:id/report', function (c) { need(c.user, 'user'); var r = db.get('SELECT id FROM shared_exams WHERE id=?', int(c.params.id, 'id')); if (!r) throw HttpErr(404, 'Không tìm thấy đề'); db.run('INSERT INTO content_reports (reporter_id,target_kind,target_id,reason,created_at) VALUES (?,?,?,?,?)', c.user.id, 'shared_exam', String(r.id), str(c.body.reason, 'Lý do', 500, 5), NOW()); return { ok: true }; });
    add('POST', '/api/admin/reports/content/:id', function (c) { need(c.user, 'moderator'); db.run('UPDATE content_reports SET status=? WHERE id=?', c.body.status === 'dismissed' ? 'dismissed' : 'resolved', int(c.params.id, 'id')); audit(c.user, 'report.resolve', c.params.id, {}); return { ok: true }; });

    // --- Vai trò & nhật ký
    add('GET', '/api/admin/roles', function (c) { need(c.user, 'admin'); return { users: db.all('SELECT id,email,name,role FROM users').map(function (u) { return Object.assign(u, { extraRoles: db.all('SELECT role FROM user_roles WHERE user_id=?', u.id).map(function (x) { return x.role; }) }); }), roles: ['student', 'contributor', 'moderator', 'admin'], note: 'Ở bản tĩnh chỉ có một người dùng cục bộ; phân quyền chỉ có tác dụng bảo vệ thật khi chạy với máy chủ có tài khoản.' }; });
    add('POST', '/api/admin/roles', function (c) { need(c.user, 'admin'); var uid = int(c.body.userId, 'userId'), role = String(c.body.role), on = c.body.on !== false; if (['contributor', 'moderator'].indexOf(role) < 0) throw HttpErr(400, 'Chỉ cấp vai trò contributor/moderator ở đây'); if (!db.get('SELECT id FROM users WHERE id=?', uid)) throw HttpErr(404, 'Không có người dùng'); if (on) db.run('INSERT OR IGNORE INTO user_roles (user_id,role,granted_by,granted_at) VALUES (?,?,?,?)', uid, role, c.user.id, NOW()); else db.run('DELETE FROM user_roles WHERE user_id=? AND role=?', uid, role); audit(c.user, 'role.' + (on ? 'grant' : 'revoke'), String(uid), { role: role }); return { ok: true }; });
    add('GET', '/api/admin/audit', function (c) { need(c.user, 'admin'); return { entries: db.all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').map(function (e) { return { id: e.id, at: e.at, userId: e.user_id, action: e.action, target: e.target, detail: J(e.detail_json, {}) }; }) }; });
    add('GET', '/api/admin/quality', function (c) { need(c.user, 'moderator'); return quality(db); });
    add('GET', '/api/ext/status', function () { return { schema: getVersion(db), migrations: MIGRATIONS.map(function (m) { return m.name; }), formulas: db.get('SELECT COUNT(*) n FROM formulas').n }; });

    return {
      migrate: function () { return migrate(db); },
      async handle(method, pathname, query, body, user) {
        for (var i = 0; i < routes.length; i++) {
          var r = routes[i]; if (r.m !== method) continue; var m = r.re.exec(pathname); if (!m) continue;
          var params = {}; r.keys.forEach(function (k, j) { params[k] = decodeURIComponent(m[j + 1]); });
          try { var out = await r.f({ query: query || {}, body: body || {}, params: params, user: user }); return { status: 200, json: out }; }
          catch (e) { return { status: e.status || 500, json: Object.assign({ error: e.message }, e.problems ? { problems: e.problems } : {}) }; }
        }
        return null;
      }
    };
  }

  // ================= KIỂM TRA CHẤT LƯỢNG NGÂN HÀNG =================
  function quality(db) {
    var total = db.get('SELECT COUNT(*) n FROM questions').n;
    var dup = db.all('SELECT stem_hash h, COUNT(*) n, MIN(id) minid FROM questions GROUP BY stem_hash HAVING n>1 ORDER BY n DESC LIMIT 50');
    var noAns = db.all("SELECT id FROM questions WHERE (type='mcq' AND correct_index IS NULL) OR (type='short' AND (answer IS NULL OR answer='')) LIMIT 100");
    var noSol = db.get('SELECT COUNT(*) n FROM questions q WHERE NOT EXISTS (SELECT 1 FROM solutions s WHERE s.question_id=q.id)').n;
    var noLesson = db.get('SELECT COUNT(*) n FROM questions WHERE lesson_id IS NULL').n;
    var byVer = db.all('SELECT verification_status s, COUNT(*) n FROM questions GROUP BY 1'), byMod = db.all('SELECT moderation m, COUNT(*) n FROM questions GROUP BY 1'), byOrigin = db.all('SELECT origin o, COUNT(*) n FROM questions GROUP BY 1');
    var ai = db.get("SELECT COUNT(*) n FROM questions WHERE origin='ai' AND moderation<>'approved'").n;
    var lessonsNoQ = db.all("SELECT l.code FROM lessons l WHERE l.published=1 AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.lesson_id=l.id AND q.moderation='approved')").map(function (x) { return x.code; });
    return { total: total, duplicateGroups: dup, missingAnswer: noAns.map(function (x) { return x.id; }), withoutSolution: noSol, withoutLesson: noLesson, byVerification: byVer, byModeration: byMod, byOrigin: byOrigin, aiPendingReview: ai, lessonsWithoutApprovedQuestions: lessonsNoQ,
      note: 'Phân loại "verified" của câu do bộ sinh = đã chạy kiểm chứng số của hệ thống, chưa phải giáo viên rà soát. Câu AI tạo luôn ở trạng thái chờ kiểm duyệt.' };
  }

  // ================= LẮP VÀO BACKEND TĨNH =================
  function install(backend) {
    var db = backend.db, orig = backend.request;
    var info = migrate(db);
    var ext = create(db, function (m, u, b) { return orig(m, u, b); });
    backend.request = async function (method, url, body) {
      var u = new URL(url, 'http://x');
      var user = backend.currentUser ? backend.currentUser() : db.get('SELECT * FROM users ORDER BY id LIMIT 1');
      var r = await ext.handle(method, u.pathname, Object.fromEntries(u.searchParams), body, user);
      if (r) return r;
      var res = await orig(method, url, body);
      // Bản chụp đề khi bắt đầu lượt thi: lưu danh sách câu + điểm + mã băm nội dung tại thời điểm đó.
      var mm = method === 'POST' && /^\/api\/exams\/(\d+)\/attempts$/.exec(u.pathname);
      if (mm && res.status === 200 && res.json) {
        try {
          var aid = res.json.attemptId || res.json.id || (res.json.attempt && res.json.attempt.id);
          if (aid && !db.get('SELECT 1 FROM attempt_snapshots WHERE attempt_id=?', aid)) {
            var items = db.all('SELECT i.position,i.question_id,i.section,i.points,q.stem_hash FROM generated_exam_items i JOIN questions q ON q.id=i.question_id WHERE i.exam_id=? ORDER BY i.position', Number(mm[1]));
            db.run('INSERT INTO attempt_snapshots (attempt_id,exam_id,snapshot_json,taken_at) VALUES (?,?,?,?)', aid, Number(mm[1]), JSON.stringify({ items: items }), NOW());
          }
        } catch (e) { /* bản chụp là phần bổ trợ: không làm hỏng việc bắt đầu thi */ }
      }
      return res;
    };
    backend.ext = ext; backend.migration = info; return backend;
  }
  var api = { migrate: migrate, create: create, install: install, formulaContext: formulaContext, mastery: mastery, masteryFor: masteryFor, buildPlan: buildPlan, normPrefs: normPrefs, quality: quality, MIGRATIONS: MIGRATIONS, fold: fold, searchFormulas: searchFormulas, EVENT_TYPES: EVENT_TYPES };
  root.MTExt = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
