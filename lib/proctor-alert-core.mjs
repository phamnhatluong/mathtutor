// Hệ thống phân quyền 3 cấp (Admin -> Nhà trường -> Giáo viên) & gửi biên bản phát hiện gian lận (kèm ảnh bằng chứng JPEG)
// trực tiếp về Gmail Nhà trường + Email Giáo viên qua giao thức SMTP over TLS (smtp.gmail.com:465, không phụ thuộc gói npm ngoài).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';

const DEFAULT_ADMIN_EMAILS = ['nhatluonggamer@gmail.com'];
const KV_REGISTRY_KEY = 'mt:proctor:registry:v1';
const MAX_INCIDENTS = 240;
const MAX_IMAGE_DATA_URL_LEN = 1_200_000;

let memoryRegistry = null;

function jsonResponse(status, obj, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

export function isValidEmail(email) {
  const s = normalizeEmail(email);
  return s.length >= 5 && s.length <= 140 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
}

export function maskEmail(email) {
  const s = normalizeEmail(email);
  const at = s.indexOf('@');
  if (at <= 0) return '';
  const user = s.slice(0, at);
  const domain = s.slice(at);
  if (user.length <= 2) return user[0] + '***' + domain;
  return user.slice(0, 2) + '***' + user.slice(-1) + domain;
}

function deriveVaultKey(env = {}) {
  const secret = String(
    env.PROCTOR_SECRET ||
    env.ADMIN_TOKEN ||
    env.CLOUDINARY_API_SECRET ||
    env.GEMINI_API_KEY ||
    env.FIREBASE_API_KEY ||
    'mathtutor-proctor-school-vault-v1'
  );
  return crypto.createHash('sha256').update('mt-proctor-v1:' + secret).digest();
}

export function encryptSmtpCredentials(creds, env = {}) {
  const gmail = normalizeEmail(creds && creds.gmail);
  const pass = String((creds && creds.pass) || '').trim();
  if (!gmail || !pass) return '';
  const key = deriveVaultKey(env);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const payload = JSON.stringify({
    gmail,
    pass,
    schoolName: String((creds && creds.schoolName) || '').slice(0, 140),
    at: Date.now(),
  });
  const enc = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'v1.' + iv.toString('base64url') + '.' + tag.toString('base64url') + '.' + enc.toString('base64url');
}

export function decryptSmtpCredentials(token, env = {}) {
  const raw = String(token || '').trim();
  if (!raw.startsWith('v1.')) return null;
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  try {
    const key = deriveVaultKey(env);
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const enc = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(json);
    if (!parsed || !isValidEmail(parsed.gmail) || !parsed.pass) return null;
    return {
      gmail: normalizeEmail(parsed.gmail),
      pass: String(parsed.pass),
      schoolName: String(parsed.schoolName || ''),
    };
  } catch (_) {
    return null;
  }
}

export function normalizeGmailAppPassword(pass, gmail) {
  const raw = String(pass || '').trim();
  const compact = raw.replace(/\s+/g, '');
  if (/^@(gmail|googlemail)\.com$/i.test((normalizeEmail(gmail).match(/@.+$/) || [''])[0]) && /^[A-Za-z0-9]{16}$/.test(compact) && /\s/.test(raw)) {
    return compact;
  }
  return raw;
}

function parseDataUrlImage(dataUrl) {
  const s = String(dataUrl || '').trim();
  if (!s || s.length > MAX_IMAGE_DATA_URL_LEN) return null;
  const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(s);
  if (!m) return null;
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const b64 = m[2].replace(/\s+/g, '');
  if (!b64 || b64.length < 32) return null;
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { mime, base64: b64, ext, filename: `bang-chung-gian-lan.${ext}` };
}

function wrapBase64Lines(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const lines = [];
  for (let i = 0; i < clean.length; i += 76) {
    lines.push(clean.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

function encodeMimeHeaderUtf8(str) {
  const clean = String(str || '').replace(/[\r\n]+/g, ' ').trim();
  return '=?UTF-8?B?' + Buffer.from(clean, 'utf8').toString('base64') + '?=';
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildMimeViolationEmail({
  fromEmail,
  fromName,
  toEmails,
  subject,
  htmlBody,
  textBody,
  imageAttachment,
}) {
  const mixedBoundary = 'mt_mixed_' + crypto.randomBytes(10).toString('hex');
  const relatedBoundary = 'mt_rel_' + crypto.randomBytes(10).toString('hex');
  const altBoundary = 'mt_alt_' + crypto.randomBytes(10).toString('hex');
  const msgId = `<${Date.now()}.${crypto.randomBytes(6).toString('hex')}@mathtutor.proctor>`;
  const dateHdr = new Date().toUTCString();

  const headers = [
    `From: ${encodeMimeHeaderUtf8(fromName || 'MathTutor Giám sát Thi cử')} <${fromEmail}>`,
    `To: ${toEmails.join(', ')}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    `Date: ${dateHdr}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
  ];

  const textB64 = wrapBase64Lines(Buffer.from(String(textBody || ''), 'utf8').toString('base64'));
  const htmlB64 = wrapBase64Lines(Buffer.from(String(htmlBody || ''), 'utf8').toString('base64'));

  if (!imageAttachment) {
    headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    return [
      ...headers,
      '',
      `--${altBoundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      textB64,
      `--${altBoundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      htmlB64,
      `--${altBoundary}--`,
      '',
    ].join('\r\n');
  }

  const imgB64 = wrapBase64Lines(imageAttachment.base64);
  headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);
  return [
    ...headers,
    '',
    `--${mixedBoundary}`,
    `Content-Type: multipart/related; boundary="${relatedBoundary}"`,
    '',
    `--${relatedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    textB64,
    `--${altBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    htmlB64,
    `--${altBoundary}--`,
    '',
    `--${relatedBoundary}`,
    `Content-Type: ${imageAttachment.mime}; name="${imageAttachment.filename}"`,
    'Content-Transfer-Encoding: base64',
    'Content-ID: <evidence_photo>',
    `Content-Disposition: inline; filename="${imageAttachment.filename}"`,
    '',
    imgB64,
    `--${relatedBoundary}--`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: ${imageAttachment.mime}; name="${imageAttachment.filename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${imageAttachment.filename}"`,
    '',
    imgB64,
    `--${mixedBoundary}--`,
    '',
  ].join('\r\n');
}

export function sendGmailSmtp({
  gmail,
  pass,
  toEmails,
  mimeMessage,
  host = 'smtp.gmail.com',
  port = 465,
  timeoutMs = 12000,
}) {
  const cleanUser = normalizeEmail(gmail);
  const cleanPass = normalizeGmailAppPassword(pass, cleanUser);
  const recipients = Array.from(new Set((toEmails || []).map(normalizeEmail).filter(isValidEmail)));
  if (!isValidEmail(cleanUser) || !cleanPass) {
    return Promise.reject(new Error('Thiếu địa chỉ Gmail hoặc mật khẩu của nhà trường.'));
  }
  if (!recipients.length) {
    return Promise.reject(new Error('Không có địa chỉ email người nhận hợp lệ.'));
  }

  return new Promise((resolve, reject) => {
    const sock = tls.connect({ host, port, servername: host });
    let settled = false;
    let buffer = '';
    let currentLines = [];
    let waiter = null;

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { sock.end(); } catch (_) {}
      try { sock.destroy(); } catch (_) {}
      if (err) reject(err);
      else resolve(val);
    };

    const timer = setTimeout(() => {
      finish(new Error('Quá thời gian kết nối máy chủ SMTP Gmail (12s).'));
    }, timeoutMs);

    const nextResponse = () => new Promise((res, rej) => {
      waiter = { res, rej };
      flushLines();
    });

    function flushLines() {
      if (!waiter) return;
      for (;;) {
        const nl = buffer.indexOf('\r\n');
        if (nl < 0) return;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        currentLines.push(line);
        if (/^\d{3} /.test(line) || line.length === 3) {
          const code = Number(line.slice(0, 3));
          const fullText = currentLines.join('\n');
          currentLines = [];
          const w = waiter;
          waiter = null;
          w.res({ code, text: fullText });
          return;
        }
      }
    }

    sock.on('error', (e) => finish(new Error('Lỗi kết nối TLS Gmail: ' + e.message)));
    sock.on('close', () => {
      if (!settled && waiter) waiter.rej(new Error('Máy chủ SMTP Gmail đóng kết nối sớm.'));
    });
    sock.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      flushLines();
    });

    const sendCmd = async (cmd, expectedPrefixList) => {
      sock.write(cmd + '\r\n');
      const r = await nextResponse();
      const ok = expectedPrefixList.some((p) => String(r.code).startsWith(String(p)));
      if (!ok) {
        if (r.code === 534 || r.code === 535) {
          throw new Error(
            'Gmail từ chối đăng nhập (mã ' + r.code + '). Hãy bật Xác minh 2 bước trên Gmail nhà trường và nhập Mật khẩu ứng dụng 16 ký tự (Google App Password).'
          );
        }
        throw new Error(`SMTP lỗi (${r.code}): ${r.text.slice(0, 160)}`);
      }
      return r;
    };

    (async () => {
      const greet = await nextResponse();
      if (!String(greet.code).startsWith('2')) {
        throw new Error('Máy chủ SMTP không sẵn sàng: ' + greet.text.slice(0, 120));
      }
      await sendCmd('EHLO mathtutor.proctor', [250]);
      await sendCmd('AUTH LOGIN', [334]);
      await sendCmd(Buffer.from(cleanUser, 'utf8').toString('base64'), [334]);
      await sendCmd(Buffer.from(cleanPass, 'utf8').toString('base64'), [235]);
      await sendCmd(`MAIL FROM:<${cleanUser}>`, [250]);
      for (const rcpt of recipients) {
        await sendCmd(`RCPT TO:<${rcpt}>`, [250, 251]);
      }
      await sendCmd('DATA', [354]);
      const dotSafeBody = String(mimeMessage).replace(/\r?\n\./g, '\r\n..');
      await sendCmd(dotSafeBody + '\r\n.', [250]);
      try { sock.write('QUIT\r\n'); } catch (_) {}
      finish(null, { ok: true, recipients });
    })().catch((err) => finish(err));
  });
}

function emptyRegistry() {
  return {
    v: 1,
    schools: [],
    incidents: [],
  };
}

function localRegistryPath(rootDir) {
  return path.join(rootDir || process.cwd(), '.data', 'proctor-registry.json');
}

async function loadRegistry(env, rootDir) {
  if (env && env.MT_KV && typeof env.MT_KV.get === 'function') {
    try {
      const data = await env.MT_KV.get(KV_REGISTRY_KEY, 'json');
      if (data && typeof data === 'object' && Array.isArray(data.schools)) {
        return {
          v: 1,
          schools: data.schools,
          incidents: Array.isArray(data.incidents) ? data.incidents : [],
        };
      }
    } catch (_) {}
  }

  const fp = localRegistryPath(rootDir);
  if (existsSync(fp)) {
    try {
      const raw = JSON.parse(await fs.readFile(fp, 'utf8'));
      if (raw && typeof raw === 'object' && Array.isArray(raw.schools)) {
        memoryRegistry = {
          v: 1,
          schools: raw.schools,
          incidents: Array.isArray(raw.incidents) ? raw.incidents : [],
        };
        return memoryRegistry;
      }
    } catch (_) {}
  }

  if (!memoryRegistry) memoryRegistry = emptyRegistry();
  return memoryRegistry;
}

async function saveRegistry(reg, env, rootDir) {
  const clean = {
    v: 1,
    schools: Array.isArray(reg.schools) ? reg.schools : [],
    incidents: (Array.isArray(reg.incidents) ? reg.incidents : []).slice(0, MAX_INCIDENTS),
  };
  memoryRegistry = clean;

  if (env && env.MT_KV && typeof env.MT_KV.put === 'function') {
    try {
      await env.MT_KV.put(KV_REGISTRY_KEY, JSON.stringify(clean));
      return;
    } catch (_) {}
  }

  const fp = localRegistryPath(rootDir);
  try {
    await fs.mkdir(path.dirname(fp), { recursive: true });
    await fs.writeFile(fp, JSON.stringify(clean, null, 2), 'utf8');
  } catch (_) {
    // Read-only serverless disk fallback keeps memoryRegistry + client-passed encrypted smtpCipher working
  }
}

export function getAdminEmailSet(env = {}) {
  const extra = String(env.ADMIN_EMAILS || '')
    .split(',')
    .map(normalizeEmail)
    .filter(Boolean);
  return new Set([...DEFAULT_ADMIN_EMAILS.map(normalizeEmail), ...extra]);
}

async function resolveCallerIdentity(request, body, env, fetchImpl) {
  const idToken = String((body && body.idToken) || request.headers.get('x-firebase-token') || '').trim();
  const firebaseApiKey = String(env.FIREBASE_API_KEY || (body && body.firebaseApiKey) || '').trim();

  if (idToken && idToken.length >= 20 && firebaseApiKey && !/^YOUR_/i.test(firebaseApiKey)) {
    try {
      const r = await fetchImpl(
        'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(firebaseApiKey),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      const j = await r.json().catch(() => ({}));
      const u = r.ok && j && Array.isArray(j.users) && j.users[0];
      if (u && u.localId) {
        return {
          authenticated: true,
          uid: String(u.localId),
          email: normalizeEmail(u.email || ''),
          emailVerified: !!u.emailVerified,
          name: String(u.displayName || '').trim(),
          via: 'firebase',
        };
      }
    } catch (_) {}
  }

  // Local dev server / unit test support on localhost or when ADMIN_TOKEN header matches
  const url = new URL(request.url);
  const isLocalHost = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  const adminHeader = String(request.headers.get('x-admin-token') || '').trim();
  if (env.ADMIN_TOKEN && adminHeader && adminHeader === String(env.ADMIN_TOKEN).trim()) {
    return {
      authenticated: true,
      uid: 'sys_admin_token',
      email: DEFAULT_ADMIN_EMAILS[0],
      emailVerified: true,
      name: 'Quản trị hệ thống',
      via: 'admin_token',
    };
  }

  if (isLocalHost || env.ALLOW_DEV_HEADERS === '1') {
    const devEmail = normalizeEmail((body && body.devCallerEmail) || request.headers.get('x-mt-dev-email') || '');
    if (devEmail && isValidEmail(devEmail)) {
      return {
        authenticated: true,
        uid: 'dev_' + devEmail.replace(/[^a-z0-9]/g, '_'),
        email: devEmail,
        emailVerified: true,
        name: String((body && body.devCallerName) || devEmail.split('@')[0]),
        via: 'local_dev',
      };
    }
  }

  return { authenticated: false, uid: '', email: '', emailVerified: false, name: '', via: 'none' };
}

export function computeUserOrgContext(caller, registry, env = {}) {
  const email = normalizeEmail(caller && caller.email);
  const admins = getAdminEmailSet(env);
  const isSystemAdmin = !!(
    caller &&
    caller.authenticated &&
    email &&
    admins.has(email) &&
    (caller.emailVerified || caller.via === 'local_dev' || caller.via === 'admin_token')
  );

  const schools = Array.isArray(registry && registry.schools) ? registry.schools : [];
  const managedSchools = [];
  const teachingSchools = [];

  for (const s of schools) {
    const accEmail = normalizeEmail(s.schoolAccountEmail || s.schoolGmail);
    const gmail = normalizeEmail(s.schoolGmail);
    if (isSystemAdmin || (email && (email === accEmail || email === gmail))) {
      managedSchools.push(s);
    }
    const teachers = Array.isArray(s.teachers) ? s.teachers : [];
    if (email && teachers.some((t) => normalizeEmail(t.email) === email)) {
      teachingSchools.push(s);
    }
  }

  let orgRole = 'student';
  if (isSystemAdmin) orgRole = 'admin';
  else if (managedSchools.length > 0) orgRole = 'school';
  else if (teachingSchools.length > 0) orgRole = 'teacher';

  return {
    orgRole,
    isSystemAdmin,
    managedSchools,
    teachingSchools,
  };
}

function sanitizeSchoolForClient(school, canManageThisSchool) {
  const teachers = Array.isArray(school.teachers) ? school.teachers : [];
  const base = {
    id: school.id,
    name: school.name,
    code: school.code || '',
    schoolAccountEmail: school.schoolAccountEmail || school.schoolGmail || '',
    schoolGmail: canManageThisSchool ? school.schoolGmail : maskEmail(school.schoolGmail),
    schoolGmailMasked: maskEmail(school.schoolGmail),
    hasGmailPass: !!school.smtpCipher,
    smtpCipher: school.smtpCipher || '',
    teacherCount: teachers.length,
    createdAt: school.createdAt,
    updatedAt: school.updatedAt,
  };
  if (canManageThisSchool) {
    base.teachers = teachers.map((t) => ({
      id: t.id,
      name: t.name,
      email: t.email,
      subjectClass: t.subjectClass || '',
      addedAt: t.addedAt,
      addedBy: t.addedBy || '',
    }));
  }
  return base;
}

function buildViolationEmailBodies(incident, school, hasEmbeddedPhoto) {
  const isPhone = /điện thoại|phone/i.test(incident.violationLabel || '') || (incident.reasons || []).some((r) => /điện thoại|phone/i.test(r));
  const badgeBg = isPhone ? '#B42318' : '#B54708';
  const timeStr = new Date(incident.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

  const textBody = [
    `[CẢNH BÁO GIÁM SÁT THI CỬ - ${school.name}]`,
    `Mức độ: ${isPhone ? 'NGHIÊM TRỌNG — PHÁT HIỆN ĐIỆN THOẠI' : 'CẢNH BÁO HÀNH VI NGHI VẤN'}`,
    `Thời điểm: ${timeStr}`,
    `Học sinh: ${incident.studentName} (${incident.studentEmail || 'chưa rõ email'}${incident.studentClass ? ' · Lớp ' + incident.studentClass : ''})`,
    `Phòng học / Bài thi: ${incident.roomTitle || incident.examTitle || 'Phiên kiểm tra trực tuyến'}`,
    `Giáo viên coi thi: ${incident.teacherName || 'Hệ thống AI tự động'} (${incident.teacherEmail || '—'})`,
    `Hành vi phát hiện: ${incident.violationLabel}`,
    incident.note ? `Ghi chú: ${incident.note}` : '',
    incident.imageUrl ? `Ảnh lưu trữ đám mây: ${incident.imageUrl}` : '',
    hasEmbeddedPhoto ? 'Ảnh bằng chứng chụp trực tiếp từ khung hình đã được đính kèm trong email này.' : '',
  ].filter(Boolean).join('\n');

  const htmlBody = `<!doctype html>
<html lang="vi">
<body style="margin:0;padding:18px;background:#F3F5F8;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827">
  <div style="max-width:620px;margin:0 auto;background:#FFFFFF;border:1px solid #D5DCE6;border-radius:14px;overflow:hidden">
    <div style="background:${badgeBg};color:#FFFFFF;padding:16px 20px">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;opacity:0.92">${escapeHtml(school.name)} · HỆ THỐNG GIÁM SÁT MATHTUTOR</div>
      <h2 style="margin:6px 0 0;font-size:19px;line-height:1.3">${escapeHtml(isPhone ? 'BÁO CÁO KHẨN: PHÁT HIỆN SỬ DỤNG ĐIỆN THOẠI' : 'BÁO CÁO DẤU HIỆU GIAN LẬN PHÒNG HỌC / THI CỬ')}</h2>
    </div>
    <div style="padding:18px 20px">
      <table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.55">
        <tr><td style="padding:6px 0;color:#4B5565;width:155px"><b>Học sinh</b></td><td style="padding:6px 0"><b>${escapeHtml(incident.studentName)}</b> ${incident.studentClass ? `(Lớp ${escapeHtml(incident.studentClass)})` : ''} ${incident.studentEmail ? `<br><span style="color:#6B7280;font-size:13px">${escapeHtml(incident.studentEmail)}</span>` : ''}</td></tr>
        <tr><td style="padding:6px 0;color:#4B5565;border-top:1px solid #EEF1F5"><b>Phòng học / Đề thi</b></td><td style="padding:6px 0;border-top:1px solid #EEF1F5">${escapeHtml(incident.roomTitle || incident.examTitle || 'Phiên giám sát trực tuyến')}</td></tr>
        <tr><td style="padding:6px 0;color:#4B5565;border-top:1px solid #EEF1F5"><b>Hành vi phát hiện</b></td><td style="padding:6px 0;border-top:1px solid #EEF1F5;color:${badgeBg};font-weight:700">${escapeHtml(incident.violationLabel)}</td></tr>
        <tr><td style="padding:6px 0;color:#4B5565;border-top:1px solid #EEF1F5"><b>Thời điểm ghi nhận</b></td><td style="padding:6px 0;border-top:1px solid #EEF1F5">${escapeHtml(timeStr)}${incident.timecode ? ` (mốc phiên ${escapeHtml(incident.timecode)})` : ''}</td></tr>
        <tr><td style="padding:6px 0;color:#4B5565;border-top:1px solid #EEF1F5"><b>Giáo viên phụ trách</b></td><td style="padding:6px 0;border-top:1px solid #EEF1F5">${escapeHtml(incident.teacherName || 'Giám sát AI tự động')}${incident.teacherEmail ? ` (${escapeHtml(incident.teacherEmail)})` : ''}</td></tr>
        ${incident.note ? `<tr><td style="padding:6px 0;color:#4B5565;border-top:1px solid #EEF1F5"><b>Ghi chú bổ sung</b></td><td style="padding:6px 0;border-top:1px solid #EEF1F5">${escapeHtml(incident.note)}</td></tr>` : ''}
      </table>
      ${hasEmbeddedPhoto ? `
      <div style="margin-top:16px;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px">
        <div style="font-size:13px;font-weight:700;color:#1E293B;margin-bottom:8px">Ảnh bằng chứng tại thời điểm phát hiện (đồng thời đính kèm tệp gốc):</div>
        <img src="cid:evidence_photo" alt="Ảnh bằng chứng" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #CBD5E1;display:block">
      </div>` : (incident.imageUrl ? `
      <div style="margin-top:16px;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px">
        <div style="font-size:13px;font-weight:700;color:#1E293B;margin-bottom:8px">Ảnh bằng chứng lưu trữ:</div>
        <a href="${escapeHtml(incident.imageUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(incident.imageUrl)}</a>
      </div>` : '')}
      <p style="margin:16px 0 0;font-size:12px;color:#64748B">Biên bản này được tạo tự động bởi hệ thống Phát hiện Gian lận AI của MathTutor để Nhà trường và Giáo viên kiểm tra, đối chiếu theo quy chế.</p>
    </div>
  </div>
</body>
</html>`;

  return { textBody, htmlBody, isPhone };
}

export async function handleProctorAlertRequest(request, env = {}, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const smtpSendImpl = opts.smtpSendImpl || sendGmailSmtp;
  const rootDir = opts.rootDir || process.cwd();

  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const cors = {};
  if (origin) {
    cors['access-control-allow-origin'] = origin;
    cors['vary'] = 'Origin';
    cors['access-control-allow-headers'] = 'content-type, x-firebase-token, x-admin-token, x-mt-dev-email';
    cors['access-control-allow-methods'] = 'GET, POST, OPTIONS';
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  let body = {};
  if (request.method === 'POST') {
    try {
      const txt = await request.text();
      body = txt ? JSON.parse(txt) : {};
    } catch (_) {
      return jsonResponse(400, { ok: false, error: 'Dữ liệu JSON không hợp lệ.', code: 'BAD_JSON' }, cors);
    }
  }

  const action = String(body.action || url.searchParams.get('action') || 'me').trim();
  const registry = await loadRegistry(env, rootDir);
  const caller = await resolveCallerIdentity(request, body, env, fetchImpl);
  const ctx = computeUserOrgContext(caller, registry, env);

  // 1) Lấy hồ sơ phân quyền & danh sách trường / giáo viên / biên bản theo đúng quyền hạn
  if (action === 'me' || request.method === 'GET') {
    const visibleSchools = registry.schools.map((s) => {
      const canSeeStaff =
        ctx.isSystemAdmin ||
        ctx.managedSchools.some((ms) => ms.id === s.id) ||
        ctx.teachingSchools.some((ts) => ts.id === s.id);
      return sanitizeSchoolForClient(s, canSeeStaff);
    });

    let visibleIncidents = [];
    if (ctx.isSystemAdmin) {
      visibleIncidents = registry.incidents.slice(0, 80);
    } else if (ctx.orgRole === 'school') {
      const ids = new Set(ctx.managedSchools.map((s) => s.id));
      visibleIncidents = registry.incidents.filter((inc) => ids.has(inc.schoolId)).slice(0, 80);
    } else if (ctx.orgRole === 'teacher') {
      const ids = new Set(ctx.teachingSchools.map((s) => s.id));
      const myEmail = normalizeEmail(caller.email);
      visibleIncidents = registry.incidents
        .filter((inc) => ids.has(inc.schoolId) || normalizeEmail(inc.teacherEmail) === myEmail)
        .slice(0, 80);
    }

    const activeSchool = ctx.managedSchools[0] || ctx.teachingSchools[0] || null;
    return jsonResponse(200, {
      ok: true,
      caller: {
        authenticated: caller.authenticated,
        email: caller.email,
        name: caller.name,
        orgRole: ctx.orgRole,
        isSystemAdmin: ctx.isSystemAdmin,
        canInspectClassroom: ctx.orgRole === 'admin' || ctx.orgRole === 'school' || ctx.orgRole === 'teacher',
      },
      activeSchoolId: activeSchool ? activeSchool.id : '',
      schools: visibleSchools,
      incidents: visibleIncidents,
    }, cors);
  }

  // 2) Admin thêm hoặc cập nhật Nhà trường (+ Gmail Nhà trường kèm mật khẩu ứng dụng)
  if (action === 'upsert-school') {
    const editId = String(body.id || '').trim();
    const existing = editId ? registry.schools.find((s) => s.id === editId) : null;
    const isThisSchoolOwner = existing && ctx.managedSchools.some((s) => s.id === existing.id);

    if (!ctx.isSystemAdmin && !isThisSchoolOwner) {
      return jsonResponse(403, {
        ok: false,
        error: 'Chỉ Quản trị viên hệ thống (Admin) mới có quyền thêm nhà trường mới.',
        code: 'FORBIDDEN_ADMIN_ONLY',
      }, cors);
    }

    const name = String(body.name || (existing && existing.name) || '').trim().slice(0, 140);
    const code = String(body.code !== undefined ? body.code : ((existing && existing.code) || '')).trim().slice(0, 32);
    const schoolGmail = normalizeEmail(body.schoolGmail || (existing && existing.schoolGmail) || '');
    const schoolAccountEmail = normalizeEmail(body.schoolAccountEmail || (existing && existing.schoolAccountEmail) || schoolGmail);
    const rawPass = String(body.schoolGmailPass || '').trim();

    if (name.length < 3) {
      return jsonResponse(400, { ok: false, error: 'Tên nhà trường cần ít nhất 3 ký tự.' }, cors);
    }
    if (!isValidEmail(schoolGmail)) {
      return jsonResponse(400, { ok: false, error: 'Địa chỉ Gmail nhà trường không hợp lệ.' }, cors);
    }
    if (!isValidEmail(schoolAccountEmail)) {
      return jsonResponse(400, { ok: false, error: 'Email tài khoản quản lý của nhà trường không hợp lệ.' }, cors);
    }
    if (!existing && !rawPass) {
      return jsonResponse(400, { ok: false, error: 'Vui lòng nhập mật khẩu Gmail / Mật khẩu ứng dụng của nhà trường để gửi báo cáo.' }, cors);
    }

    let smtpCipher = existing ? existing.smtpCipher : '';
    if (rawPass) {
      smtpCipher = encryptSmtpCredentials({ gmail: schoolGmail, pass: rawPass, schoolName: name }, env);
    } else if (existing && existing.smtpCipher && schoolGmail !== existing.schoolGmail) {
      const oldDec = decryptSmtpCredentials(existing.smtpCipher, env);
      if (oldDec) {
        smtpCipher = encryptSmtpCredentials({ gmail: schoolGmail, pass: oldDec.pass, schoolName: name }, env);
      }
    }

    const now = Date.now();
    let saved;
    if (existing) {
      existing.name = name;
      existing.code = code;
      if (ctx.isSystemAdmin) existing.schoolAccountEmail = schoolAccountEmail;
      existing.schoolGmail = schoolGmail;
      existing.smtpCipher = smtpCipher;
      existing.updatedAt = now;
      saved = existing;
    } else {
      saved = {
        id: 'sch_' + now.toString(36) + '_' + crypto.randomBytes(3).toString('hex'),
        name,
        code,
        schoolAccountEmail,
        schoolGmail,
        smtpCipher,
        teachers: [],
        createdAt: now,
        updatedAt: now,
        createdBy: caller.email || 'admin',
      };
      registry.schools.unshift(saved);
    }

    await saveRegistry(registry, env, rootDir);
    return jsonResponse(200, {
      ok: true,
      school: sanitizeSchoolForClient(saved, true),
    }, cors);
  }

  // 3) Admin xóa trường
  if (action === 'delete-school') {
    if (!ctx.isSystemAdmin) {
      return jsonResponse(403, { ok: false, error: 'Chỉ Admin mới có quyền xóa trường.' }, cors);
    }
    const schoolId = String(body.schoolId || '').trim();
    const before = registry.schools.length;
    registry.schools = registry.schools.filter((s) => s.id !== schoolId);
    if (registry.schools.length === before) {
      return jsonResponse(404, { ok: false, error: 'Không tìm thấy nhà trường này.' }, cors);
    }
    await saveRegistry(registry, env, rootDir);
    return jsonResponse(200, { ok: true, deletedId: schoolId }, cors);
  }

  // 4) Tài khoản Nhà trường (hoặc Admin) thêm Giáo viên vào trường
  if (action === 'add-teacher') {
    const schoolId = String(body.schoolId || '').trim();
    const school = registry.schools.find((s) => s.id === schoolId) || ctx.managedSchools[0];
    if (!school) {
      return jsonResponse(404, { ok: false, error: 'Không tìm thấy nhà trường để thêm giáo viên.' }, cors);
    }
    const canManage = ctx.isSystemAdmin || ctx.managedSchools.some((s) => s.id === school.id);
    if (!canManage) {
      return jsonResponse(403, {
        ok: false,
        error: 'Chỉ Tài khoản Nhà trường hoặc Admin mới có quyền thêm giáo viên vào trường.',
        code: 'FORBIDDEN_SCHOOL_ONLY',
      }, cors);
    }

    const teacherName = String(body.name || '').trim().slice(0, 80);
    const teacherEmail = normalizeEmail(body.email);
    const subjectClass = String(body.subjectClass || '').trim().slice(0, 80);

    if (teacherName.length < 2) {
      return jsonResponse(400, { ok: false, error: 'Vui lòng nhập họ tên giáo viên (ít nhất 2 ký tự).' }, cors);
    }
    if (!isValidEmail(teacherEmail)) {
      return jsonResponse(400, { ok: false, error: 'Email tài khoản giáo viên không hợp lệ.' }, cors);
    }

    if (!Array.isArray(school.teachers)) school.teachers = [];
    const existingTeacher = school.teachers.find((t) => normalizeEmail(t.email) === teacherEmail);
    if (existingTeacher) {
      existingTeacher.name = teacherName;
      existingTeacher.subjectClass = subjectClass;
      existingTeacher.updatedAt = Date.now();
    } else {
      school.teachers.push({
        id: 'tch_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
        name: teacherName,
        email: teacherEmail,
        subjectClass,
        addedAt: Date.now(),
        addedBy: caller.email || 'school',
      });
    }
    school.updatedAt = Date.now();
    await saveRegistry(registry, env, rootDir);

    return jsonResponse(200, {
      ok: true,
      school: sanitizeSchoolForClient(school, true),
    }, cors);
  }

  // 5) Tài khoản Nhà trường (hoặc Admin) gỡ Giáo viên
  if (action === 'remove-teacher') {
    const schoolId = String(body.schoolId || '').trim();
    const teacherEmail = normalizeEmail(body.email);
    const school = registry.schools.find((s) => s.id === schoolId) || ctx.managedSchools[0];
    if (!school) return jsonResponse(404, { ok: false, error: 'Không tìm thấy nhà trường.' }, cors);
    const canManage = ctx.isSystemAdmin || ctx.managedSchools.some((s) => s.id === school.id);
    if (!canManage) {
      return jsonResponse(403, { ok: false, error: 'Chỉ Tài khoản Nhà trường hoặc Admin mới có quyền xóa giáo viên.' }, cors);
    }
    school.teachers = (school.teachers || []).filter((t) => normalizeEmail(t.email) !== teacherEmail);
    school.updatedAt = Date.now();
    await saveRegistry(registry, env, rootDir);
    return jsonResponse(200, { ok: true, school: sanitizeSchoolForClient(school, true) }, cors);
  }

  // 6) Gửi email kiểm tra kết nối SMTP Gmail của nhà trường
  if (action === 'test-email') {
    const schoolId = String(body.schoolId || '').trim();
    const school = registry.schools.find((s) => s.id === schoolId) || ctx.managedSchools[0];
    const cipher = (school && school.smtpCipher) || String(body.smtpCipher || '');
    if (!school && !cipher) {
      return jsonResponse(404, { ok: false, error: 'Không tìm thấy cấu hình Gmail của nhà trường.' }, cors);
    }
    if (school && !ctx.isSystemAdmin && !ctx.managedSchools.some((s) => s.id === school.id)) {
      return jsonResponse(403, { ok: false, error: 'Chỉ Admin hoặc Tài khoản Nhà trường mới được kiểm tra kết nối Gmail.' }, cors);
    }
    const creds = decryptSmtpCredentials(cipher, env);
    if (!creds) {
      return jsonResponse(400, { ok: false, error: 'Chưa lưu mật khẩu Gmail hợp lệ cho trường này.' }, cors);
    }
    const schoolTitle = (school && school.name) || creds.schoolName || 'Nhà trường';
    const rcpts = Array.from(new Set([creds.gmail, normalizeEmail(caller.email)].filter(isValidEmail)));
    const mime = buildMimeViolationEmail({
      fromEmail: creds.gmail,
      fromName: `${schoolTitle} · Giám sát MathTutor`,
      toEmails: rcpts,
      subject: `[Kiểm tra kết nối] Hệ thống báo cáo gian lận AI — ${schoolTitle}`,
      textBody: `Kết nối Gmail cảnh báo gian lận của ${schoolTitle} trên MathTutor đã hoạt động thành công. Khi phát hiện điện thoại hoặc hành vi gian lận, biên bản kèm ảnh bằng chứng sẽ được gửi tự động về hộp thư này và giáo viên phụ trách.`,
      htmlBody: `<div style="font-family:sans-serif;padding:16px;border:1px solid #d0d7de;border-radius:10px"><h3>Kết nối Gmail Giám sát Thành công</h3><p>Hệ thống Phát hiện Gian lận AI của <b>${escapeHtml(schoolTitle)}</b> trên MathTutor đã sẵn sàng gửi biên bản kèm ảnh bằng chứng về Nhà trường và Giáo viên coi thi.</p></div>`,
      imageAttachment: null,
    });
    try {
      const sent = await smtpSendImpl({ gmail: creds.gmail, pass: creds.pass, toEmails: rcpts, mimeMessage: mime });
      return jsonResponse(200, { ok: true, emailSent: true, recipients: sent.recipients }, cors);
    } catch (e) {
      return jsonResponse(502, { ok: false, emailSent: false, error: e.message }, cors);
    }
  }

  // 7) Lập biên bản vi phạm (thấy điện thoại / gian lận phòng học) -> Lưu bằng chứng + Gửi thẳng về Gmail Nhà trường & Giáo viên
  if (action === 'report-violation') {
    const schoolId = String(body.schoolId || '').trim();
    let school =
      registry.schools.find((s) => s.id === schoolId) ||
      ctx.teachingSchools[0] ||
      ctx.managedSchools[0] ||
      registry.schools[0] ||
      null;

    const fallbackCipher = String(body.smtpCipher || '').trim();
    const creds = decryptSmtpCredentials((school && school.smtpCipher) || fallbackCipher, env);

    if (!school && creds) {
      school = {
        id: schoolId || 'sch_cipher',
        name: creds.schoolName || String(body.schoolName || 'Nhà trường'),
        schoolGmail: creds.gmail,
        schoolAccountEmail: creds.gmail,
        smtpCipher: fallbackCipher,
        teachers: [],
      };
    }

    const reasons = Array.isArray(body.reasons)
      ? body.reasons.map((r) => String(r || '').trim().slice(0, 80)).filter(Boolean)
      : [];
    const violationLabel = String(
      body.violationLabel ||
      (reasons.some((r) => /điện thoại|phone/i.test(r))
        ? 'Phát hiện sử dụng điện thoại trong giờ kiểm tra'
        : (reasons.join(', ') || 'Dấu hiệu nghi vấn gian lận'))
    ).slice(0, 160);

    const parsedImg = parseDataUrlImage(body.imageDataUrl);
    const cloudImgUrl = /^https:\/\/res\.cloudinary\.com\//i.test(String(body.imageUrl || ''))
      ? String(body.imageUrl).trim().slice(0, 600)
      : '';

    // Determine teacher email: explicit body.teacherEmail, or if caller is a teacher, caller.email, or school's teachers
    let teacherEmail = normalizeEmail(body.teacherEmail);
    let teacherName = String(body.teacherName || '').trim().slice(0, 80);
    if (!teacherEmail && (ctx.orgRole === 'teacher' || ctx.orgRole === 'school' || ctx.orgRole === 'admin')) {
      teacherEmail = normalizeEmail(caller.email);
      if (!teacherName) teacherName = caller.name || teacherEmail.split('@')[0];
    }
    if (school && Array.isArray(school.teachers) && teacherEmail) {
      const matchedT = school.teachers.find((t) => normalizeEmail(t.email) === teacherEmail);
      if (matchedT && !teacherName) teacherName = matchedT.name;
    }

    const incident = {
      id: 'inc_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex'),
      schoolId: school ? school.id : '',
      schoolName: school ? school.name : String(body.schoolName || 'Chưa gắn trường').slice(0, 120),
      roomId: String(body.roomId || '').trim().slice(0, 80),
      roomTitle: String(body.roomTitle || '').trim().slice(0, 140),
      examTitle: String(body.examTitle || '').trim().slice(0, 140),
      studentUid: String(body.studentUid || caller.uid || '').trim().slice(0, 120),
      studentName: String(body.studentName || caller.name || 'Học sinh').trim().slice(0, 80),
      studentEmail: normalizeEmail(body.studentEmail || (ctx.orgRole === 'student' ? caller.email : '')),
      studentClass: String(body.studentClass || '').trim().slice(0, 40),
      teacherEmail: isValidEmail(teacherEmail) ? teacherEmail : '',
      teacherName: teacherName || 'Hệ thống Giám sát AI',
      reasons,
      violationLabel,
      isPhone: /điện thoại|phone/i.test(violationLabel) || reasons.some((r) => /điện thoại|phone/i.test(r)),
      timecode: String(body.timecode || '').trim().slice(0, 20),
      note: String(body.note || '').trim().slice(0, 360),
      imageUrl: cloudImgUrl,
      // Keep compact evidence preview in incident inbox (cap at ~260KB so registry stays fast)
      imagePreview: parsedImg && String(body.imageDataUrl).length <= 280_000 ? String(body.imageDataUrl) : '',
      hasEvidencePhoto: !!(parsedImg || cloudImgUrl),
      createdAt: Date.now(),
      emailSent: false,
      recipients: [],
      emailError: '',
    };

    const recipientSet = new Set();
    if (school && isValidEmail(school.schoolGmail)) recipientSet.add(normalizeEmail(school.schoolGmail));
    if (school && isValidEmail(school.schoolAccountEmail)) recipientSet.add(normalizeEmail(school.schoolAccountEmail));
    if (creds && isValidEmail(creds.gmail)) recipientSet.add(normalizeEmail(creds.gmail));
    if (isValidEmail(incident.teacherEmail)) recipientSet.add(incident.teacherEmail);
    // If no specific teacher was specified on a student self-exam, also notify all teachers registered under that school (up to 8)
    if (!incident.teacherEmail && school && Array.isArray(school.teachers)) {
      for (const t of school.teachers.slice(0, 8)) {
        if (isValidEmail(t.email)) recipientSet.add(normalizeEmail(t.email));
      }
    }

    const recipients = Array.from(recipientSet);
    incident.recipients = recipients;

    if (creds && recipients.length > 0) {
      const { textBody, htmlBody, isPhone } = buildViolationEmailBodies(incident, school || { name: incident.schoolName }, !!parsedImg);
      const subject = isPhone
        ? `[KHẨN - PHÁT HIỆN ĐIỆN THOẠI] ${incident.studentName}${incident.roomTitle ? ' · ' + incident.roomTitle : ''} — ${incident.schoolName}`
        : `[Cảnh báo Giám sát] ${incident.studentName} (${incident.violationLabel}) — ${incident.schoolName}`;
      const mime = buildMimeViolationEmail({
        fromEmail: creds.gmail,
        fromName: `${incident.schoolName} · Giám sát AI MathTutor`,
        toEmails: recipients,
        subject,
        textBody,
        htmlBody,
        imageAttachment: parsedImg,
      });
      try {
        await smtpSendImpl({
          gmail: creds.gmail,
          pass: creds.pass,
          toEmails: recipients,
          mimeMessage: mime,
        });
        incident.emailSent = true;
      } catch (e) {
        incident.emailSent = false;
        incident.emailError = String((e && e.message) || e).slice(0, 220);
      }
    } else if (!creds) {
      incident.emailError = school
        ? 'Trường chưa cấu hình mật khẩu ứng dụng Gmail; biên bản đã lưu vào hộp thư trực tuyến của Nhà trường & Giáo viên.'
        : 'Chưa có trường nào được cấu hình Gmail; Admin có thể thêm Gmail nhà trường trong mục Nhà trường & Giáo viên.';
    }

    registry.incidents.unshift(incident);
    if (registry.incidents.length > MAX_INCIDENTS) registry.incidents.length = MAX_INCIDENTS;
    await saveRegistry(registry, env, rootDir);

    return jsonResponse(200, {
      ok: true,
      incident,
      emailSent: incident.emailSent,
      recipients: incident.recipients,
      emailNote: incident.emailSent
        ? `Đã gửi biên bản kèm ảnh bằng chứng tới: ${incident.recipients.join(', ')}`
        : incident.emailError,
    }, cors);
  }

  return jsonResponse(400, { ok: false, error: 'Hành động không được hỗ trợ: ' + action, code: 'UNKNOWN_ACTION' }, cors);
}
