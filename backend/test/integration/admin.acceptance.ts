import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { SettingsSchema } from '../../src/modules/admin/admin.schemas.js';
import { logger } from '../../src/shared/logger/logger.js';
import { createPrismaClient } from '../../src/database/prisma.js';
import { createAdminRepository } from '../../src/modules/admin/admin.repository.js';
import { createModerationRepository } from '../../src/modules/admin/admin.moderation.js';
import { createReportRepository } from '../../src/modules/report/report.repository.js';
import { createReportService } from '../../src/modules/report/report.service.js';
import { getAnalytics } from '../../src/modules/admin/admin.analytics.js';
import { expireSuspensions } from '../../src/modules/admin/admin.worker.js';
import { configureRealtimePublisher } from '../../src/shared/realtime/realtime.publisher.js';
import type { RealtimeEvent } from '../../src/shared/realtime/realtime.events.js';
import { AppError } from '../../src/shared/errors/AppError.js';
const publishedEvents: RealtimeEvent[] = [];
configureRealtimePublisher({
  publishToUsers(_ids, event) {
    publishedEvents.push(event);
  },
});
assert.equal(
  process.env.PILOT_E2E_DISPOSABLE,
  '1',
  'Set PILOT_E2E_DISPOSABLE=1 only for the local disposable stack.'
);
const targetUrl = new URL(process.env.DATABASE_URL ?? '');
assert.equal(targetUrl.hostname, '127.0.0.1');
assert.equal(targetUrl.port, '54322');
logger.silent = true;
const db = createPrismaClient();
const faculty = 'AdminAcceptance-' + randomUUID().slice(0, 8);
const ids = Array.from({ length: 7 }, () => randomUUID());
const [admin, admin2, moderator, moderator2, first, second, third] = ids;
const roles = ['ADMIN', 'ADMIN', 'MODERATOR', 'MODERATOR', 'USER', 'USER', 'USER'] as const;
const log = (name: string) => process.stdout.write(`PASS ${name}\n`);
const code = (expected: number) => (error: unknown) =>
  error instanceof AppError && error.statusCode === expected;
async function reportOn(messageId: string) {
  return reportService.createReport(first, {
    reportedStudentId: second,
    reasonCategory: 'SPAM',
    context: { type: 'MESSAGE', id: messageId },
  });
}
const adminRepo = createAdminRepository(db),
  moderation = createModerationRepository(db),
  reportRepo = createReportRepository(db),
  reportService = createReportService(reportRepo);
