import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  encryptSmtpCredentials,
  decryptSmtpCredentials,
  normalizeGmailAppPassword,
  handleProctorAlertRequest,
} from '../lib/proctor-alert-core.mjs';

const require = createRequire(import.meta.url);
const MTPose = require('../js/pose-proctor.js');

const TINY_JPEG_DATA_URL =
  'data:image/jpeg;base64,' + Buffer.from('FFD8FFE000104A46494600010101006000600000FFD9', 'hex').toString('base64');

test('MTPose phone detection: extractPhoneDetections & immediate 0ms tracker alert on phone while keeping 1.5s pose sustain', () => {
  const dets = MTPose.extractPhoneDetections(
    {
      detections: [
        {
          categories: [{ categoryName: 'cell phone', score: 0.87 }],
          boundingBox: { originX: 120, originY: 210, width: 85, height: 140 },
        },
        {
          categories: [{ categoryName: 'book', score: 0.91 }],
          boundingBox: { originX: 10, originY: 10, width: 100, height: 100 },
        },
        {
          categories: [{ categoryName: 'cell phone', score: 0.18 }],
          boundingBox: { originX: 20, originY: 20, width: 50, height: 50 },
        },
      ],
    },
    640,
    480
  );
  assert.equal(dets.length, 1);
  assert.equal(dets[0].category, 'cell phone');
  assert.equal(dets[0].score, 0.87);
  assert.deepEqual(dets[0].box, { x: 120, y: 210, width: 85, height: 140 });

  const tracker = MTPose.createTracker();
  const t0 = 1_000_000;
  // Seeing a phone triggers IMMEDIATELY on frame 1 (thấy điện thoại = báo cáo ngay)
  const evPhone = tracker.push(['sử dụng điện thoại'], t0);
  assert.equal(evPhone.length, 1);
  assert.equal(evPhone[0].type, 'pose_phone');
  assert.equal(evPhone[0].reason, 'sử dụng điện thoại');

  // Within phone cooldown (12s), does not spam duplicate email
  assert.equal(tracker.push(['sử dụng điện thoại'], t0 + 3000).length, 0);
  assert.equal(tracker.push(['sử dụng điện thoại'], t0 + 12500).length, 1);

  // Regular posture still requires 1.5s sustain
  assert.equal(tracker.push(['cúi xuống'], t0 + 20000).length, 0);
  assert.equal(tracker.push(['cúi xuống'], t0 + 21600).length, 1);
});

test('Proctor SMTP vault encrypts/decrypts AES-256-GCM, rejects tampering, and normalizes 16-char Google App Passwords', () => {
  const env = { PROCTOR_SECRET: 'unit-test-vault-secret-2026' };
  const token = encryptSmtpCredentials(
    { gmail: 'THPT.NguyenDu@gmail.com', pass: 'abcd efgh ijkl mnop', schoolName: 'THPT Nguyễn Du' },
    env
  );
  assert.ok(token.startsWith('v1.'));
  assert.ok(!token.includes('abcd'));

  const dec = decryptSmtpCredentials(token, env);
  assert.equal(dec.gmail, 'thpt.nguyendu@gmail.com');
  assert.equal(dec.pass, 'abcd efgh ijkl mnop');
  assert.equal(normalizeGmailAppPassword(dec.pass, dec.gmail), 'abcdefghijklmnop');

  // Wrong secret or tampered ciphertext must return null
  assert.equal(decryptSmtpCredentials(token, { PROCTOR_SECRET: 'wrong-key' }), null);
  assert.equal(decryptSmtpCredentials(token.slice(0, -4) + 'AAAA', env), null);
});

