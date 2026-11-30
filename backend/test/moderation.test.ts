import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import type { ModerationEvents } from '../src/shared/events/moderation.events.js';
import {
  createModerationRepository,
  type ModerationRepository,
} from '../src/modules/moderation/moderation.repository.js';
import { createModerationService } from '../src/modules/moderation/moderation.service.js';
import { ContentDecisionSchema } from '../src/modules/moderation/moderation.schemas.js';
import { AppError } from '../src/shared/errors/AppError.js';

const moderatorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const studentId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const itemId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';

function createBioClient(current: { trangThai: string; noiDung: string } | null, updatedCount = 1) {
  const operations: Array<{ name: string; args?: unknown }> = [];
  const transaction = {
    kiemDuyetGioiThieu: {
      findUnique: async () => (current ? { studentId, ...current } : null),
      updateMany: async (args: unknown) => {
        operations.push({ name: 'item.update', args });
        return { count: updatedCount };
      },
    },
    profile: {
      update: async (args: unknown) => {
        operations.push({ name: 'profile.publish-bio', args });
        return {};
      },
      updateMany: async (args: unknown) => {
        operations.push({ name: 'profile.clear-bio', args });
        return { count: 1 };
      },
    },
    lichSuXuLy: {
      create: async (args: unknown) => {
        operations.push({ name: 'audit', args });
        return { id: 'audit-id' };
      },
    },
  };
  const client = {
    $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => work(transaction),
  } as unknown as PrismaClient;
  return { client, operations };
}

describe('ModerationRepository (M5, SEQ-27, Constraint-07)', () => {
  it('approving a bio publishes it to the profile and audits in the same transaction', async () => {
    const { client, operations } = createBioClient({ trangThai: 'CHO_DUYET', noiDung: 'Xin chào' });

    const result = await createModerationRepository(client).decideBio(moderatorId, itemId, 'DUYET', null);

    assert.deepEqual(result, { kind: 'decided', studentId, from: 'CHO_DUYET', to: 'DA_DUYET' });
    assert.deepEqual(operations.map((operation) => operation.name), ['item.update', 'profile.publish-bio', 'audit']);
    assert.deepEqual(operations[1].args, { where: { studentId }, data: { bio: 'Xin chào' } });
    const audit = operations[2].args as { data: Record<string, unknown> };
    assert.equal(audit.data.hanhDong, 'KIEM_DUYET_NOI_DUNG');
    assert.equal(audit.data.loaiDoiTuong, 'NOI_DUNG');
  });

  it('hiding an approved bio clears it from the profile', async () => {
    const { client, operations } = createBioClient({ trangThai: 'DA_DUYET', noiDung: 'Nội dung cũ' });

    await createModerationRepository(client).decideBio(moderatorId, itemId, 'AN', 'Chứa liên kết lừa đảo');

    assert.deepEqual(operations.find((operation) => operation.name === 'profile.clear-bio')?.args, {
      where: { studentId, bio: 'Nội dung cũ' },
      data: { bio: null },
    });
  });

  it('rejects decisions that do not match the current state, including concurrent decisions', async () => {
    const rejected = createBioClient({ trangThai: 'TU_CHOI', noiDung: 'x' });
    assert.deepEqual(
      await createModerationRepository(rejected.client).decideBio(moderatorId, itemId, 'DUYET', null),
      { kind: 'invalid-transition', from: 'TU_CHOI' }
    );
    assert.deepEqual(rejected.operations, []);

    const raced = createBioClient({ trangThai: 'CHO_DUYET', noiDung: 'x' }, 0);
    assert.equal(
      (await createModerationRepository(raced.client).decideBio(moderatorId, itemId, 'TU_CHOI', 'Spam')).kind,
      'invalid-transition'
    );
    assert.equal(raced.operations.some((operation) => operation.name === 'audit'), false);

    const missing = createBioClient(null);
    assert.deepEqual(
      await createModerationRepository(missing.client).decideBio(moderatorId, itemId, 'DUYET', null),
      { kind: 'not-found' }
    );
  });
});

