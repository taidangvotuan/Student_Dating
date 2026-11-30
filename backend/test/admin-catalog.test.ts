import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createAdminService } from '../src/modules/admin/admin.service.js';
import type { AdminRepository } from '../src/modules/admin/admin.repository.js';
import { ListUsersQuerySchema, ListAuditLogsQuerySchema } from '../src/modules/admin/admin.schemas.js';
import { createCatalogService } from '../src/modules/catalog/catalog.service.js';
import {
  createCatalogRepository,
  type CatalogRepository,
} from '../src/modules/catalog/catalog.repository.js';
import { createSystemConfigService } from '../src/modules/system-config/system-config.service.js';
import { AppError } from '../src/shared/errors/AppError.js';

const adminId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const userId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const interestId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';

describe('AdminService (M10, SEQ-28, Constraint-08)', () => {
  function repositoryStub(overrides: Partial<AdminRepository> = {}): AdminRepository {
    return {
      listUsers: async () => ({ items: [], total: 45 }),
      getUser: async () => null,
      listAuditLogs: async () => ({ items: [], nextCursor: null }),
      ...overrides,
    };
  }

  it('returns pagination metadata for the user list', async () => {
    const service = createAdminService(repositoryStub(), { changeAccountStatus: async () => { throw new Error('unused'); } });

    const result = await service.listUsers(ListUsersQuerySchema.parse({ page: '2', limit: '20' }));
    assert.deepEqual(result.pagination, { page: 2, limit: 20, total: 45, totalPages: 3 });
  });

  it('returns 404 for unknown users', async () => {
    const service = createAdminService(repositoryStub(), { changeAccountStatus: async () => { throw new Error('unused'); } });

    await assert.rejects(
      service.getUser(userId),
      (error: unknown) => error instanceof AppError && error.code === 'USER_NOT_FOUND'
    );
  });

  it('delegates status changes to the account policy but refuses changing your own account', async () => {
    const calls: string[] = [];
    const service = createAdminService(repositoryStub(), {
      changeAccountStatus: async (actor, target, body) => {
        calls.push(`${actor}:${target}:${body.status}`);
        return { studentId: target, accountStatus: body.status, khoaDen: null, cancelledMatchCount: 0 };
      },
    });

    await service.updateUserStatus(adminId, userId, { status: 'KHOA_VINH_VIEN', reason: 'Lừa đảo' });
    await assert.rejects(
      service.updateUserStatus(adminId, adminId, { status: 'NGUNG_SU_DUNG', reason: 'x' }),
      (error: unknown) => error instanceof AppError && error.code === 'SELF_STATUS_CHANGE'
    );
    assert.deepEqual(calls, [`${adminId}:${userId}:KHOA_VINH_VIEN`]);
  });

  it('validates list filters and audit-log date ranges', () => {
    assert.equal(ListUsersQuerySchema.safeParse({ accountStatus: 'TAM_KHOA', role: 'MODERATOR' }).success, true);
    assert.equal(ListUsersQuerySchema.safeParse({ accountStatus: 'LOCKED' }).success, false);
    assert.equal(ListUsersQuerySchema.safeParse({ limit: '500' }).success, false);
    assert.equal(
      ListAuditLogsQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success,
      false
    );
    assert.equal(ListAuditLogsQuerySchema.safeParse({ hanhDong: 'DOI_QUYEN' }).success, true);
  });
});

