import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  MEDIA_BUCKET,
  MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS,
  PRIVATE_DOCUMENTS_BUCKET,
  mediaStorage,
  type MediaStorage,
  type StorageBucket,
} from '../../supabase/storage.js';
import type { MediaPurpose, MediaUploadUrlBody } from './media.schemas.js';

const extensionByContentType = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

/** Thư mục con trong bucket riêng tư; khớp CHECK report_evidences.duong_dan trong SQL. */
export const PRIVATE_FOLDERS = {
  THE_SINH_VIEN: 'the-sinh-vien',
  BANG_CHUNG: 'bang-chung',
} as const;

function destination(
  studentId: string,
  purpose: MediaPurpose,
  fileName: string
): { bucket: StorageBucket; path: string } {
  switch (purpose) {
    case 'ANH_HO_SO':
      return { bucket: MEDIA_BUCKET, path: `${studentId}/${fileName}` };
    case 'THE_SINH_VIEN':
      return {
        bucket: PRIVATE_DOCUMENTS_BUCKET,
        path: `${studentId}/${PRIVATE_FOLDERS.THE_SINH_VIEN}/${fileName}`,
      };
    case 'BANG_CHUNG':
      return {
        bucket: PRIVATE_DOCUMENTS_BUCKET,
        path: `${studentId}/${PRIVATE_FOLDERS.BANG_CHUNG}/${fileName}`,
      };
  }
}

export function createMediaService(
  storage: Pick<MediaStorage, 'createSignedUploadUrl'> = mediaStorage,
  createObjectId: () => string = randomUUID
) {
  async function createUploadUrl(studentId: string, input: MediaUploadUrlBody) {
    const extension = extensionByContentType[input.contentType];
    if (!extension) {
      throw new AppError(422, 'Unsupported media content type.', 'MEDIA_TYPE_UNSUPPORTED');
    }

    const purpose = input.purpose ?? 'ANH_HO_SO';
    const { bucket, path } = destination(studentId, purpose, `${createObjectId()}.${extension}`);
    const upload = await storage.createSignedUploadUrl(bucket, path);

    logger.info('[Media Service] Create signed upload URL success', {
      action: 'media.upload_url.created',
      studentId,
      purpose,
    });

    return {
      bucket,
      purpose,
      path: upload.path,
      signedUrl: upload.signedUrl,
      token: upload.token,
      expiresInSeconds: MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS,
    };
  }

  return { createUploadUrl };
}

const mediaService = createMediaService();

export const createUploadUrl = mediaService.createUploadUrl;