describe('ModerationService', () => {
  function repositoryStub(overrides: Partial<ModerationRepository> = {}): ModerationRepository {
    return {
      listPhotos: async () => ({
        items: [{
          id: itemId,
          studentId,
          duongDan: `${studentId}/a.jpg`,
          thuTu: 0,
          laAnhDaiDien: true,
          trangThaiDuyet: 'CHO_DUYET',
          nguoiDuyetId: null,
          lyDoDuyet: null,
          thoiDiemDuyet: null,
          createdAt: new Date('2026-12-01'),
          profile: { fullName: 'Sinh Viên' },
        }],
        nextCursor: null,
      }),
      listBios: async () => ({ items: [], nextCursor: null }),
      decidePhoto: async () => ({ kind: 'decided', studentId, from: 'CHO_DUYET', to: 'DA_DUYET' }),
      decideBio: async () => ({ kind: 'decided', studentId, from: 'CHO_DUYET', to: 'TU_CHOI' }),
      ...overrides,
    };
  }

  it('lists queued photos with short-lived URLs for moderators', async () => {
    const service = createModerationService(repositoryStub(), {
      createSignedReadUrls: async (_bucket, paths) => new Map(paths.map((path) => [path, `https://signed/${path}`])),
    });

    const page = await service.listPhotoQueue({ status: 'CHO_DUYET', limit: 20 });
    assert.equal(page.items[0]?.url, `https://signed/${studentId}/a.jpg`);
    assert.equal(page.items[0]?.fullName, 'Sinh Viên');
  });

  it('publishes a content-reviewed event after a decision (notification to the student)', async () => {
    const events: string[] = [];
    const bus = new EventBus<ModerationEvents>();
    bus.subscribe('moderation.content-reviewed', (event) =>
      events.push(`${event.studentId}:${event.contentType}:${event.decision}`)
    );
    const service = createModerationService(repositoryStub(), { createSignedReadUrls: async () => new Map() }, bus);

    assert.deepEqual(await service.decidePhoto(moderatorId, itemId, { decision: 'DUYET' }), {
      id: itemId,
      trangThaiDuyet: 'DA_DUYET',
    });
    await service.decideBio(moderatorId, itemId, { decision: 'TU_CHOI', reason: 'Spam' });
    assert.deepEqual(events, [`${studentId}:ANH_HO_SO:DUYET`, `${studentId}:GIOI_THIEU:TU_CHOI`]);
  });

  it('maps not-found and invalid transitions to 404 and 409 without events', async () => {
    const events: string[] = [];
    const bus = new EventBus<ModerationEvents>();
    bus.subscribe('moderation.content-reviewed', () => events.push('event'));
    const service = createModerationService(
      repositoryStub({
        decidePhoto: async () => ({ kind: 'not-found' }),
        decideBio: async () => ({ kind: 'invalid-transition', from: 'BI_AN' }),
      }),
      { createSignedReadUrls: async () => new Map() },
      bus
    );

    await assert.rejects(
      service.decidePhoto(moderatorId, itemId, { decision: 'DUYET' }),
      (error: unknown) => error instanceof AppError && error.code === 'CONTENT_NOT_FOUND'
    );
    await assert.rejects(
      service.decideBio(moderatorId, itemId, { decision: 'AN', reason: 'x' }),
      (error: unknown) => error instanceof AppError && error.code === 'INVALID_CONTENT_TRANSITION'
    );
    assert.deepEqual(events, []);
  });

  it('requires a reason to reject or hide content', () => {
    assert.equal(ContentDecisionSchema.safeParse({ decision: 'DUYET' }).success, true);
    assert.equal(ContentDecisionSchema.safeParse({ decision: 'TU_CHOI' }).success, false);
    assert.equal(ContentDecisionSchema.safeParse({ decision: 'AN', reason: 'Ảnh khỏa thân' }).success, true);
  });
});
