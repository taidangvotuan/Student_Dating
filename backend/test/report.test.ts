import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  AccountStatus,
  Prisma,
  ReportReasonCategory,
  type PrismaClient,
  ReportStatus,
} from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import { AppError } from '../src/shared/errors/AppError.js';
import {
  CreateReportSchema,
  ReviewReportSchema,
} from '../src/modules/report/report.schemas.js';
import {
  createReportService,
} from '../src/modules/report/report.service.js';
import {
  createReportRepository,
  type ReportRecord,
  type ReportRepository,
} from '../src/modules/report/report.repository.js';
import type { ReportEvents } from '../src/shared/events/report.events.js';

const now = new Date('2026-01-01T00:00:00.000Z');

function createRecord(
  overrides: Partial<ReportRecord> = {}
): ReportRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    reporterId: '00000000-0000-4000-8000-000000000002',
    reportedStudentId: '00000000-0000-4000-8000-000000000003',
    reasonCategory: ReportReasonCategory.SPAM,
    reasonNote: null,
    context: {},
    contextFingerprint: 'fingerprint',
    status: ReportStatus.CHO_DUYET,
    createdAt: now,
    updatedAt: now,
    evidences: [{
      id: '00000000-0000-4000-8000-000000000004',
      reportId: '00000000-0000-4000-8000-000000000001',
      url: 'https://evidence.example/report.png',
      position: 0,
      createdAt: now,
    }],
    histories: [],
    ...overrides,
  };
}

function createRepository(overrides: Partial<ReportRepository> = {}) {
  const record = createRecord();
  const repository: ReportRepository = {
    async createReport() {
      return record;
    },
    async findDuplicate() {
      return undefined;
    },
    async listReports() {
      return { items: [], nextCursor: undefined };
    },
    async getReport() {
      return record;
    },
    async reviewReport(_reportId, _reviewerId, input) {
      return createRecord({ status: input.status });
    },
    async getSnapshot() { return { type: 'MESSAGE', message: { body: 'Saved evidence' } }; },
    async claimReport(_id, reviewer) { return { id: record.id, assignedTo: reviewer }; },
    async canReportChatContext() {
      return true;
    },
    async studentExists() {
      return true;
    },
    ...overrides,
  };
  return repository;
}

describe('Report request validation', () => {
  it('rejects invented profile IDs and unverified context types', () => {
    const input = { reportedStudentId: randomUUID(), reasonCategory: 'SPAM' };
    for (let attempt = 0; attempt < 20; attempt++) {
      const context = { type: 'PROFILE', id: randomUUID() };
      const result = CreateReportSchema.safeParse({ ...input, context });
      assert.equal(result.success, false);
      assert.deepEqual(result.error?.issues[0].path, ['context', 'id']);
    }
    for (const context of [
      { type: 'OTHER', id: randomUUID() },
      { type: 'MATCH', id: randomUUID() },
      { type: 'INTERACTION', id: randomUUID() },
      { type: 'PROFILE', metadata: { id: randomUUID() } },
    ]) {
      assert.equal(CreateReportSchema.safeParse({ ...input, context }).success, false);
    }
  });

  it('accepts each real frontend context and requires IDs for specific content', () => {
    const id = randomUUID();
    const input = { reportedStudentId: id, reasonCategory: 'SPAM' };
    for (const type of ['PROFILE', 'MESSAGE', 'CONVERSATION', 'IMAGE']) {
      const result = CreateReportSchema.parse({ ...input, context: { type, id: id.toUpperCase() } });
      assert.deepEqual(result.context, { type, id });
      assert.equal(CreateReportSchema.safeParse({ ...input, context: { type } }).success, type === 'PROFILE');
    }
  });

  it('allows reporting without evidence or free-form moderation actions', () => {
    assert.equal(CreateReportSchema.safeParse({
      reportedStudentId: '00000000-0000-4000-8000-000000000003',
      reasonCategory: ReportReasonCategory.SPAM,
    }).success, true);
    assert.equal(ReviewReportSchema.safeParse({
      status: ReportStatus.DA_XU_LY,
      decision: 'Reported activity was confirmed.',
      moderationAction: 'SUSPEND',
      version: now.toISOString(), endsAt: '2099-01-01T00:00:00.000Z',
    }).success, true);
  });

  it('validates the target and any supplied HTTPS evidence URLs', () => {
    assert.equal(
      CreateReportSchema.safeParse({
        reportedStudentId: '00000000-0000-4000-8000-000000000003',
        reasonCategory: ReportReasonCategory.SPAM,
        evidenceUrls: ['https://evidence.example/report.png'],
      }).success,
      true
    );
    assert.equal(
      CreateReportSchema.safeParse({
        reportedStudentId: '00000000-0000-4000-8000-000000000003',
        reasonCategory: ReportReasonCategory.SPAM,
        evidenceUrls: ['http://evidence.example/report.png'],
      }).success,
      false
    );
  });

  it('requires decision and action when resolving a report', () => {
    const result = ReviewReportSchema.safeParse({
      status: ReportStatus.DA_XU_LY,
    });
    assert.equal(result.success, false);
  });
});

