import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  deactivateConversations,
  type ChatLifecycle,
} from '../chat/chat.service.js';
import {
  matchingRepository,
  type MatchingRepository,
} from './matching.repository.js';
import type { RealtimePublisher } from '../../shared/realtime/realtime.events.js';
import { publishRealtimeEvent } from '../../shared/realtime/realtime.publisher.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  matchingEventBus,
  type MatchingEvents,
} from '../../shared/events/matching.events.js';

export interface MatchingService {
  processLike(actorId: string, targetId: string): Promise<boolean>;
  cancelMatch(firstStudentId: string, secondStudentId: string): Promise<void>;
  /** Phát realtime + sự kiện cho các match đã hủy (gọi sau khi transaction commit). */
  announceMatchesCancelled(
    firstStudentId: string,
    secondStudentId: string,
    matchIds: readonly string[]
  ): void;
}

export function createMatchingService(
  repository: MatchingRepository,
  chat: Pick<ChatLifecycle, 'deactivateConversations'> = { deactivateConversations },
  publisher: RealtimePublisher = { publishToUsers: publishRealtimeEvent },
  eventBus: EventBus<MatchingEvents> = matchingEventBus
) {
  async function processLike(actorId: string, targetId: string): Promise<boolean> {
    const outcome = await repository.createLikeAndMatch(actorId, targetId);
    if (outcome.kind === 'blocked') {
      throw new AppError(
        409,
        'Interaction is not allowed because one profile has blocked the other.',
        'BLOCKED_PAIR'
      );
    }

    const matched = outcome.kind === 'matched';
    const matchId = matched ? outcome.matchId : undefined;
    if (outcome.kind === 'matched' && outcome.announce) {
      try {
        publisher.publishToUsers([actorId, targetId], {
          name: 'matching.match.created',
          payload: { matchId: outcome.matchId },
        });
      } catch (error) {
        logger.error('[Matching Service] Realtime match delivery failed', {
          action: 'matching.match.delivery.failed',
          actorId,
          targetId,
          matchId: outcome.matchId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      try {
        eventBus.publish('matching.match-created', {
          matchId: outcome.matchId,
          studentAId: actorId,
          studentBId: targetId,
        });
      } catch (error) {
        logger.error('[Matching Service] Match event delivery failed', {
          action: 'matching.match.event_delivery.failed',
          actorId,
          targetId,
          matchId: outcome.matchId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info('[Matching Service] Handle like created success', {
      action:
        outcome.kind === 'matched'
          ? outcome.announce
            ? 'matching.match.created_or_reactivated'
            : 'matching.match.already_active'
          : 'matching.match.not_created',
      actorId,
      targetId,
      matchId,
      matched,
      ...(outcome.kind === 'saved' && { reason: 'no_reciprocal_like' }),
      ...(outcome.kind === 'ineligible' && { reason: 'ineligible_account' }),
      ...(outcome.kind === 'matched' && !outcome.announce && { reason: 'already_active' }),
    });
    return matched;
  }

  async function cancelMatch(
    firstStudentId: string,
    secondStudentId: string
  ): Promise<void> {
    const matchIds = await repository.cancelMatch(firstStudentId, secondStudentId);
    await chat.deactivateConversations(matchIds);
    announceMatchesCancelled(firstStudentId, secondStudentId, matchIds);
    logger.info('[Matching Service] Cancel match success', {
      action: 'matching.match.cancelled',
      actorId: firstStudentId,
      targetId: secondStudentId,
      matchIds,
      count: matchIds.length,
    });
  }

  function announceMatchesCancelled(
    firstStudentId: string,
    secondStudentId: string,
    matchIds: readonly string[]
  ): void {
    if (matchIds.length === 0) return;
    try {
      publisher.publishToUsers([firstStudentId, secondStudentId], {
        name: 'matching.match.cancelled',
        payload: { matchIds },
      });
    } catch (error) {
      logger.error('[Matching Service] Realtime match cancellation delivery failed', {
        action: 'matching.match.cancellation_delivery.failed',
        actorId: firstStudentId,
        targetId: secondStudentId,
        matchIds,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    eventBus.publish('matching.match-cancelled', {
      matchIds,
      firstStudentId,
      secondStudentId,
    });
  }

  return { processLike, cancelMatch, announceMatchesCancelled };
}

const matchingService = createMatchingService(matchingRepository);
export const processLike = matchingService.processLike;
export const cancelMatch = matchingService.cancelMatch;
export const announceMatchesCancelled = matchingService.announceMatchesCancelled;
