import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MediaUploadUrlSchema,
  type MediaUploadUrlBody,
} from '../src/modules/media/media.schemas.js';
import { createMediaService } from '../src/modules/media/media.service.js';
import {
  isOwnedPath,
  type MediaStorage,
  type SignedUploadUrl,
} from '../src/supabase/storage.js';

function createStorage(
  overrides: Partial<Pick<MediaStorage, 'createSignedUploadUrl'>> = {}
): Pick<MediaStorage, 'createSignedUploadUrl'> & { uploads: string[] } {
  const uploads: string[] = [];
  return {
    uploads,
    async createSignedUploadUrl(bucket, path) {
      uploads.push(`${bucket}:${path}`);
      return {
        signedUrl: 'https://storage.example/upload',
        path,
        token: 'upload-token',
      };
    },
    ...overrides,
  };
}

describe('Media module', () => {
  it('accepts supported image types and rejects arbitrary input', () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      assert.equal(MediaUploadUrlSchema.safeParse({ contentType }).success, true);
    }

    assert.equal(
      MediaUploadUrlSchema.safeParse({ contentType: 'application/pdf' }).success,
      false
    );
    assert.equal(
      MediaUploadUrlSchema.safeParse({
        contentType: 'image/png',
        path: 'another-users/file.png',
      }).success,
      false
    );
    assert.equal(
      MediaUploadUrlSchema.safeParse({ contentType: 'image/png', purpose: 'OTHER' }).success,
      false
    );
  });

  it('creates a unique user-scoped profile photo upload URL by default', async () => {
    const storage = createStorage();
    const service = createMediaService(storage, () => 'generated-id');
    const input: MediaUploadUrlBody = { contentType: 'image/webp' };

    const upload = await service.createUploadUrl('student-id', input);

    assert.deepEqual(storage.uploads, ['media-content:student-id/generated-id.webp']);
    assert.deepEqual(upload, {
      bucket: 'media-content',
      purpose: 'ANH_HO_SO',
      path: 'student-id/generated-id.webp',
      signedUrl: 'https://storage.example/upload',
      token: 'upload-token',
      expiresInSeconds: 7200,
    });
  });

  it('puts student cards and report evidence in the private bucket under the owner folder (M17)', async () => {
    const storage = createStorage();
    const service = createMediaService(storage, () => 'generated-id');

    await service.createUploadUrl('student-id', { contentType: 'image/jpeg', purpose: 'THE_SINH_VIEN' });
    await service.createUploadUrl('student-id', { contentType: 'image/png', purpose: 'BANG_CHUNG' });

    assert.deepEqual(storage.uploads, [
      'private-documents:student-id/the-sinh-vien/generated-id.jpg',
      'private-documents:student-id/bang-chung/generated-id.png',
    ]);
  });

  it('propagates storage errors instead of returning a success-shaped response', async () => {
    const storage = createStorage({
      async createSignedUploadUrl(): Promise<SignedUploadUrl> {
        throw new Error('Storage unavailable.');
      },
    });
    const service = createMediaService(storage, () => 'generated-id');

    await assert.rejects(() =>
      service.createUploadUrl('student-id', { contentType: 'image/png' })
    );
  });
});

describe('isOwnedPath (M17)', () => {
  const owner = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  it('accepts files directly inside the owner folder or sub-folder', () => {
    assert.equal(isOwnedPath(`${owner}/photo.jpg`, owner), true);
    assert.equal(isOwnedPath(`${owner}/bang-chung/shot.png`, owner, 'bang-chung'), true);
  });

  it('rejects other owners, nested paths, traversal and the wrong folder', () => {
    assert.equal(isOwnedPath(`b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22/photo.jpg`, owner), false);
    assert.equal(isOwnedPath(`${owner}/nested/photo.jpg`, owner), false);
    assert.equal(isOwnedPath(`${owner}/..`, owner), false);
    assert.equal(isOwnedPath(`${owner}/the-sinh-vien/card.jpg`, owner, 'bang-chung'), false);
    assert.equal(isOwnedPath(`${owner}/bang-chung/`, owner, 'bang-chung'), false);
  });
});