describe('Report service', () => {
  it('deduplicates pending profile reports across omitted, explicit and target ID forms', async () => {
    const { reporterId, reportedStudentId } = createRecord();
    const fingerprints = new Set<string>();
    const service = createReportService(createRepository({
      async findDuplicate(_reporter, _target, fingerprint) {
        return fingerprints.has(fingerprint) ? createRecord() : undefined;
      },
      async createReport({ context, contextFingerprint }) {
        fingerprints.add(contextFingerprint);
        assert.ok(context.type);
        return createRecord();
      },
    }));
    const input = { reportedStudentId, reasonCategory: ReportReasonCategory.SPAM };
    await service.createReport(reporterId, input);
    for (const id of [undefined, reportedStudentId]) {
      await assert.rejects(service.createReport(reporterId, {
        ...input,
        context: { type: 'PROFILE', id },
        reasonCategory: ReportReasonCategory.KHAC,
        reasonNote: 'Different note',
        evidenceUrls: ['https://evidence.example/changed.jpg'],
      }), (error: unknown) => error instanceof AppError && error.statusCode === 409);
    }
    const message = { type: 'MESSAGE' as const, id: randomUUID() };
    await service.createReport(reporterId, { ...input, context: message });
    await service.createReport(reporterId, { ...input, context: { ...message, id: randomUUID() } });
    await assert.rejects(service.createReport(reporterId, { ...input, context: message }),
      (error: unknown) => error instanceof AppError && error.statusCode === 409);
    assert.equal(fingerprints.size, 3);
  });

  it('turns a concurrent unique-index conflict into 409 without publishing an event', async () => {
    const { reporterId, reportedStudentId, reasonCategory } = createRecord();
    const bus = new EventBus<ReportEvents>();
    let published = false;
    bus.subscribe('report.submitted', () => { published = true; });
    const service = createReportService(createRepository({
      async createReport() {
        throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
      },
    }), bus);
    await assert.rejects(service.createReport(reporterId, { reportedStudentId, reasonCategory }),
      (error: unknown) => error instanceof AppError && error.statusCode === 409);
    assert.equal(published, false);
  });

  it('rejects a chat report when the participants do not match', async () => {
    const service = createReportService(createRepository({
      async canReportChatContext() {
        return false;
      },
    }));

    await assert.rejects(
      service.createReport('00000000-0000-4000-8000-000000000002', {
        reportedStudentId: '00000000-0000-4000-8000-000000000003',
        reasonCategory: ReportReasonCategory.SPAM,
        context: { type: 'CONVERSATION', id: '00000000-0000-4000-8000-000000000005' },
      }),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
  });

  it('rejects self-reports', async () => {
    const service = createReportService(createRepository());

    await assert.rejects(
      service.createReport('00000000-0000-4000-8000-000000000003', {
        reportedStudentId: '00000000-0000-4000-8000-000000000003',
        reasonCategory: ReportReasonCategory.SPAM,
        evidenceUrls: ['https://evidence.example/report.png'],
      }),
      (error: unknown) => error instanceof AppError && error.statusCode === 409
    );
  });

  it('creates a report and publishes a submitted event', async () => {
    const eventBus = new EventBus<ReportEvents>();
    const events: ReportEvents['report.submitted'][] = [];
    eventBus.subscribe('report.submitted', (event) => events.push(event));
    const service = createReportService(createRepository(), eventBus);

    const result = await service.createReport(
      '00000000-0000-4000-8000-000000000002',
      {
        reportedStudentId: '00000000-0000-4000-8000-000000000003',
        reasonCategory: ReportReasonCategory.SPAM,
        reasonNote: 'Repeated unsolicited messages.',
        context: {
          type: 'MESSAGE',
          id: '00000000-0000-4000-8000-000000000005',
        },
        evidenceUrls: ['https://evidence.example/report.png'],
      }
    );

    assert.equal(result.status, ReportStatus.CHO_DUYET);
    assert.deepEqual(events, [{
      reportId: '00000000-0000-4000-8000-000000000001',
      reporterId: '00000000-0000-4000-8000-000000000002',
    }]);
  });

  it('does not review a terminal report', async () => {
    const service = createReportService(createRepository({
      async getReport() {
        return createRecord({ status: ReportStatus.BAC_BO });
      },
    }));

    await assert.rejects(
      service.reviewReport(
        '00000000-0000-4000-8000-000000000006',
        '00000000-0000-4000-8000-000000000001',
        { status: ReportStatus.DA_XU_LY, decision: 'Violation', moderationAction: 'CLOSE', version: now.toISOString() }
      ),
      (error: unknown) => error instanceof AppError && error.statusCode === 409
    );
  });
});

describe('Report repository moderation', () => {
  it('applies report sanctions and writes history in the review transaction', async () => {
    let report = createRecord();
    const writes: unknown[] = [];
    const statusWrites: ReportStatus[] = [];
    const transaction = {
      async $queryRaw(parts:TemplateStringsArray) {
        const sql=parts.join('?');
        if(sql.includes('SELECT role::text'))return [{role:'MODERATOR'}];
        if(sql.includes('report_assignments'))return [{reviewer_id:'00000000-0000-4000-8000-000000000006'}];
        if(sql.includes('public.students'))return [{role:'USER',account_status:'HOAT_DONG'}];
        return [{id:report.id}];
      },
      async $executeRaw(parts: TemplateStringsArray, ...values: unknown[]) {
        const sql = parts.join('?');
        if (sql.includes('account_sanctions')) writes.push('sanction');
        if (sql.includes('audit_events')) writes.push('audit');
        if (sql.includes('UPDATE student_private.media_assets')) writes.push(['image', ...values]);
        if (sql.includes('UPDATE student_private.profile_settings')) writes.push(['profile', ...values]);
        return 1;
      },
      report: {
        async findUnique() { return report; },
        async update({ data }: { data: { status: ReportStatus } }) {
          statusWrites.push(data.status);
          return report;
        },
      },
      student: {
        async update(query: { data: { accountStatus: AccountStatus } }) {
          writes.push(query.data.accountStatus);
          return { count: 1 };
        },
      },
      notification: {async create(){writes.push('notification');}},
      reportHistory: {
        async create(query: { data: { action: string } }) { writes.push(query.data.action); },
      },
    };
    const repository = createReportRepository({
      async $transaction(run: (client: typeof transaction) => Promise<unknown>) {
        return run(transaction);
      },
    } as unknown as PrismaClient);

    await repository.reviewReport(report.id, '00000000-0000-4000-8000-000000000006', {
      status: ReportStatus.DA_XU_LY,
      moderationAction: 'SUSPEND',
      decision: 'Confirmed harassment.',
      version: now.toISOString(), endsAt: '2099-01-01T00:00:00.000Z',
    });

    assert.deepEqual(writes, [AccountStatus.TAM_KHOA, 'notification', 'sanction', 'SUSPEND', 'audit']);

    const assetId = '00000000-0000-4000-8000-000000000007';
    const hide = {
      status: ReportStatus.DA_XU_LY,
      moderationAction: 'HIDE_CONTENT',
      decision: 'Confirmed violation.',
      version: now.toISOString(),
    } as const;
    const reviewer = '00000000-0000-4000-8000-000000000006';
    writes.length = 0;
    report = createRecord({ context: { type: 'IMAGE', id: assetId } });
    await repository.reviewReport(report.id, reviewer, hide);
    assert.deepEqual(writes, [
      ['image', assetId, report.reportedStudentId],
      'notification', 'sanction', 'HIDE_CONTENT', 'audit',
    ]);

    writes.length = 0;
    report = createRecord({ context: { type: 'PROFILE' } });
    await repository.reviewReport(report.id, reviewer, hide);
    assert.deepEqual(writes, [
      ['profile', report.reportedStudentId],
      'notification', 'sanction', 'HIDE_CONTENT', 'audit',
    ]);

    for (const action of ['CLOSE', 'WARN', 'BAN'] as const) {
      report = createRecord();
      writes.length = 0;
      statusWrites.length = 0;
      await repository.reviewReport(report.id, reviewer, { ...hide, moderationAction: action });
      assert.deepEqual(statusWrites, [ReportStatus.DA_XU_LY]);
      const expected = {
        CLOSE: ['CLOSE', 'audit'],
        WARN: ['notification', 'sanction', 'WARN', 'audit'],
        BAN: [AccountStatus.KHOA_VINH_VIEN, 'notification', 'sanction', 'BAN', 'audit'],
      };
      assert.deepEqual(writes, expected[action]);
    }

    writes.length = 0;
    statusWrites.length = 0;
    report = createRecord({ updatedAt: new Date(now.getTime() + 1) });
    assert.equal(await repository.reviewReport(report.id, reviewer, hide), undefined);
    assert.deepEqual(statusWrites, []);
    assert.deepEqual(writes, []);
  });
});


describe('Assigned evidence and race protections', () => {
  const reviewer='00000000-0000-4000-8000-000000000006';
  it('redacts all private evidence from an unassigned queue', async () => {
    const service=createReportService(createRepository({ async listReports(){return {items:[createRecord()]};} }));
    const result=await service.listReports(reviewer,{scope:'unassigned',limit:20});
    assert.deepEqual(Object.keys(result.items[0]).sort(),['createdAt','id','reasonCategory','status','updatedAt']);
  });
  it('uses the immutable snapshot even after live content is recalled', async () => {
    const service=createReportService(createRepository());
    const report=await service.getReport(reviewer,createRecord().id);
    assert.deepEqual(report.snapshot,{type:'MESSAGE',message:{body:'Saved evidence'}});
  });
  it('rejects self-related review before any mutation', async () => {
    let writes=0;
    const service=createReportService(createRepository({ async reviewReport(){writes++;return createRecord();} }));
    await assert.rejects(service.reviewReport(createRecord().reporterId,createRecord().id,{status:ReportStatus.DA_XU_LY,decision:'Violation',moderationAction:'WARN',version:now.toISOString()}),(error:unknown)=>error instanceof AppError&&error.statusCode===403);
    assert.equal(writes,0);
  });
  it('requires expiry and concurrency version, and rejects expiry on permanent bans', () => {
    const base={status:ReportStatus.DA_XU_LY,decision:'Violation',version:now.toISOString()};
    assert.equal(ReviewReportSchema.safeParse({...base,moderationAction:'SUSPEND'}).success,false);
    assert.equal(ReviewReportSchema.safeParse({...base,moderationAction:'SUSPEND',endsAt:'2020-01-01T00:00:00.000Z'}).success,false);
    assert.equal(ReviewReportSchema.safeParse({...base,moderationAction:'BAN',endsAt:'2099-01-01T00:00:00.000Z'}).success,false);
    assert.equal(ReviewReportSchema.safeParse({...base,moderationAction:'BAN'}).success,true);
    assert.equal(ReviewReportSchema.safeParse({status:ReportStatus.DA_XU_LY,decision:'Violation',moderationAction:'CLOSE'}).success,false);
  });
});
