import { InteractionKind } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  interactionRepository,
  type InteractionRepository,
} from './interaction.repository.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  interactionEventBus,
  type InteractionEvents,
} from '../../shared/events/interaction.events.js';
import {
  announceMatchesCancelled,
  type MatchingService,
} from '../matching/matching.service.js';

export function createInteractionService(
  repository: InteractionRepository,
  eventBus: EventBus<InteractionEvents> = interactionEventBus,
  matching: Pick<MatchingService, 'announceMatchesCancelled'> = {
    announceMatchesCancelled,
  }
) {
  // Constraint-03: không tự tương tác.
  function ensureNotSelf(actorId: string, targetId: string) {
    if (actorId === targetId) {
      throw new AppError(422, 'You cannot interact with your own profile.', 'SELF_INTERACTION');
    }
  }

  async function validateProfiles(actorId: string, targetId: string) {
    ensureNotSelf(actorId, targetId);

    const eligibility = await repository.getActionEligibility(actorId, targetId);
    if (!eligibility.actorExists) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    if (!eligibility.targetIsActive) {
      throw new AppError(404, 'Target profile not found or unavailable.', 'TARGET_UNAVAILABLE');
    }
  }

  async function ensureNotBlocked(actorId: string, targetId: string) {
    if (await repository.hasBlockBetween(actorId, targetId)) {
      throw new AppError(
        409,
        'Interaction is not allowed because one profile has blocked the other.',
        'BLOCKED_PAIR'
      );
    }
  }

  // SEQ-20: router đã kiểm requireVerifiedStudent (C2). Lưu lượt thích rồi mới phát sự kiện;
  // ghép đôi chạy bất đồng bộ (M9 sẽ chuyển sang transaction ở Đợt 2).
  async function like(actorId: string, targetId: string) {
    await validateProfiles(actorId, targetId);
    await ensureNotBlocked(actorId, targetId);

    await repository.saveInteraction(actorId, targetId, InteractionKind.THICH);
    eventBus.publish('interaction.like-created', { actorId, targetId });
    logger.info('[Interaction Service] Like created success', {
      action: 'interaction.like.created',
      actorId,
      targetId,
    });
    return { action: 'THICH' as const };
  }

  // A skip records the decision without checking for or creating a match.
  async function skip(actorId: string, targetId: string) {
    await validateProfiles(actorId, targetId);
    await ensureNotBlocked(actorId, targetId);

    await repository.saveInteraction(actorId, targetId, InteractionKind.BO_QUA);
    logger.info('[Interaction Service] Skip created success', {
      action: 'interaction.skip.created',
      actorId,
      targetId,
    });
    return { action: 'BO_QUA' as const, matched: false, matchId: null };
  }

  // C7 / SEQ-24 / Constraint-05: chặn được cả hồ sơ BI_AN, BI_KHOA hay tài khoản bị khóa.
  // Chặn, xóa lượt thích, hủy match, đóng hội thoại nằm trong một transaction ở repository;
  // thông báo realtime chỉ phát sau khi commit.
  async function block(actorId: string, targetId: string) {
    ensureNotSelf(actorId, targetId);

    const result = await repository.blockStudent(actorId, targetId);
    if (result.kind === 'target-not-found') {
      throw new AppError(404, 'Target profile not found.', 'TARGET_NOT_FOUND');
    }

    if (result.cancelledMatchIds.length > 0) {
      matching.announceMatchesCancelled(actorId, targetId, result.cancelledMatchIds);
    }

    logger.info('[Interaction Service] Block created success', {
      action: 'interaction.block.created',
      actorId,
      targetId,
      alreadyBlocked: result.alreadyBlocked,
      cancelledMatchCount: result.cancelledMatchIds.length,
    });
    return {
      action: 'CHAN' as const,
      alreadyBlocked: result.alreadyBlocked,
      matched: false,
      matchId: null,
    };
  }

  return { like, skip, block };
}

const interactionService = createInteractionService(interactionRepository);

export const likeInteraction = interactionService.like;
export const skipInteraction = interactionService.skip;
export const blockInteraction = interactionService.block;
