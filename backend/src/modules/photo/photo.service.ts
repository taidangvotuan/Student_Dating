import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  MEDIA_BUCKET,
  MEDIA_READ_URL_EXPIRES_IN_SECONDS,
  isOwnedPath,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import {
  photoRepository,
  type PhotoRecord,
  type PhotoRepository,
} from './photo.repository.js';
import { MAX_PROFILE_PHOTOS, type AddPhotoBody } from './photo.schemas.js';

export function createPhotoService(
  repository: PhotoRepository = photoRepository,
  storage: Pick<MediaStorage, 'objectExists' | 'createSignedReadUrls' | 'removeObject'> = mediaStorage
) {
  async function withUrls(photos: readonly PhotoRecord[]) {
    const urls = photos.length > 0
      ? await storage.createSignedReadUrls(
          MEDIA_BUCKET,
          photos.map((photo) => photo.duongDan),
          MEDIA_READ_URL_EXPIRES_IN_SECONDS
        )
      : new Map<string, string>();
    return photos.map((photo) => ({ ...photo, url: urls.get(photo.duongDan) ?? null }));
  }

  async function listPhotos(studentId: string) {
    return withUrls(await repository.listOwn(studentId));
  }

  // M5 / M17 / SEQ-16, SEQ-27: chỉ nhận ảnh đã tải vào thư mục của chính sinh viên.
  async function addPhoto(studentId: string, body: AddPhotoBody) {
    if (!isOwnedPath(body.path, studentId)) {
      throw new AppError(
        422,
        'The photo path must be inside your own upload folder.',
        'FILE_PATH_NOT_OWNED'
      );
    }
    if (!(await storage.objectExists(MEDIA_BUCKET, body.path))) {
      throw new AppError(422, 'The uploaded photo was not found.', 'FILE_NOT_FOUND');
    }

    const result = await repository.addPhoto(studentId, body.path, body.laAnhDaiDien);
    if (result.kind === 'limit-reached') {
      throw new AppError(409, `A profile can have at most ${MAX_PROFILE_PHOTOS} photos.`, 'PHOTO_LIMIT_REACHED');
    }
    if (result.kind === 'duplicate') {
      throw new AppError(409, 'This photo has already been added.', 'PHOTO_DUPLICATE');
    }

    logger.info('[Photo Service] Add photo success', {
      action: 'photo.added',
      studentId,
      photoId: result.photo.id,
      trangThaiDuyet: result.photo.trangThaiDuyet,
    });
    const [photo] = await withUrls([result.photo]);
    return photo;
  }

  async function deletePhoto(studentId: string, photoId: string) {
    const path = await repository.deletePhoto(studentId, photoId);
    if (!path) {
      throw new AppError(404, 'Photo not found.', 'PHOTO_NOT_FOUND');
    }
    try {
      await storage.removeObject(MEDIA_BUCKET, path);
    } catch (error) {
      // Bản ghi đã xóa nên ảnh không còn hiển thị; file mồ côi được ghi log để dọn sau.
      logger.error('[Photo Service] Remove stored photo failed', {
        action: 'photo.storage_remove.failed',
        studentId,
        photoId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    logger.info('[Photo Service] Delete photo success', {
      action: 'photo.deleted',
      studentId,
      photoId,
    });
    return { photoId, deleted: true };
  }

  async function setAvatar(studentId: string, photoId: string) {
    const result = await repository.setAvatar(studentId, photoId);
    if (result.kind === 'not-found') {
      throw new AppError(404, 'Photo not found.', 'PHOTO_NOT_FOUND');
    }
    if (result.kind === 'not-allowed') {
      throw new AppError(
        409,
        'Rejected or hidden photos cannot be used as the profile picture.',
        'PHOTO_NOT_ALLOWED'
      );
    }
    const [photo] = await withUrls([result.photo]);
    return photo;
  }

  return { listPhotos, addPhoto, deletePhoto, setAvatar };
}

const photoService = createPhotoService();

export const listPhotos = photoService.listPhotos;
export const addPhoto = photoService.addPhoto;
export const deletePhoto = photoService.deletePhoto;
export const setAvatar = photoService.setAvatar;
