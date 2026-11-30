import { AppError } from '../shared/errors/AppError.js';
import { logger } from '../shared/logger/logger.js';
import { getSupabaseAdminClient } from './supabase.js';

/** Ảnh hồ sơ (M5): hiển thị cho người khác qua signed URL sau khi được duyệt. */
export const MEDIA_BUCKET = 'media-content';
/** M17: ảnh thẻ SV và bằng chứng báo cáo; bucket riêng tư, chỉ xem qua signed URL ngắn hạn. */
export const PRIVATE_DOCUMENTS_BUCKET = 'private-documents';
export const MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS = 7200;
/** URL xem ảnh hồ sơ trong feed/hồ sơ. */
export const MEDIA_READ_URL_EXPIRES_IN_SECONDS = 3600;
/** M17: URL xem ảnh thẻ SV/bằng chứng cho kiểm duyệt viên. */
export const PRIVATE_READ_URL_EXPIRES_IN_SECONDS = 300;

export type StorageBucket = typeof MEDIA_BUCKET | typeof PRIVATE_DOCUMENTS_BUCKET;

export interface SignedUploadUrl {
  signedUrl: string;
  path: string;
  token: string;
}

export interface MediaStorage {
  createSignedUploadUrl(bucket: StorageBucket, path: string): Promise<SignedUploadUrl>;
  objectExists(bucket: StorageBucket, path: string): Promise<boolean>;
  /** Trả về map path → signed URL; path không ký được thì không có trong map. */
  createSignedReadUrls(
    bucket: StorageBucket,
    paths: readonly string[],
    expiresInSeconds: number
  ): Promise<ReadonlyMap<string, string>>;
  removeObject(bucket: StorageBucket, path: string): Promise<void>;
}

export const mediaStorage: MediaStorage = {
  async createSignedUploadUrl(bucket, path) {
    const { data, error } = await getSupabaseAdminClient()
      .storage
      .from(bucket)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data) {
      logger.error('[Media Storage] Create signed upload URL failed', {
        action: 'media.upload_url.failed',
        bucket,
        error: error?.message ?? 'Supabase returned no upload URL.',
      });
      throw new AppError(502, 'Unable to create a signed upload URL.', 'STORAGE_UNAVAILABLE');
    }

    logger.info('[Media Storage] Create signed upload URL success', {
      action: 'media.upload_url.created',
      bucket,
      path,
    });

    return {
      signedUrl: data.signedUrl,
      path: data.path,
      token: data.token,
    };
  },

  async objectExists(bucket, path) {
    const { data, error } = await getSupabaseAdminClient().storage.from(bucket).exists(path);
    if (error) {
      // storage-js trả lỗi 400/404 khi file không tồn tại; lỗi khác là kho không truy cập được.
      const status = (error as { status?: number; statusCode?: string }).status;
      if (status === 400 || status === 404) return false;
      logger.error('[Media Storage] Object lookup failed', {
        action: 'media.object_lookup.failed',
        bucket,
        error: error.message,
      });
      throw new AppError(502, 'Unable to verify the uploaded file.', 'STORAGE_UNAVAILABLE');
    }
    return data;
  },

  async createSignedReadUrls(bucket, paths, expiresInSeconds) {
    if (paths.length === 0) return new Map();
    const { data, error } = await getSupabaseAdminClient()
      .storage
      .from(bucket)
      .createSignedUrls([...paths], expiresInSeconds);
    if (error || !data) {
      logger.error('[Media Storage] Create signed read URLs failed', {
        action: 'media.read_urls.failed',
        bucket,
        count: paths.length,
        error: error?.message ?? 'Supabase returned no signed URLs.',
      });
      throw new AppError(502, 'Unable to create signed file URLs.', 'STORAGE_UNAVAILABLE');
    }

    const urls = new Map<string, string>();
    for (const item of data) {
      if (!item.error && item.path && item.signedUrl) {
        urls.set(item.path, item.signedUrl);
      }
    }
    return urls;
  },

  async removeObject(bucket, path) {
    const { error } = await getSupabaseAdminClient().storage.from(bucket).remove([path]);
    if (error) {
      logger.error('[Media Storage] Remove object failed', {
        action: 'media.remove.failed',
        bucket,
        error: error.message,
      });
      throw new AppError(502, 'Unable to remove the stored file.', 'STORAGE_UNAVAILABLE');
    }
  },
};

/** M17: đường dẫn hợp lệ phải nằm trong thư mục của chính người dùng. */
export function isOwnedPath(path: string, ownerId: string, folder?: string): boolean {
  const prefix = folder ? `${ownerId}/${folder}/` : `${ownerId}/`;
  if (!path.startsWith(prefix)) return false;
  const rest = path.slice(prefix.length);
  return rest.length > 0 && !rest.includes('/') && !rest.includes('..');
}
