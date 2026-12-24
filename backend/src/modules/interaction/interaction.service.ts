import { InteractionKind } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import { publishRealtimeEvent } from '../../shared/realtime/realtime.publisher.js';
import type { RealtimePublisher } from '../../shared/realtime/realtime.events.js';
import {
  interactionRepository,
  type InteractionRepository,
} from './interaction.repository.js';

export function createInteractionService(
  repository: InteractionRepository,
  publisher: RealtimePublisher = { publishToUsers: publishRealtimeEvent }
) {
  function validateTarget(actorId: string, targetId: string): void {
    if (actorId.toLowerCase() === targetId.toLowerCase()) {
      throw new AppError(422, 'You cannot interact with your own profile.');
    }
  }

  async function like(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    const { likeNotified, heldUntilPublished } = await repository.saveInteraction(
      actorId,
      targetId,
      InteractionKind.THICH
    );
    logger.info('[Interaction Service] Like created success', {
      action: 'interaction.like.created',
      actorId,
      targetId,
    });
    if (likeNotified) {
      try {
        publisher.publishToUsers([targetId], { name: 'interaction.like.received', payload: {} });
      } catch {
        logger.error('[Interaction Service] Incoming like delivery failed');
      }
    }
    // Tells only the sender that their own unpublished profile holds the like back.
    return { action: 'THICH' as const, heldUntilPublished };
  }

  async function skip(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    await repository.saveInteraction(actorId, targetId, InteractionKind.BO_QUA);
    logger.info('[Interaction Service] Skip created success', {
      action: 'interaction.skip.created',
      actorId,
      targetId,
    });
    return { action: 'BO_QUA' as const, matched: false, matchId: null };
  }

  async function undoSkip(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    await repository.removeSkip(actorId, targetId);
    logger.info('[Interaction Service] Skip removed', {
      action: 'interaction.skip.removed',
      actorId,
      targetId,
    });
    return { action: 'HUY_BO_QUA' as const, matched: false, matchId: null };
  }

  function publishCancellation(actorId: string, targetId: string, matchIds: readonly string[]) {
    if (matchIds.length > 0) {
      try {
        publisher.publishToUsers([actorId, targetId], {
          name: 'matching.match.cancelled',
          payload: { matchIds },
        });
      } catch {
        logger.error('[Interaction Service] Match cancellation delivery failed');
      }
    }
  }

  async function block(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    const matchIds = await repository.blockPair(actorId, targetId);
    publishCancellation(actorId, targetId, matchIds);
    logger.info('[Interaction Service] Block created success', {
      action: 'interaction.block.created',
      actorId,
      targetId,
    });
    return { action: 'CHAN' as const, matched: false, matchId: null };
  }

  async function unmatch(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    const matchIds = await repository.unmatchPair(actorId, targetId);
    publishCancellation(actorId, targetId, matchIds);
    logger.info('[Interaction Service] Match cancelled', {
      action: 'interaction.match.cancelled', actorId, targetId,
    });
    return { action: 'HUY_KET_NOI' as const, matched: false, matchId: null };
  }

  async function unblock(actorId: string, targetId: string) {
    validateTarget(actorId, targetId);
    await repository.unblockPair(actorId, targetId);
    logger.info('[Interaction Service] Block removed', {
      action: 'interaction.block.removed', actorId, targetId,
    });
    return { action: 'BO_CHAN' as const, matched: false, matchId: null };
  }

  return { like, skip, undoSkip, block, unmatch, unblock };
}

const interactionService = createInteractionService(interactionRepository);

export const likeInteraction = interactionService.like;
export const skipInteraction = interactionService.skip;
export const undoSkipInteraction = interactionService.undoSkip;
export const blockInteraction = interactionService.block;
export const unmatchInteraction = interactionService.unmatch;
export const unblockInteraction = interactionService.unblock;
