import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ReportReasonCategory,
  ReportStatus,
  type PrismaClient,
} from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import { AppError } from '../src/shared/errors/AppError.js';
import {
  CreateReportSchema,
  ReviewReportSchema,
  type CreateReportBody,
} from '../src/modules/report/report.schemas.js';
import {
  createReportService,
  type ReportServiceDependencies,
} from '../src/modules/report/report.service.js';
import { createReportRepository } from '../src/modules/report/report.repository.js';
import type {
  ReportRecord,
  ReportRepository,
} from '../src/modules/report/report.repository.js';
import type { SanctionResult } from '../src/modules/account-policy/account-policy.repository.js';
import type { ReportEvents } from '../src/shared/events/report.events.js';

const now = new Date('2026-01-01T00:00:00.000Z');
const reportId = '00000000-0000-4000-8000-000000000001';
const reporterId = '00000000-0000-4000-8000-000000000002';
const reportedStudentId = '00000000-0000-4000-8000-000000000003';
const moderatorId = '00000000-0000-4000-8000-000000000006';
const evidencePath = `${reporterId}/bang-chung/shot.png`;

function createRecord(
  overrides: Partial<ReportRecord> = {}
): ReportRecord {
  return {
    id: reportId,
    reporterId,
    reportedStudentId,
    reasonCategory: ReportReasonCategory.SPAM,
    reasonNote: null,
    context: {},
    contextFingerprint: 'fingerprint',
    status: ReportStatus.CHO_DUYET,
    assigneeId: null,
    noiDungChup: null,
    createdAt: now,
    updatedAt: now,
    evidences: [{
      id: '00000000-0000-4000-8000-000000000004',
      reportId,
      url: null,
      duongDan: evidencePath,
      position: 0,
      createdAt: now,
    }],
    histories: [],
    bienPhap: [],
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
    async captureContext() {
      return { kind: 'ok', snapshot: { type: 'MESSAGE', body: 'captured' } };
    },
    async listReports() {
      return { items: [], nextCursor: undefined };
    },
    async getReport() {
      return record;
    },
    async claimReport() {
      return { kind: 'claimed', report: createRecord({ status: ReportStatus.DANG_XU_LY, assigneeId: moderatorId }), alreadyMine: false };
    },
    async reviewReport(_reportId, _reviewerId, input) {
      return { kind: 'reviewed', report: createRecord({ status: input.status }), sanction: null };
    },
    async studentExists() {
      return true;
    },
    ...overrides,
  };
  return repository;
}

function createDependencies(
  overrides: Partial<ReportServiceDependencies> & { afterSanction?: string[] } = {}
): ReportServiceDependencies {
  return {
    storage: {
      objectExists: async () => true,
      createSignedReadUrls: async (_bucket, paths) =>
        new Map(paths.map((path) => [path, `https://signed.example/${path}`])),
    },
    accountPolicy: {
      afterSanctionCommitted: async (result) => {
        overrides.afterSanction?.push(`${result.studentId}:${result.bienPhap}`);
      },
    },
    ...overrides,
  };
}

const validReport: CreateReportBody = {
  reportedStudentId,
  reasonCategory: ReportReasonCategory.SPAM,
  reasonNote: 'Repeated unsolicited messages.',
  context: { type: 'MESSAGE', id: '00000000-0000-4000-8000-000000000005' },
  evidencePaths: [evidencePath],
};

