import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  moderationEventBus,
  type ModerationEvents,
} from '../../shared/events/moderation.events.js';
import {
  MEDIA_BUCKET,
  MEDIA_READ_URL_EXPIRES_IN_SECONDS,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import {
  moderationRepository,
  type DecisionResult,
  type ModerationRepository,
} from './moderation.repository.js';
import type {
  ContentDecisionBody,
  ContentQueueQuery,
} from './moderation.schemas.js';

export function createModerationService(
  repository: ModerationRepository = moderationRepository,
  storage: Pick<MediaStorage, 'createSignedReadUrls'> = mediaStorage,
  eventBus: EventBus<ModerationEvents> = moderationEventBus
) {
  function assertDecided(
    result: DecisionResult,
    contentLabel: string
  ): asserts result is Extract<DecisionResult, { kind: 'decided' }> {
    if (result.kind === 'not-found') {
      throw new AppError(404, `${contentLabel} not found.`, 'CONTENT_NOT_FOUND');
    }
    if (result.kind === 'invalid-transition') {
      throw new AppError(
        409,
        `This decision is not allowed for content in status ${result.from}.`,
        'INVALID_CONTENT_TRANSITION'
      );
    }
  }

  // SEQ-27: kiểm duyệt viên xem ảnh qua signed URL ngắn hạn.
  async function listPhotoQueue(query: ContentQueueQuery) {
    const page = await repository.listPhotos(query.status, query.limit, query.cursor);
    const urls = page.items.length > 0
      ? await storage.createSignedReadUrls(
          MEDIA_BUCKET,
          page.items.map((item) => item.duongDan),
          MEDIA_READ_URL_EXPIRES_IN_SECONDS
        )
      : new Map<string, string>();
    return {
      items: page.items.map((item) => ({
        id: item.id,
        studentId: item.studentId,
        fullName: item.profile.fullName,
        url: urls.get(item.duongDan) ?? null,
        thuTu: item.thuTu,
        laAnhDaiDien: item.laAnhDaiDien,
        trangThaiDuyet: item.trangThaiDuyet,
        nguoiDuyetId: item.nguoiDuyetId,
        lyDoDuyet: item.lyDoDuyet,
        thoiDiemDuyet: item.thoiDiemDuyet,
        createdAt: item.createdAt,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async function listBioQueue(query: ContentQueueQuery) {
    const page = await repository.listBios(query.status, query.limit, query.cursor);
    return {
      items: page.items.map((item) => ({
        id: item.id,
        studentId: item.studentId,
        fullName: item.profile.fullName,
        noiDung: item.noiDung,
        trangThai: item.trangThai,
        nguoiDuyetId: item.nguoiDuyetId,
        lyDoDuyet: item.lyDoDuyet,
        thoiDiemDuyet: item.thoiDiemDuyet,
        createdAt: item.createdAt,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async function decidePhoto(moderatorId: string, photoId: string, body: ContentDecisionBody) {
    const result = await repository.decidePhoto(moderatorId, photoId, body.decision, body.reason ?? null);
    assertDecided(result, 'Photo');
    eventBus.publish('moderation.content-reviewed', {
      studentId: result.studentId,
      contentType: 'ANH_HO_SO',
      contentId: photoId,
      decision: body.decision,
    });
    logger.info('[Moderation Service] Photo decision recorded', {
      action: 'moderation.photo.decided',
      moderatorId,
      photoId,
      decision: body.decision,
    });
    return { id: photoId, trangThaiDuyet: result.to };
  }

  async function decideBio(moderatorId: string, itemId: string, body: ContentDecisionBody) {
    const result = await repository.decideBio(moderatorId, itemId, body.decision, body.reason ?? null);
    assertDecided(result, 'Bio submission');
    eventBus.publish('moderation.content-reviewed', {
      studentId: result.studentId,
      contentType: 'GIOI_THIEU',
      contentId: itemId,
      decision: body.decision,
    });
    logger.info('[Moderation Service] Bio decision recorded', {
      action: 'moderation.bio.decided',
      moderatorId,
      itemId,
      decision: body.decision,
    });
    return { id: itemId, trangThai: result.to };
  }

  return { listPhotoQueue, listBioQueue, decidePhoto, decideBio };
}

const moderationService = createModerationService();

export const listPhotoQueue = moderationService.listPhotoQueue;
export const listBioQueue = moderationService.listBioQueue;
export const decidePhoto = moderationService.decidePhoto;
export const decideBio = moderationService.decideBio;