describe('CatalogService and repository (M11, SEQ-29)', () => {
  function repositoryStub(overrides: Partial<CatalogRepository> = {}): CatalogRepository {
    return {
      listGroups: async () => [],
      createGroup: async () => ({ kind: 'duplicate-name' }),
      updateGroup: async () => ({ kind: 'not-found' }),
      deleteGroup: async () => ({ kind: 'deactivated' }),
      listInterests: async () => [],
      createInterest: async () => ({ kind: 'group-not-found' }),
      updateInterest: async () => ({ kind: 'not-found' }),
      deleteInterest: async () => ({ kind: 'deleted' }),
      ...overrides,
    };
  }

  it('maps duplicate names, missing items and missing groups to API errors', async () => {
    const service = createCatalogService(repositoryStub());

    await assert.rejects(
      service.createGroup(adminId, { ten: 'Thể thao' }),
      (error: unknown) => error instanceof AppError && error.statusCode === 409 && error.code === 'DUPLICATE_NAME'
    );
    await assert.rejects(
      service.updateGroup(adminId, interestId, { ten: 'x' }),
      (error: unknown) => error instanceof AppError && error.code === 'CATALOG_NOT_FOUND'
    );
    await assert.rejects(
      service.createInterest(adminId, { name: 'Bơi lội', nhomSoThichId: interestId }),
      (error: unknown) => error instanceof AppError && error.code === 'INTEREST_GROUP_NOT_FOUND'
    );
  });

  it('reports whether a removal was a soft deactivation or a hard delete', async () => {
    const service = createCatalogService(repositoryStub());

    assert.deepEqual(await service.deleteGroup(adminId, interestId), { id: interestId, outcome: 'DA_TAT' });
    assert.deepEqual(await service.deleteInterest(adminId, interestId), { id: interestId, outcome: 'DA_XOA' });
  });

  function deleteClient(counts: { profileInterests: number; tieuChiSoThich: number }) {
    const operations: string[] = [];
    const transaction = {
      interest: {
        findUnique: async () => ({
          id: interestId, name: 'Cờ vua', isActive: true, nhomSoThichId: null,
          createdAt: new Date(), updatedAt: new Date(), nhomSoThich: null, _count: counts,
        }),
        update: async () => {
          operations.push('deactivate');
          return {};
        },
        delete: async () => {
          operations.push('delete');
          return {};
        },
      },
      lichSuXuLy: {
        create: async (args: { data: { hanhDong: string } }) => {
          operations.push(`audit:${args.data.hanhDong}`);
          return { id: 'audit-id' };
        },
      },
    };
    const client = {
      $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => work(transaction),
    } as unknown as PrismaClient;
    return { client, operations };
  }

  it('only deactivates interests that students use and audits every change', async () => {
    const used = deleteClient({ profileInterests: 3, tieuChiSoThich: 0 });
    assert.deepEqual(await createCatalogRepository(used.client).deleteInterest(adminId, interestId, null), {
      kind: 'deactivated',
    });
    assert.deepEqual(used.operations, ['deactivate', 'audit:CAP_NHAT_DANH_MUC']);

    const unused = deleteClient({ profileInterests: 0, tieuChiSoThich: 0 });
    assert.deepEqual(await createCatalogRepository(unused.client).deleteInterest(adminId, interestId, 'Trùng'), {
      kind: 'deleted',
    });
    assert.deepEqual(unused.operations, ['delete', 'audit:CAP_NHAT_DANH_MUC']);
  });

  it('turns a concurrent unique-name violation into duplicate-name', async () => {
    const client = {
      $transaction: async () => {
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        });
      },
    } as unknown as PrismaClient;

    assert.deepEqual(await createCatalogRepository(client).createInterest(adminId, { name: 'Cờ vua' }), {
      kind: 'duplicate-name',
    });
  });
});

describe('System config admin updates (M11, SEQ-29)', () => {
  it('validates the value for its key before writing and refreshes the cache', async () => {
    let stored: unknown = 18;
    let writes = 0;
    const service = createSystemConfigService({
      findValue: async () => stored,
      listAll: async () => [],
      updateValue: async (key, value, actorId, reason) => {
        writes += 1;
        stored = value;
        return { khoa: key, giaTri: value, moTa: null, nguoiCapNhatId: actorId, updatedAt: new Date(reason ? 1 : 0) };
      },
    });

    assert.equal(await service.getMinimumAge(), 18);
    await assert.rejects(
      service.updateConfig(adminId, 'tuoi_toi_thieu', 16, 'Hạ tuổi'),
      (error: unknown) => error instanceof AppError && error.code === 'CONFIG_VALUE_INVALID'
    );
    assert.equal(writes, 0);

    await service.updateConfig(adminId, 'tuoi_toi_thieu', 19, 'Quy định mới');
    assert.equal(await service.getMinimumAge(), 19);
  });

  it('serves cached values until the TTL expires', async () => {
    let reads = 0;
    let now = 0;
    const service = createSystemConfigService(
      {
        findValue: async () => {
          reads += 1;
          return 18;
        },
        listAll: async () => [],
        updateValue: async () => undefined,
      },
      () => now,
      1000
    );

    await service.getMinimumAge();
    await service.getMinimumAge();
    now = 2000;
    await service.getMinimumAge();
    assert.equal(reads, 2);
  });
});