describe('Report request validation', () => {
  it('accepts storage paths as evidence and requires a context or evidence (M17, m9)', () => {
    assert.equal(
      CreateReportSchema.safeParse({
        reportedStudentId,
        reasonCategory: ReportReasonCategory.SPAM,
        evidencePaths: [evidencePath],
      }).success,
      true
    );
    assert.equal(
      CreateReportSchema.safeParse({
        reportedStudentId,
        reasonCategory: ReportReasonCategory.SPAM,
        context: { type: 'PROFILE' },
      }).success,
      true
    );
    assert.equal(
      CreateReportSchema.safeParse({ reportedStudentId, reasonCategory: ReportReasonCategory.SPAM }).success,
      false
    );
    assert.equal(
      CreateReportSchema.safeParse({
        reportedStudentId,
        reasonCategory: ReportReasonCategory.SPAM,
        evidenceUrls: ['https://evidence.example/report.png'],
      }).success,
      false
    );
  });

  it('requires an id for message, photo, conversation and match contexts (M6)', () => {
    for (const type of ['MESSAGE', 'PHOTO', 'CONVERSATION', 'MATCH'] as const) {
      assert.equal(
        CreateReportSchema.safeParse({
          reportedStudentId,
          reasonCategory: ReportReasonCategory.QUAY_ROI,
          context: { type },
        }).success,
        false
      );
    }
  });

  it('requires decision and sanction when resolving, and a reason when dismissing (C3, M8)', () => {
    assert.equal(ReviewReportSchema.safeParse({ status: ReportStatus.DA_XU_LY, decision: 'x' }).success, false);
    assert.equal(
      ReviewReportSchema.safeParse({
        status: ReportStatus.DA_XU_LY,
        decision: 'Vi phạm',
        sanction: { bienPhap: 'CANH_CAO' },
      }).success,
      true
    );
    assert.equal(ReviewReportSchema.safeParse({ status: ReportStatus.BAC_BO }).success, false);
    assert.equal(ReviewReportSchema.safeParse({ status: ReportStatus.BAC_BO, note: 'Không đủ căn cứ' }).success, true);
    assert.equal(
      ReviewReportSchema.safeParse({
        status: ReportStatus.BAC_BO,
        note: 'x',
        sanction: { bienPhap: 'CANH_CAO' },
      }).success,
      false
    );
  });

  it('validates sanction details (TAM_KHOA needs a future khoaDen, AN_NOI_DUNG needs content)', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const parse = (sanction: unknown) =>
      ReviewReportSchema.safeParse({ status: ReportStatus.DA_XU_LY, decision: 'x', sanction }).success;

    assert.equal(parse({ bienPhap: 'TAM_KHOA' }), false);
    assert.equal(parse({ bienPhap: 'TAM_KHOA', khoaDen: '2020-01-01T00:00:00.000Z' }), false);
    assert.equal(parse({ bienPhap: 'TAM_KHOA', khoaDen: future }), true);
    assert.equal(parse({ bienPhap: 'AN_NOI_DUNG' }), false);
    assert.equal(
      parse({ bienPhap: 'AN_NOI_DUNG', noiDungBiAn: { type: 'MESSAGE', id: '00000000-0000-4000-8000-000000000005' } }),
      true
    );
    assert.equal(parse({ bienPhap: 'KHOA_VINH_VIEN', khoaDen: future }), false);
  });
});