try {
  await db.$transaction(async (tx) => {
    const [originalSettings] = await tx.$queryRaw<
      { signups_open: boolean }[]
    >`SELECT signups_open FROM student_private.pilot_settings WHERE singleton FOR UPDATE`;
    await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open=true WHERE singleton`;
    for (const [index, id] of ids.entries()) {
      const number = id.replaceAll('-', '').slice(0, 20),
        email = number + '@uit.edu.vn';
      await tx.$executeRaw`INSERT INTO student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort) VALUES(${number},${email},'Synthetic Acceptance','2000-01-01',${faculty},'TEST-A','TEST-2026')`;
      await tx.$executeRaw`INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(${id}::uuid,${email},now(),' {"fullname":"Synthetic Acceptance","birthdate":"2000-01-01"}'::jsonb)`;
      await tx.$executeRaw`UPDATE public.user_roles SET role=${roles[index]}::public."UserRole" WHERE user_id=${id}::uuid`;
      await tx.$executeRaw`INSERT INTO student_private.student_identities(student_id,student_number) VALUES(${id}::uuid,${number})`;
      await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id) VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
      await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id) VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
    }
    await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open=${originalSettings.signups_open} WHERE singleton`;
  });
  const [match] = await db.$queryRaw<
    { id: string }[]
  >`INSERT INTO public.matches(student_a_id,student_b_id) VALUES(least(${first}::uuid,${second}::uuid),greatest(${first}::uuid,${second}::uuid)) RETURNING id`;
  const conversation = await db.conversation.create({ data: { matchId: match.id } });
  const message = await db.message.create({
    data: {
      conversationId: conversation.id,
      senderId: second,
      body: 'Saved evidence before recall',
    },
  });
  const report = await reportOn(message.id);
  await assert.rejects(reportService.getReport(moderator, report.id), code(403));
  const claims = await Promise.allSettled([
    reportService.claimReport(moderator, report.id),
    reportService.claimReport(moderator2, report.id),
  ]);
  assert.equal(claims.filter((result) => result.status === 'fulfilled').length, 1);
  const winner = claims[0].status === 'fulfilled' ? moderator : moderator2,
    loser = winner === moderator ? moderator2 : moderator;
  await assert.rejects(reportService.getReport(loser, report.id), code(403));
  await db.message.update({
    where: { id: message.id },
    data: { body: null, status: 'DA_XOA', deletedAt: new Date() },
  });
  const detail = await reportService.getReport(winner, report.id);
  assert.equal(
    (detail.snapshot as { message: { body: string } }).message.body,
    'Saved evidence before recall'
  );
  log('concurrent claims isolate evidence; recall preserves snapshot');
  const stale = '2001-01-01T00:00:00.000Z';
  await assert.rejects(
    reportService.reviewReport(winner, report.id, {
      status: 'DA_XU_LY',
      decision: 'Confirmed',
      moderationAction: 'WARN',
      version: stale,
    }),
    code(409)
  );
  const reviews = await Promise.allSettled(
    [1, 2].map(() =>
      reportService.reviewReport(winner, report.id, {
        status: 'DA_XU_LY',
        decision: 'Confirmed',
        moderationAction: 'WARN',
        version: new Date(detail.updatedAt).toISOString(),
      })
    )
  );
  assert.equal(reviews.filter((result) => result.status === 'fulfilled').length, 1);
  const [auditCount] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int count FROM student_private.audit_events WHERE details->>'reportId'=${report.id} AND action='REPORT_REVIEWED'`;
  const [warningCount] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int count FROM public.notifications n JOIN public.notification_recipients r ON r.notification_id=n.id WHERE r.recipient_id=${second}::uuid AND n.metadata->>'moderationAction'='WARN' AND n.metadata->>'recipientKind'='SUBJECT'`;
  assert.equal(warningCount.count, 1);
  assert.equal(auditCount.count, 1);
  log('stale and concurrent decisions create one audit/sanction/notification');
  const hiddenMessage = await db.message.create({
    data: { conversationId: conversation.id, senderId: second, body: 'Content to hide' },
  });
  const hiddenReport = await reportOn(hiddenMessage.id);
  await reportService.claimReport(moderator, hiddenReport.id);
  await reportService.reviewReport(moderator, hiddenReport.id, {
    status: 'DA_XU_LY',
    decision: 'Confirmed content violation',
    moderationAction: 'HIDE_CONTENT',
    version: new Date(hiddenReport.updatedAt).toISOString(),
  });
  assert.equal(
    (await db.message.findUniqueOrThrow({ where: { id: hiddenMessage.id } })).status,
    'DA_XOA'
  );
  assert.ok(
    publishedEvents.some(
      (event) =>
        event.name === 'chat.message.deleted' && event.payload.messageId === hiddenMessage.id
    )
  );
  log('HIDE_CONTENT respects message constraints and publishes deletion');
  const ownReport = await reportService.createReport(moderator, {
    reportedStudentId: second,
    reasonCategory: 'SPAM',
    context: { type: 'PROFILE' },
  });
  await assert.rejects(reportService.claimReport(moderator, ownReport.id), code(403));
  log('self-related moderation rejected');
  const [revision] = await db.$queryRaw<
    { id: string }[]
  >`INSERT INTO student_private.profile_revisions(student_id,bio,version) VALUES(${first}::uuid,'Approved old bio',1) RETURNING id`;
  await moderation.claim(moderator, revision.id);
  await moderation.review(moderator, revision.id, {
    version: 1,
    decision: 'APPROVED',
    reason: 'Reviewed',
  });
  const [newRevision] = await db.$queryRaw<
    { id: string }[]
  >`INSERT INTO student_private.profile_revisions(student_id,bio,version) VALUES(${first}::uuid,'Rejected draft',2) RETURNING id`;
  await moderation.claim(moderator, newRevision.id);
  await moderation.review(moderator, newRevision.id, {
    version: 2,
    decision: 'REJECTED',
    reason: 'Violation',
  });
  const [published] = await db.$queryRaw<
    { id: string; bio: string }[]
  >`SELECT s.approved_revision_id id,p.bio FROM student_private.profile_settings s JOIN public.profiles p ON p.student_id=s.student_id WHERE s.student_id=${first}::uuid`;
  assert.equal(published.id, revision.id);
  assert.equal(published.bio, 'Approved old bio');
  log('rejected revision preserves approved content');
  await adminRepo.assignRole(admin, admin2, { role: 'USER', reason: 'Role revocation acceptance' });
  await assert.rejects(
    adminRepo.updateSettings(admin2, {
      version: 1,
      emailDomains: ['uit.edu.vn'],
      communityRules: 'Rule',
      signupsOpen: true,
    }),
    code(403)
  );
  log('revoked staff cannot continue privileged mutations');
  await db.$executeRaw`UPDATE public.students SET account_status='TAM_KHOA' WHERE id IN(${second}::uuid,${third}::uuid)`;
  for (const id of [second, third])
    await db.$executeRaw`INSERT INTO student_private.account_sanctions(student_id,actor_id,action,reason,created_at,ends_at) VALUES(${id}::uuid,${moderator}::uuid,'SUSPEND','Expired fixture',now()-interval '2 hours',now()-interval '1 hour')`;
  await db.$executeRaw`INSERT INTO student_private.account_sanctions(student_id,actor_id,action,reason) VALUES(${third}::uuid,${moderator}::uuid,'BAN','Permanent fixture')`;
  await db.$executeRaw`UPDATE public.students SET account_status='KHOA_VINH_VIEN' WHERE id=${third}::uuid`;
  await expireSuspensions(db);
  assert.equal(
    (await db.student.findUniqueOrThrow({ where: { id: second } })).accountStatus,
    'HOAT_DONG'
  );
  assert.equal(
    (await db.student.findUniqueOrThrow({ where: { id: third } })).accountStatus,
    'KHOA_VINH_VIEN'
  );
  log('expiry restores expired suspension while preserving ban');
  await db.$executeRaw`INSERT INTO public.interactions(actor_id,target_id,kind) VALUES(${first}::uuid,${second}::uuid,'THICH'),(${second}::uuid,${first}::uuid,'THICH')`;
  await db.$executeRaw`DELETE FROM public.interactions WHERE (actor_id=${first}::uuid AND target_id=${second}::uuid) OR (actor_id=${second}::uuid AND target_id=${first}::uuid)`;
  await db.match.update({ where: { id: match.id }, data: { status: 'DA_HUY' } });
  const before = await getAnalytics({ faculty }, db);
  assert.equal(before.reports.length, 10);
  assert.equal(before.summary.likes, 2);
  assert.equal(before.summary.firstMatches, 1);
  assert.equal(before.summary.registered, 7);
  assert.equal(before.summary.verified, 7);
  assert.equal(before.summary.conversations, 1);
  await db.match.update({ where: { id: match.id }, data: { status: 'DA_GHEP_DOI' } });
  const after = await getAnalytics({ faculty, className: 'TEST-A', cohort: 'TEST-2026' }, db);
  assert.equal(after.summary.reconnections, 1);
  assert.equal(after.summary.likes, 2);
  assert.equal((await getAnalytics({ faculty, className: 'NOT-MATCHING' }, db)).summary.likes, 0);
  log('ten analytics reports preserve likes/matches and count a reconnection once');
  const boundaryFaculty = 'Boundary-' + faculty;
  await db.$executeRaw`INSERT INTO student_private.activity_events(student_id,kind,resource_id,faculty,occurred_at) VALUES(${first}::uuid,'LIKE','before-midnight',${boundaryFaculty},'2026-12-03T16:59:59Z'),(${first}::uuid,'LIKE','after-midnight',${boundaryFaculty},'2026-12-03T17:00:00Z')`;
  assert.equal(
    (await getAnalytics({ faculty: boundaryFaculty, from: '2026-12-03', to: '2026-12-03' }, db))
      .summary.likes,
    1
  );
  assert.equal(
    (await getAnalytics({ faculty: boundaryFaculty, from: '2026-12-04', to: '2026-12-04' }, db))
      .summary.likes,
    1
  );
  log('inclusive Vietnam dates use correct midnight boundaries');
  // A recall that already holds the message lock must finish before evidence is captured.
  const raceMessage = await db.message.create({
    data: { conversationId: conversation.id, senderId: second, body: 'Race evidence' },
  });
  let locked!: () => void, unlock!: () => void;
  const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    }),
    canUnlock = new Promise<void>((resolve) => {
      unlock = resolve;
    });
  const recall = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM public.messages WHERE id=${raceMessage.id}::uuid FOR UPDATE`;
    locked();
    await canUnlock;
    await tx.message.update({
      where: { id: raceMessage.id },
      data: { body: null, status: 'DA_XOA', deletedAt: new Date() },
    });
  });
  await isLocked;
  let captured = false;
  const concurrentReport = reportOn(raceMessage.id).then((value) => {
    captured = true;
    return value;
  });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(captured, false);
  unlock();
  await recall;
  const raceReport = await concurrentReport;
  await reportService.claimReport(moderator, raceReport.id);
  const raceDetail = await reportService.getReport(moderator, raceReport.id);
  assert.equal((raceDetail.snapshot as { message: { body: string | null } }).message.body, null);
  log('concurrent recall serializes before snapshot capture');
  // Expiry skips an account while a concurrent ban holds its row lock.
  await db.$executeRaw`UPDATE public.students SET account_status='TAM_KHOA' WHERE id=${second}::uuid`;
  await db.$executeRaw`INSERT INTO student_private.account_sanctions(student_id,actor_id,action,reason,created_at,ends_at) VALUES(${second}::uuid,${moderator}::uuid,'SUSPEND','Race expiry',now()-interval '2 hours',now()-interval '1 hour')`;
  let banLocked!: () => void, banUnlock!: () => void;
  const banLock = new Promise<void>((resolve) => {
      banLocked = resolve;
    }),
    banRelease = new Promise<void>((resolve) => {
      banUnlock = resolve;
    });
  const ban = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM public.students WHERE id=${second}::uuid FOR UPDATE`;
    banLocked();
    await banRelease;
    await tx.$executeRaw`INSERT INTO student_private.account_sanctions(student_id,actor_id,action,reason) VALUES(${second}::uuid,${moderator}::uuid,'BAN','Concurrent ban')`;
    await tx.student.update({ where: { id: second }, data: { accountStatus: 'KHOA_VINH_VIEN' } });
  });
  await banLock;
  await expireSuspensions(db);
  banUnlock();
  await ban;
  await expireSuspensions(db);
  assert.equal(
    (await db.student.findUniqueOrThrow({ where: { id: second } })).accountStatus,
    'KHOA_VINH_VIEN'
  );
  log('expiry cannot race past a concurrent ban');
  // Other test admins are hidden only inside this transaction; all role edits roll back.
  const rollback = new Error('Rollback isolated last-admin fixture');
  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(78914421)::text`;
      await tx.$executeRaw`UPDATE public.user_roles SET role='USER' WHERE role='ADMIN' AND user_id<>${admin}::uuid`;
      const isolated = createAdminRepository({
        $transaction: async (run: (client: typeof tx) => Promise<unknown>) => run(tx),
      } as unknown as PrismaClient);
      await assert.rejects(
        isolated.assignRole(admin, admin, { role: 'USER', reason: 'Guard test' }),
        code(409)
      );
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(
    (await db.userRoleAssignment.findUniqueOrThrow({ where: { userId: admin } })).role,
    'ADMIN'
  );
  log('final usable administrator cannot be demoted (isolated rollback)');
  const settings = SettingsSchema.parse(await adminRepo.settings());
  const settingsWrites = await Promise.allSettled([
    adminRepo.updateSettings(admin, settings),
    adminRepo.updateSettings(admin, settings),
  ]);
  assert.equal(settingsWrites.filter((value) => value.status === 'fulfilled').length, 1);
  log('settings optimistic concurrency rejects a lost update');
  const rosterNumber = randomUUID().replaceAll('-', '').slice(0, 20);
  const csv =
    'studentNumber,email,fullName,birthDate,faculty,className,cohort\n' +
    `${rosterNumber},${rosterNumber}@uit.edu.vn,Synthetic Roster,2000-01-01,${faculty},TEST-A,TEST-2026`;
  assert.equal((await adminRepo.importRoster(admin, csv, true)).imported, 0);
  const [dryCount] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int count FROM student_private.student_roster WHERE student_number=${rosterNumber}`;
  assert.equal(dryCount.count, 0);
  assert.equal((await adminRepo.importRoster(admin, csv, false)).imported, 1);
  log('roster dry run writes nothing and confirmed import persists');
  const bulkPrefix = randomUUID().replaceAll('-', '').slice(0, 16);
  const bulkCsv =
    'studentNumber,email,fullName,birthDate,faculty,className,cohort\n' +
    Array.from(
      { length: 5000 },
      (_, index) =>
        `${bulkPrefix}${index},${bulkPrefix}${index}@uit.edu.vn,Synthetic Bulk,2000-01-01,${faculty},TEST-A,TEST-2026`
    ).join('\n');
  assert.equal((await adminRepo.importRoster(admin, bulkCsv, false)).imported, 5000);
  log('bulk roster import handles its 5000-row supported limit');
  await adminRepo.assignCase(admin, 'report', raceReport.id, moderator2, 'Balance review queue');
  await assert.rejects(reportService.getReport(moderator, raceReport.id), code(403));
  assert.equal((await reportService.getReport(moderator2, raceReport.id)).id, raceReport.id);
  const mine = await reportService.listReports(moderator2, { scope: 'mine', limit: 1 });
  assert.equal(mine.items.length, 1);
  const unassigned = await reportService.listReports(moderator2, {
    scope: 'unassigned',
    limit: 50,
  });
  assert.ok(unassigned.items.some((item) => item.id === ownReport.id));
  assert.ok(unassigned.items.every((item) => !('context' in item)));
  await reportService.claimReport(moderator2, ownReport.id);
  await reportService.reviewReport(moderator2, ownReport.id, {
    status: 'DA_XU_LY',
    decision: 'Profile violation',
    moderationAction: 'HIDE_CONTENT',
    version: new Date(ownReport.updatedAt).toISOString(),
  });
  const hidden = (await adminRepo.accounts({ limit: 100, offset: 0 })).items.find(
    (item) => item.id === second
  );
  assert.equal(hidden?.moderationHidden, true);
  await adminRepo.restoreProfile(admin, second, 'Profile corrected');
  const [restoredProfile] = await db.$queryRaw<
    { hidden: boolean }[]
  >`SELECT moderation_hidden hidden FROM student_private.profile_settings WHERE student_id=${second}::uuid`;
  assert.equal(restoredProfile.hidden, false);
  await adminRepo.restore(admin, second, 'Completed appeal');
  assert.equal(
    (await db.student.findUniqueOrThrow({ where: { id: second } })).accountStatus,
    'HOAT_DONG'
  );
  log('assignment pagination, private queue, profile restore and account appeal');
  const group = await adminRepo.saveGroup(admin, null, { name: faculty, isActive: true });
  const interest = await adminRepo.saveInterest(admin, null, {
    name: 'Interest ' + faculty,
    groupId: group.id,
  });
  await adminRepo.saveInterest(admin, interest.id, { isActive: false });
  await adminRepo.saveGroup(admin, group.id, { isActive: false });
  const catalog = await adminRepo.interests();
  assert.equal(catalog.items.find((item) => item.id === interest.id)?.isActive, false);
  assert.equal(catalog.groups.find((item) => item.id === group.id)?.isActive, false);
  const semester = await adminRepo.createSemester(admin, {
    name: faculty,
    startsOn: '2026-01-01',
    endsOn: '2026-12-31',
  });
  assert.ok(
    (await getAnalytics({ faculty, semesterId: semester.id }, db)).reports
      .find((report) => report.key === 'semesters')
      ?.rows.some((row) => row.semesterId === semester.id)
  );
  const [correction] = await db.$queryRaw<
    { id: string }[]
  >`INSERT INTO student_private.identity_requests(student_id,changes,reason) VALUES(${first}::uuid,'{"fullName":"Corrected Identity","className":"TEST-B"}'::jsonb,'Administrative correction') RETURNING id`;
  await adminRepo.reviewIdentity(admin, correction.id, {
    decision: 'APPROVED',
    reason: 'Trusted roster reviewed',
  });
  const [corrected] = await db.$queryRaw<
    { name: string; className: string }[]
  >`SELECT p.full_name name,r.class_name AS "className" FROM public.profiles p JOIN student_private.student_identities i ON i.student_id=p.student_id JOIN student_private.student_roster r USING(student_number) WHERE p.student_id=${first}::uuid`;
  assert.equal(corrected.name, 'Corrected Identity');
  assert.equal(corrected.className, 'TEST-B');
  log('catalog retirement, semester filtering and approved identity correction');
  await db.$executeRaw`UPDATE student_private.account_controls SET deactivated_at=now() WHERE student_id=${first}::uuid`;
  const [deactivated] = await db.$queryRaw<
    { account_status: string }[]
  >`SELECT account_status FROM student_private.activity_events WHERE student_id=${first}::uuid AND kind='DEACTIVATED' ORDER BY id DESC LIMIT 1`;
  assert.equal(deactivated.account_status, 'NGUNG_SU_DUNG');
  log('deactivation analytics captures lifecycle status');
  let assignmentLocked!: () => void, assignmentUnlock!: () => void;
  const assignmentLock = new Promise<void>((resolve) => {
      assignmentLocked = resolve;
    }),
    assignmentRelease = new Promise<void>((resolve) => {
      assignmentUnlock = resolve;
    });
  const reassignment = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM public.reports WHERE id=${raceReport.id}::uuid FOR UPDATE`;
    await tx.$executeRaw`UPDATE student_private.report_assignments SET reviewer_id=${moderator}::uuid WHERE report_id=${raceReport.id}::uuid`;
    assignmentLocked();
    await assignmentRelease;
  });
  await assignmentLock;
  const blockedRead = assert.rejects(reportService.getReport(moderator2, raceReport.id), code(403));
  await new Promise((resolve) => setTimeout(resolve, 100));
  assignmentUnlock();
  await reassignment;
  await blockedRead;
  log('evidence read rechecks assignment after waiting on report lock');
  let actorLocked!: () => void, actorUnlock!: () => void;
  const actorLock = new Promise<void>((resolve) => {
      actorLocked = resolve;
    }),
    actorRelease = new Promise<void>((resolve) => {
      actorUnlock = resolve;
    });
  const deactivation = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM public.students WHERE id=${admin}::uuid FOR UPDATE`;
    await tx.$executeRaw`UPDATE student_private.account_controls SET deactivated_at=now() WHERE student_id=${admin}::uuid`;
    actorLocked();
    await actorRelease;
  });
  await actorLock;
  const deniedMutation = assert.rejects(
    adminRepo.saveGroup(admin, null, { name: 'Must not persist ' + faculty }),
    code(403)
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  actorUnlock();
  await deactivation;
  await deniedMutation;
  log('operator permission rechecked after concurrent account deactivation');
  process.stdout.write('Admin real integration PASS (synthetic fixtures retained for audit).\n');
} finally {
  await db.$disconnect();
}