test('3-tier hierarchy (Admin -> School -> Teacher) & Gmail photo-evidence reporting to both Teacher and School', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-proctor-test-'));
  const sentEmails = [];
  const env = {
    PROCTOR_SECRET: 'test-secret-xyz',
    ADMIN_EMAILS: 'admin@mathtutor.vn',
    ALLOW_DEV_HEADERS: '1',
  };

  async function callApi(callerEmail, callerName, payload) {
    const req = new Request('http://127.0.0.1:4399/proctor-alert', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(callerEmail ? { 'x-mt-dev-email': callerEmail } : {}),
      },
      body: JSON.stringify({
        ...payload,
        devCallerEmail: callerEmail,
        devCallerName: callerName,
      }),
    });
    const res = await handleProctorAlertRequest(req, env, {
      rootDir: tmpDir,
      smtpSendImpl: async (mailArgs) => {
        sentEmails.push(mailArgs);
        return { ok: true, recipients: mailArgs.toEmails };
      },
    });
    return { status: res.status, json: await res.json() };
  }

  try {
    // 1. Non-admin CANNOT add a school
    const badCreate = await callApi('hocsinh@gmail.com', 'Học sinh A', {
      action: 'upsert-school',
      name: 'Trường THPT Giả Mạo',
      schoolGmail: 'fake@gmail.com',
      schoolGmailPass: 'aaaa bbbb cccc dddd',
    });
    assert.equal(badCreate.status, 403);

    // 2. System Admin adds a School with School Gmail + App Password + School Account Email
    const okSchool = await callApi('admin@mathtutor.vn', 'Admin Hệ thống', {
      action: 'upsert-school',
      name: 'Trường THPT Nguyễn Du',
      code: 'THPT-ND',
      schoolGmail: 'vanphong.nguyendu@gmail.com',
      schoolGmailPass: 'qwer tyui opas dfgh',
      schoolAccountEmail: 'ban.giam.hieu@nguyendu.edu.vn',
    });
    assert.equal(okSchool.status, 200);
    assert.equal(okSchool.json.ok, true);
    const schoolId = okSchool.json.school.id;
    assert.equal(okSchool.json.school.hasGmailPass, true);
    assert.equal(JSON.stringify(okSchool.json).includes('qwer'), false, 'Password must never leak in API response');

    // 3. Random user / Teacher CANNOT add teachers to the school
    const badAddTeacher = await callApi('nguoila@gmail.com', 'Người lạ', {
      action: 'add-teacher',
      schoolId,
      name: 'Thầy Lạ',
      email: 'thayla@gmail.com',
    });
    assert.equal(badAddTeacher.status, 403);

    // 4. School Account logs in -> gets orgRole='school' -> adds a Teacher
    const schoolMe = await callApi('ban.giam.hieu@nguyendu.edu.vn', 'BGH Nguyễn Du', { action: 'me' });
    assert.equal(schoolMe.json.caller.orgRole, 'school');
    assert.equal(schoolMe.json.caller.canInspectClassroom, true);

    const addTeacher = await callApi('ban.giam.hieu@nguyendu.edu.vn', 'BGH Nguyễn Du', {
      action: 'add-teacher',
      schoolId,
      name: 'Cô Trần Thu Hà',
      email: 'thuha.toan12@gmail.com',
      subjectClass: 'Toán 12A1',
    });
    assert.equal(addTeacher.status, 200);
    assert.equal(addTeacher.json.school.teachers.length, 1);

    // 5. Teacher logs in -> gets orgRole='teacher' and canInspectClassroom=true!
    const teacherMe = await callApi('thuha.toan12@gmail.com', 'Cô Trần Thu Hà', { action: 'me' });
    assert.equal(teacherMe.json.caller.orgRole, 'teacher');
    assert.equal(teacherMe.json.caller.canInspectClassroom, true);

    // 6. Teacher's Classroom Proctor detects a student's CELL PHONE -> reports with JPEG evidence photo
    const rep = await callApi('thuha.toan12@gmail.com', 'Cô Trần Thu Hà', {
      action: 'report-violation',
      schoolId,
      roomId: 'room_12a1',
      roomTitle: 'Phòng kiểm tra Giải tích 12A1',
      studentUid: 'stu_99',
      studentName: 'Lê Hoàng Nam',
      studentEmail: 'nam.12a1@gmail.com',
      studentClass: '12A1',
      reasons: ['sử dụng điện thoại'],
      violationLabel: 'Phát hiện sử dụng điện thoại trong giờ kiểm tra',
      timecode: '04:18',
      imageDataUrl: TINY_JPEG_DATA_URL,
    });
    assert.equal(rep.status, 200);
    assert.equal(rep.json.emailSent, true);
    // Email MUST be sent to BOTH the School Gmail AND the Teacher's email!
    assert.ok(rep.json.recipients.includes('vanphong.nguyendu@gmail.com'));
    assert.ok(rep.json.recipients.includes('thuha.toan12@gmail.com'));

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].gmail, 'vanphong.nguyendu@gmail.com');
    assert.ok(sentEmails[0].mimeMessage.includes('Content-ID: <evidence_photo>'));
    assert.ok(sentEmails[0].mimeMessage.includes('filename="bang-chung-gian-lan.jpg"'));

    // 7. Both School Account and Teacher see the recorded incident + evidence photo, while Student sees 0 incidents
    const schoolCheck = await callApi('ban.giam.hieu@nguyendu.edu.vn', 'BGH Nguyễn Du', { action: 'me' });
    assert.equal(schoolCheck.json.incidents.length, 1);
    assert.equal(schoolCheck.json.incidents[0].isPhone, true);
    assert.equal(schoolCheck.json.incidents[0].hasEvidencePhoto, true);

    const studentCheck = await callApi('nam.12a1@gmail.com', 'Lê Hoàng Nam', { action: 'me' });
    assert.equal(studentCheck.json.caller.orgRole, 'student');
    assert.equal(studentCheck.json.caller.canInspectClassroom, false);
    assert.equal(studentCheck.json.incidents.length, 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