describe('Report service', () => {
  it('rejects self-reports', async () => {
    const service = createReportService(createRepository(), undefined, createDependencies());

    await assert.rejects(
      service.createReport(reportedStudentId, { ...validReport, reportedStudentId }),
      (error: unknown) => error instanceof AppError && error.code === 'SELF_REPORT'
    );
  });

  it('creates a report with the captured snapshot and publishes a submitted event (M6, SEQ-25)', async () => {
    const eventBus = new EventBus<ReportEvents>();
    const events: ReportEvents['report.submitted'][] = [];
    eventBus.subscribe('report.submitted', (event) => events.push(event));
    let createdWith: unknown;
    const service = createReportService(
      createRepository({
        async createReport(input) {
          createdWith = input;
          return createRecord();
        },
      }),
      eventBus,
      createDependencies()
    );

    const result = await service.createReport(reporterId, validReport);

    assert.equal(result.status, ReportStatus.CHO_DUYET);
    assert.deepEqual((createdWith as { snapshot: unknown }).snapshot, { type: 'MESSAGE', body: 'captured' });
    assert.deepEqual((createdWith as { evidencePaths: unknown }).evidencePaths, [evidencePath]);
    assert.deepEqual(events, [{ reportId, reporterId }]);
  });

  it('rejects context ids that do not belong to the reported student (M6)', async () => {
    let created = false;
    const service = createReportService(
      createRepository({
        async captureContext() {
          return { kind: 'invalid', message: 'The message was not sent to you by the reported student.' };
        },
        async createReport() {
          created = true;
          return createRecord();
        },
      }),
      undefined,
      createDependencies()
    );

    await assert.rejects(
      service.createReport(reporterId, validReport),
      (error: unknown) => error instanceof AppError && error.code === 'REPORT_CONTEXT_INVALID'
    );
    assert.equal(created, false);
  });

  it('rejects evidence outside the reporter folder or missing from storage (M17)', async () => {
    const service = createReportService(createRepository(), undefined, createDependencies());
    const missing = createReportService(
      createRepository(),
      undefined,
      createDependencies({
        storage: {
          objectExists: async () => false,
          createSignedReadUrls: async () => new Map(),
        },
      })
    );

    await assert.rejects(
      service.createReport(reporterId, {
        ...validReport,
        evidencePaths: [`${reportedStudentId}/bang-chung/shot.png`],
      }),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_PATH_NOT_OWNED'
    );
    await assert.rejects(
      missing.createReport(reporterId, validReport),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_NOT_FOUND'
    );
  });

  it('returns short-lived evidence URLs and the snapshot to moderators (M6, M17)', async () => {
    const service = createReportService(
      createRepository({
        async getReport() {
          return createRecord({ noiDungChup: { type: 'MESSAGE', body: 'xin chào' } });
        },
      }),
      undefined,
      createDependencies()
    );

    const detail = await service.getReport(reportId);

    assert.deepEqual(detail.evidences, [{ position: 0, url: `https://signed.example/${evidencePath}` }]);
    assert.deepEqual(detail.snapshot, { type: 'MESSAGE', body: 'xin chào' });
  });

  for (const [kind, code] of [
    ['terminal', 'REPORT_CLOSED'],
    ['assigned-to-other', 'REPORT_ASSIGNED_TO_OTHER'],
    ['already-processing', 'REPORT_ALREADY_PROCESSING'],
    ['not-found', 'REPORT_NOT_FOUND'],
  ] as const) {
    it(`maps review outcome ${kind} to ${code}`, async () => {
      const service = createReportService(
        createRepository({ async reviewReport() { return { kind }; } }),
        undefined,
        createDependencies()
      );

      await assert.rejects(
        service.reviewReport(moderatorId, reportId, { status: ReportStatus.BAC_BO, note: 'x' }),
        (error: unknown) => error instanceof AppError && error.code === code
      );
    });
  }

  it('runs post-commit sanction effects and notifies the reporter after resolving (C3, M8)', async () => {
    const afterSanction: string[] = [];
    const reviewedEvents: string[] = [];
    const eventBus = new EventBus<ReportEvents>();
    eventBus.subscribe('report.reviewed', (event) => reviewedEvents.push(event.status));
    const sanction: SanctionResult = {
      sanctionId: 'sanction-id',
      bienPhap: 'TAM_KHOA',
      studentId: reportedStudentId,
      accountStatus: 'TAM_KHOA',
      khoaDen: new Date('2027-01-01T00:00:00.000Z'),
      sessionRevoked: true,
      cancelledMatches: [],
    };
    const service = createReportService(
      createRepository({
        async reviewReport() {
          return { kind: 'reviewed', report: createRecord({ status: ReportStatus.DA_XU_LY }), sanction };
        },
      }),
      eventBus,
      createDependencies({ afterSanction })
    );

    const result = await service.reviewReport(moderatorId, reportId, {
      status: ReportStatus.DA_XU_LY,
      decision: 'Quấy rối',
      sanction: { bienPhap: 'TAM_KHOA', khoaDen: new Date('2027-01-01T00:00:00.000Z') },
    });

    assert.equal(result.status, ReportStatus.DA_XU_LY);
    assert.deepEqual(afterSanction, [`${reportedStudentId}:TAM_KHOA`]);
    assert.deepEqual(reviewedEvents, [ReportStatus.DA_XU_LY]);
  });

  it('lets a moderator claim an unassigned report (M7)', async () => {
    const service = createReportService(createRepository(), undefined, createDependencies());

    const report = await service.claimReport(moderatorId, reportId);
    assert.equal(report.assigneeId, moderatorId);
    assert.equal(report.status, ReportStatus.DANG_XU_LY);
  });
});

