import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  createPhotoRepository,
  type PhotoRecord,
  type PhotoRepository,
} from '../src/modules/photo/photo.repository.js';
import { createPhotoService } from '../src/modules/photo/photo.service.js';
import { AppError } from '../src/shared/errors/AppError.js';

const studentId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const photoId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const path = `${studentId}/photo.jpg`;

const photo: PhotoRecord = {
  id: photoId,
  duongDan: path,
  thuTu: 0,
  laAnhDaiDien: false,
  trangThaiDuyet: 'CHO_DUYET',
  lyDoDuyet: null,
  createdAt: new Date('2026-12-01'),
};

function repositoryStub(overrides: Partial<PhotoRepository> = {}): PhotoRepository {
  return {
    listOwn: async () => [photo],
    addPhoto: async () => ({ kind: 'created', photo }),
    deletePhoto: async () => path,
    setAvatar: async () => ({ kind: 'updated', photo: { ...photo, laAnhDaiDien: true } }),
    ...overrides,
  };
}

function storageStub(options: { exists?: boolean; removeFails?: boolean } = {}) {
  const calls: string[] = [];
  return {
    calls,
    storage: {
      objectExists: async (_bucket: string, objectPath: string) => {
        calls.push(`exists:${objectPath}`);
        return options.exists ?? true;
      },
      createSignedReadUrls: async (_bucket: string, paths: readonly string[]) =>
        new Map(paths.map((item) => [item, `https://signed/${item}`])),
      removeObject: async (_bucket: string, objectPath: string) => {
        calls.push(`remove:${objectPath}`);
        if (options.removeFails) throw new Error('storage down');
      },
    },
  };
}

describe('PhotoService (M5, M17, SEQ-16)', () => {
  it('adds an uploaded photo from the student folder as CHO_DUYET with a signed URL', async () => {
    const { storage, calls } = storageStub();
    const service = createPhotoService(repositoryStub(), storage);

    const added = await service.addPhoto(studentId, { path, laAnhDaiDien: false });

    assert.equal(added.trangThaiDuyet, 'CHO_DUYET');
    assert.equal(added.url, `https://signed/${path}`);
    assert.deepEqual(calls, [`exists:${path}`]);
  });

  it('rejects paths outside the student folder, missing files, full galleries and duplicates', async () => {
    const outside = createPhotoService(repositoryStub(), storageStub().storage);
    await assert.rejects(
      outside.addPhoto(studentId, { path: 'someone-else/photo.jpg', laAnhDaiDien: false }),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_PATH_NOT_OWNED'
    );

    const missing = createPhotoService(repositoryStub(), storageStub({ exists: false }).storage);
    await assert.rejects(
      missing.addPhoto(studentId, { path, laAnhDaiDien: false }),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_NOT_FOUND'
    );

    for (const [kind, code] of [['limit-reached', 'PHOTO_LIMIT_REACHED'], ['duplicate', 'PHOTO_DUPLICATE']] as const) {
      const service = createPhotoService(repositoryStub({ addPhoto: async () => ({ kind }) }), storageStub().storage);
      await assert.rejects(
        service.addPhoto(studentId, { path, laAnhDaiDien: false }),
        (error: unknown) => error instanceof AppError && error.code === code
      );
    }
  });

  it('deletes the record and the stored file, tolerating storage failures', async () => {
    const ok = storageStub();
    assert.deepEqual(await createPhotoService(repositoryStub(), ok.storage).deletePhoto(studentId, photoId), {
      photoId,
      deleted: true,
    });
    assert.deepEqual(ok.calls, [`remove:${path}`]);

    const failing = storageStub({ removeFails: true });
    assert.equal((await createPhotoService(repositoryStub(), failing.storage).deletePhoto(studentId, photoId)).deleted, true);

    await assert.rejects(
      createPhotoService(repositoryStub({ deletePhoto: async () => null }), ok.storage).deletePhoto(studentId, photoId),
      (error: unknown) => error instanceof AppError && error.code === 'PHOTO_NOT_FOUND'
    );
  });

  it('only allows pending or approved photos as the profile picture', async () => {
    const service = createPhotoService(repositoryStub({ setAvatar: async () => ({ kind: 'not-allowed' }) }), storageStub().storage);

    await assert.rejects(
      service.setAvatar(studentId, photoId),
      (error: unknown) => error instanceof AppError && error.code === 'PHOTO_NOT_ALLOWED'
    );
  });
});

describe('PhotoRepository.addPhoto', () => {
  function createClient(existingSlots: number[]) {
    const operations: Array<{ name: string; args?: unknown }> = [];
    const transaction = {
      $queryRaw: async () => {
        operations.push({ name: 'lock-profile' });
        return [];
      },
      anhHoSo: {
        findMany: async () => existingSlots.map((thuTu) => ({ thuTu })),
        updateMany: async (args: unknown) => {
          operations.push({ name: 'unset-avatar', args });
          return { count: 1 };
        },
        create: async (args: { data: Record<string, unknown> }) => {
          operations.push({ name: 'create', args });
          return { ...photo, ...args.data };
        },
      },
    };
    const client = {
      $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => work(transaction),
    } as unknown as PrismaClient;
    return { client, operations };
  }

  it('locks the profile, uses the first free slot and moves the avatar flag', async () => {
    const { client, operations } = createClient([0, 2]);

    const result = await createPhotoRepository(client).addPhoto(studentId, path, true);

    assert.equal(result.kind, 'created');
    assert.deepEqual(operations.map((operation) => operation.name), ['lock-profile', 'unset-avatar', 'create']);
    assert.deepEqual((operations[2].args as { data: unknown }).data, {
      studentId,
      duongDan: path,
      thuTu: 1,
      laAnhDaiDien: true,
    });
  });

  it('refuses a seventh photo', async () => {
    const { client, operations } = createClient([0, 1, 2, 3, 4, 5]);

    assert.deepEqual(await createPhotoRepository(client).addPhoto(studentId, path, false), { kind: 'limit-reached' });
    assert.equal(operations.some((operation) => operation.name === 'create'), false);
  });
});
