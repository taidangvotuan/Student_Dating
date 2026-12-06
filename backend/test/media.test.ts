import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  MediaUploadUrlSchema,
  FinalizeMediaSchema,
} from '../src/modules/media/media.schemas.js';
import { createMediaService } from '../src/modules/media/media.service.js';
import type { MediaStorage } from '../src/supabase/storage.js';
import { AppError } from '../src/shared/errors/AppError.js';

const png = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=',
    'base64'
  )
);
const asset = {
  id: 'asset-id',
  owner_id: 'student-id',
  object_path: 'student-id/asset.png',
  content_type: 'image/png',
  size_bytes: null,
  finalized_at: null,
};
function fixture(
  rows: unknown[][] = [],
  overrides: Partial<MediaStorage> = {}
) {
  const writes: unknown[] = [];
  const paths: string[] = [];
  const removed: string[] = [];
  const storage: MediaStorage = {
    async createSignedUploadUrl(path) {
      paths.push(path);
      return {
        signedUrl: 'https://storage.example/upload',
        path,
        token: 'synthetic-upload',
      };
    },
    async download() {
      return png;
    },
    async createSignedReadUrl(path, expiry) {
      assert.equal(expiry, 60);
      paths.push(path);
      return 'https://storage.example/read';
    },
    async remove(items) {
      removed.push(...items);
    },
    ...overrides,
  };
  const db = {
    async $queryRaw() {
      return rows.shift() ?? [];
    },
    async $executeRaw(...args: unknown[]) {
      writes.push(args);
      return 1;
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>) {
      return fn(db);
    },
  };
  return {
    service: createMediaService(
      storage,
      () => 'generated-id',
      db as unknown as PrismaClient
    ),
    writes,
    paths,
    removed,
  };
}

describe('Media module', () => {
  it('accepts supported image types and rejects caller paths and invalid asset ids', () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp'])
      assert.equal(
        MediaUploadUrlSchema.safeParse({ contentType }).success,
        true
      );
    assert.equal(
      MediaUploadUrlSchema.safeParse({ contentType: 'application/pdf' })
        .success,
      false
    );
    assert.equal(
      MediaUploadUrlSchema.safeParse({
        contentType: 'image/png',
        path: 'another-user/file.png',
      }).success,
      false
    );
    assert.equal(
      FinalizeMediaSchema.safeParse({ assetId: '../file' }).success,
      false
    );
  });

  it('creates a recorded unique user-scoped upload', async () => {
    const { service, paths, writes } = fixture();
    const upload = await service.createUploadUrl('student-id', {
      contentType: 'image/webp',
    });
    assert.deepEqual(paths, ['student-id/generated-id.webp']);
    assert.equal(writes.length, 1);
    assert.deepEqual(upload, {
      assetId: 'generated-id',
      bucket: 'media-content',
      path: paths[0],
      signedUrl: 'https://storage.example/upload',
      token: 'synthetic-upload',
      expiresInSeconds: 7200,
    });
  });

  it('propagates storage outages', async () => {
    const { service } = fixture([], {
      async createSignedUploadUrl() {
        throw new Error('Storage unavailable.');
      },
    });
    await assert.rejects(
      () => service.createUploadUrl('student-id', { contentType: 'image/png' }),
      /Storage unavailable/
    );
  });

  it('finalizes valid bytes and does not refinalize an asset', async () => {
    const { service, writes } = fixture([[asset]]);
    assert.deepEqual(await service.finalize('student-id', 'asset-id'), {
      assetId: 'asset-id',
      contentType: 'image/png',
      sizeBytes: png.length,
    });
    assert.equal(writes.length, 1);
    const duplicate = fixture(
      [[{ ...asset, finalized_at: new Date(), size_bytes: png.length }]],
      {
        async download() {
          throw new Error('Must not download twice');
        },
      }
    );
    assert.equal(
      (await duplicate.service.finalize('student-id', 'asset-id')).sizeBytes,
      png.length
    );
    assert.equal(duplicate.writes.length, 0);
  });

  it('rejects wrong ownership, spoofed types and oversized bytes before updating records', async () => {
    const missing = fixture([]);
    await assert.rejects(
      () => missing.service.finalize('other-student', 'asset-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
    for (const bytes of [
      new Uint8Array(Buffer.from('<svg onload="alert(1)"></svg>')),
      new Uint8Array(5242881),
    ]) {
      const { service, writes } = fixture([[asset]], {
        async download() {
          return bytes;
        },
      });
      await assert.rejects(
        () => service.finalize('student-id', 'asset-id'),
        (error: unknown) =>
          error instanceof AppError && error.statusCode === 422
      );
      assert.equal(writes.length, 0);
    }
    const mismatch = fixture([[{ ...asset, content_type: 'image/jpeg' }]]);
    await assert.rejects(
      () => mismatch.service.finalize('student-id', 'asset-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 422
    );
  });

  it('signs reads only after the ACL query returns an asset', async () => {
    const denied = fixture();
    await assert.rejects(
      () => denied.service.read('student-id', 'asset-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
    assert.deepEqual(denied.paths, []);
    const allowed = fixture([[{ object_path: asset.object_path }]]);
    assert.deepEqual(await allowed.service.read('student-id', 'asset-id'), {
      url: 'https://storage.example/read',
      expiresInSeconds: 60,
    });
  });

  it('deletes unused objects before records, retaining records on a storage outage', async () => {
    const { service, removed, writes } = fixture([[asset]]);
    assert.equal(await service.cleanupUnused(), 1);
    assert.deepEqual(removed, [asset.object_path]);
    assert.equal(writes.length, 1);
    const failed = fixture([[asset]], {
      async remove() {
        throw new Error('Storage outage');
      },
    });
    await assert.rejects(
      () => failed.service.cleanupUnused(),
      /Storage outage/
    );
    assert.equal(failed.writes.length, 0);
  });
});