describe('Report repository review transaction (C3, SEQ-26, Constraint-07)', () => {
  function createClient(current: { status: ReportStatus; assigneeId: string | null }) {
    const operations: string[] = [];
    let auditArgs: unknown;
    let historyArgs: unknown;
    const transaction = {
      $queryRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM public.reports')) {
          operations.push('lock-report');
          return [{ id: reportId }];
        }
        if (sql.includes('FROM public.students')) {
          operations.push('lock-student');
          return [{ id: reportedStudentId }];
        }
        throw new Error(`Unexpected raw query: ${sql}`);
      },
      report: {
        findUniqueOrThrow: async (args: { select?: unknown }) => {
          operations.push(args.select ? 'report.read-current' : 'report.read-result');
          return args.select
            ? { ...current, reportedStudentId }
            : createRecord({ status: ReportStatus.DA_XU_LY });
        },
        update: async () => {
          operations.push('report.update');
          return {};
        },
      },
      student: {
        findUniqueOrThrow: async () => ({ accountStatus: 'HOAT_DONG', khoaDen: null, userRole: null }),
        update: async () => {
          operations.push('student.lock-account');
          return {};
        },
      },
      match: {
        updateManyAndReturn: async () => {
          operations.push('match.cancel-all');
          return [];
        },
      },
      bienPhapApDung: {
        create: async () => {
          operations.push('sanction.create');
          return { id: 'sanction-id' };
        },
      },
      reportHistory: {
        create: async (args: unknown) => {
          operations.push('reportHistory.create');
          historyArgs = args;
          return {};
        },
      },
      lichSuXuLy: {
        create: async (args: { data: { hanhDong: string } }) => {
          operations.push(`lichSuXuLy.${args.data.hanhDong}`);
          if (args.data.hanhDong === 'XU_LY_BAO_CAO') auditArgs = args;
          return { id: 'audit-id' };
        },
      },
    };
    let transactionCount = 0;
    const client = {
      $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => {
        transactionCount += 1;
        return work(transaction);
      },
    } as unknown as PrismaClient;
    return {
      client,
      operations,
      transactionCount: () => transactionCount,
      auditArgs: () => auditArgs,
      historyArgs: () => historyArgs,
    };
  }

  it('applies the sanction, updates the report and writes both histories in one transaction', async () => {
    const { client, operations, transactionCount, auditArgs, historyArgs } = createClient({
      status: ReportStatus.DANG_XU_LY,
      assigneeId: moderatorId,
    });
    const repository = createReportRepository(client);

    const result = await repository.reviewReport(reportId, moderatorId, {
      status: ReportStatus.DA_XU_LY,
      decision: 'Quấy rối',
      sanction: { bienPhap: 'TAM_KHOA', khoaDen: new Date('2027-01-01T00:00:00.000Z') },
      note: 'Đã xác minh tin nhắn',
    });

    assert.equal(result.kind, 'reviewed');
    assert.equal(transactionCount(), 1);
    assert.deepEqual(operations, [
      'lock-report',
      'report.read-current',
      'lock-student',
      'student.lock-account',
      'match.cancel-all',
      'sanction.create',
      'lichSuXuLy.AP_DUNG_BIEN_PHAP',
      'report.update',
      'reportHistory.create',
      'lichSuXuLy.XU_LY_BAO_CAO',
      'report.read-result',
    ]);
    assert.equal((historyArgs() as { data: { action: string } }).data.action, 'TAM_KHOA');
    assert.deepEqual(auditArgs(), {
      data: {
        nguoiThucHienId: moderatorId,
        loaiDoiTuong: 'BAO_CAO',
        doiTuongId: reportId,
        sinhVienLienQuanId: reportedStudentId,
        hanhDong: 'XU_LY_BAO_CAO',
        giaTriCu: { status: ReportStatus.DANG_XU_LY },
        giaTriMoi: { status: ReportStatus.DA_XU_LY, decision: 'Quấy rối', bienPhap: 'TAM_KHOA' },
        lyDo: 'Đã xác minh tin nhắn',
      },
      select: { id: true },
    });
  });

  it('refuses to let another moderator process an assigned report (M7)', async () => {
    const { client, operations } = createClient({ status: ReportStatus.DANG_XU_LY, assigneeId: 'other-moderator' });
    const repository = createReportRepository(client);

    const result = await repository.reviewReport(reportId, moderatorId, {
      status: ReportStatus.BAC_BO,
      note: 'Không đủ căn cứ',
    });

    assert.deepEqual(result, { kind: 'assigned-to-other' });
    assert.equal(operations.includes('report.update'), false);
  });
});
