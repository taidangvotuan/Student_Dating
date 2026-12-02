import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDemoRelations } from '../prisma/seeding/demo-relations.js';
import { formatNotificationText } from '../src/modules/notification/notification.types.js';
import { AppError } from '../src/shared/errors/AppError.js';

const anchors = [new Date('2026-03-01T00:00:00Z'), new Date('2026-10-01T00:00:00Z')] as const;
const accounts = Array.from({ length: 30 }, (_, index) => {
  const slot = index + 1;
  const period = slot <= 8 || slot > 16 && slot % 2 === 1 ? 0 : 1;
  const verificationStatus = slot <= 18
    ? 'DA_XAC_THUC'
    : slot <= 21 ? 'CHO_DUYET' : slot < 24 ? 'CHUA_XAC_THUC' : slot === 24 ? 'TU_CHOI' : null;
  const submitted = verificationStatus !== null && verificationStatus !== 'CHUA_XAC_THUC';
  const reviewed = verificationStatus === 'DA_XAC_THUC' || verificationStatus === 'TU_CHOI';
  return {
    slot,
    id: `00000000-0000-4000-8000-${String(slot).padStart(12, '0')}`,
    createdAt: new Date(anchors[period].getTime() + slot * 60_000),
    accountStatus: slot === 17 ? 'TAM_KHOA' : slot === 18 ? 'KHOA_VINH_VIEN' : 'HOAT_DONG',
    visibility: slot === 17 ? 'BI_AN' : slot === 18 ? 'BI_KHOA' : 'CON_HOAT_DONG',
    role: slot <= 24 ? 'USER' : slot <= 28 ? 'MODERATOR' : 'ADMIN',
    verificationStatus,
    submittedAt: submitted ? new Date(anchors[period].getTime() + (slot + 30) * 60_000) : null,
    reviewedAt: reviewed ? new Date(anchors[period].getTime() + (slot + 60) * 60_000) : null,
    reviewerId: reviewed ? `00000000-0000-4000-8000-${period === 0 ? '000000000025' : '000000000026'}` : null,
    rejectionReason: verificationStatus === 'TU_CHOI' ? 'Ảnh thẻ bị mờ.' : null,
  } as const;
});

// C2 / SEQ-20 / SEQ-21 / SEQ-22 / Constraint-02: exercise both semesters and read states.
test('demo relations include forty interactions and eight conversations with realistic read states', () => {
  const fixture = buildDemoRelations(accounts, anchors);

  assert.equal(fixture.interactions.length, 40);
  assert.equal(new Set(fixture.interactions.map(({ actorId, targetId }) => `${actorId}/${targetId}`)).size, 40);
  assert.equal(fixture.blocks.length, 3);
  assert.equal(fixture.matches.length, 8);
  assert.equal(fixture.matches.filter(({ match }) => match.status === 'DA_HUY').length, 1);
  assert.equal(new Set(fixture.matches.map(({ match }) => match.createdAt.getUTCMonth())).size, 2);

  for (const { match, conversation, messages, reads } of fixture.matches) {
    const pairLikes = fixture.interactions.filter(({ actorId, targetId, kind }) =>
      kind === 'THICH' && [actorId, targetId].includes(match.studentAId) && [actorId, targetId].includes(match.studentBId)
    );
    assert.equal(pairLikes.length, match.status === 'DA_HUY' ? 0 : 2);
    assert.equal(conversation.status, match.status === 'DA_HUY' ? 'KHONG_HOAT_DONG' : 'HOAT_DONG');
    assert.ok(messages.length >= 3 && messages.length <= 10);
    for (const { studentId, lastReadAt } of reads) {
      const inbound = messages.filter(({ senderId }) => studentId !== senderId);
      assert.ok(inbound.some(({ sentAt }) => sentAt <= lastReadAt));
    }
    assert.ok(reads.some(({ studentId, lastReadAt }) => messages.some(({ senderId, sentAt }) =>
      senderId !== studentId && sentAt > lastReadAt
    )));
  }
  assert.deepEqual(buildDemoRelations(accounts, anchors), fixture);
});

test('demo reports cover each state and leave audit rows for report decisions, locks, and roles', () => {
  const fixture = buildDemoRelations(accounts, anchors);

  assert.deepEqual(fixture.reports.map(({ report }) => report.status).sort(), [
    'BAC_BO', 'BAC_BO', 'CHO_DUYET', 'CHO_DUYET',
    'DANG_XU_LY', 'DANG_XU_LY', 'DA_XU_LY', 'DA_XU_LY',
  ]);
  assert.ok(fixture.reports.every(({ report, histories }) => histories.at(-1)?.toStatus === report.status));
  assert.equal(fixture.audits.filter(({ hanhDong }) => hanhDong === 'DOI_TRANG_THAI_TAI_KHOAN').length, 2);
  const roleHistory = fixture.audits.filter(({ hanhDong }) => hanhDong === 'DOI_QUYEN');
  assert.equal(roleHistory.length, 6);
  assert.equal(new Set(roleHistory.map(({ thoiDiem }) => thoiDiem.getUTCMonth())).size, 2);
  assert.equal(fixture.audits.filter(({ hanhDong }) => hanhDong === 'XU_LY_BAO_CAO').length, 10);
});

test('demo relations reject duplicate account slots before any data is written', () => {
  assert.throws(() => buildDemoRelations([...accounts.slice(1), accounts[1]], anchors), (error) =>
    error instanceof AppError && error.code === 'DEMO_RELATIONS_INVALID'
  );
});

// C3 / C4 / SEQ-26 / SEQ-28: the affected account receives its moderation outcome.
test('demo moderation notifications reach the affected accounts with localized titles', () => {
  const fixture = buildDemoRelations(accounts, anchors);
  const expected = [
    { type: 'TAI_KHOAN_BI_KHOA', count: 2, vi: 'Tài khoản bị khóa', en: 'Account Locked' },
    { type: 'QUYEN_DA_THAY_DOI', count: 6, vi: 'Quyền tài khoản đã thay đổi', en: 'Account Role Changed' },
    { type: 'HO_SO_BI_KIEM_DUYET', count: 2, vi: 'Hồ sơ đã được kiểm duyệt', en: 'Profile Moderated' },
  ] as const;

  for (const { type, count, vi, en } of expected) {
    const entries = fixture.notifications.filter(({ event }) => event.type === type);
    assert.equal(entries.length, count);
    assert.ok(entries.every(({ recipients }) => recipients.length === 1 && recipients[0].readAt === null));
    assert.equal(formatNotificationText(type, undefined, 'vi').title, vi);
    assert.equal(formatNotificationText(type, undefined, 'en').title, en);
  }
});
