import { AppError } from '../shared/errors/AppError.js';
import { logger } from '../shared/logger/logger.js';
import { getSupabaseAdminClient } from './supabase.js';

export const MEDIA_BUCKET = 'media-content';
export const MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS = 7200;

export interface SignedUploadUrl {
  signedUrl: string;
  path: string;
  token: string;
}

export interface MediaStorage {
  createSignedUploadUrl(path: string): Promise<SignedUploadUrl>;
  download(path: string): Promise<Uint8Array>;
  createSignedReadUrl(path: string, expiresIn: number): Promise<string>;
  remove(paths: readonly string[]): Promise<void>;
}

export const mediaStorage: MediaStorage = {
  async download(path) {
    const { data, error } = await getSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .download(path);
    if (error || !data)
      throw new AppError(422, 'Uploaded image was not found.');
    if (data.size > 5242880) throw new AppError(422, 'Image exceeds 5 MB.');
    return new Uint8Array(await data.arrayBuffer());
  },
  async createSignedReadUrl(path, expiresIn) {
    const { data, error } = await getSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUrl(path, expiresIn);
    if (error || !data) throw new AppError(502, 'Unable to read the image.');
    return data.signedUrl;
  },
  async remove(paths) {
    if (!paths.length) return;
    const { error } = await getSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .remove([...paths]);
    if (error) throw new AppError(502, 'Unable to remove unused images.');
  },
  async createSignedUploadUrl(path) {
    const { data, error } = await getSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data) {
      logger.error('[Media Storage] Create signed upload URL failed', {
        action: 'media.upload_url.failed',
        error: error?.message ?? 'Supabase returned no upload URL.',
      });
      throw new AppError(502, 'Unable to create a signed upload URL.');
    }

    logger.info('[Media Storage] Create signed upload URL success', {
      action: 'media.upload_url.created',
      path,
    });

    return {
      signedUrl: data.signedUrl,
      path: data.path,
      token: data.token,
    };
  },
};
