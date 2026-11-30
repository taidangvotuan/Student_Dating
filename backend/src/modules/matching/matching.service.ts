import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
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

export interface LikeOutcome {
  readonly matched: boolean;
  readonly matchId: string | null;
  readonly conversationId: string | null;
}

export interface MatchingService {
  /** M9 / SEQ-20, SEQ-21: xử lý lượt thích đồng bộ, trả kết quả ghép đôi ngay. */
  processLike(actorId: string, targetId: string): Promise<LikeOutcome>;
  /** M2 / SEQ-23: hủy ghép đôi do một thành viên yêu cầu. */
  unmatch(studentId: string, matchId: string): Promise<{ matchId: string }>;
  /** Phát realtime + sự kiện cho các match đã hủy (gọi sau khi transaction commit). */
  announceMatchesCancelled(
    firstStudentId: string,
    secondStudentId: string,
    matchIds: readonly string[]
  ): void;
}

export function createMatchingService(
  repository: MatchingRepository,
  publisher: RealtimePublisher = { publishToUsers: publishRealtimeEvent },
  eventBus: EventBus<MatchingEvents> = matchingEventBus
): MatchingService {
  function publishSafely(
    userIds: readonly string[],
    event: Parameters<RealtimePublisher['publishToUsers']>[1],
    context: Record<string, unknown>
  ): void {
    try {
      publisher.publishToUsers(userIds, event);
    } catch (error) {
      logger.error('[Matching Service] Realtime delivery failed', {
        action: `${event.name}.delivery.failed`,
        ...context,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function processLike(actorId: string, targetId: string): Promise<LikeOutcome> {
    const result = await repository.likeAndMatch(actorId, targetId);

    switch (result.kind) {
      case 'blocked':
        throw new AppError(
          409,
          'Interaction is not allowed because one profile has blocked the other.',
          'BLOCKED_PAIR'
        );
      case 'liked':
        // Constraint-05 (thích 1 chiều không gửi thông báo).
        return { matched: false, matchId: null, conversationId: null };
      case 'already-matched':
        return { matched: true, matchId: result.matchId, conversationId: result.conversationId };
      case 'matched':
        // Chỉ phát sự kiện khi match vừa được tạo/kích hoạt lại trong transaction này (M9).
        publishSafely(
          [actorId, targetId],
          { name: 'matching.match.created', payload: { matchId: result.matchId } },
          { actorId, targetId, matchId: result.matchId }
        );
        eventBus.publish('matching.match-created', {
          matchId: result.matchId,
          studentAId: actorId,
          studentBId: targetId,
        });
        logger.info('[Matching Service] Match created', {
          action: 'matching.match.created',
          actorId,
          targetId,
          matchId: result.matchId,
        });
        return { matched: true, matchId: result.matchId, conversationId: result.conversationId };
    }
  }

  async function unmatch(studentId: string, matchId: string) {
    const result = await repository.unmatch(studentId, matchId);
    if (result.kind === 'not-found') {
      throw new AppError(404, 'Match not found.', 'MATCH_NOT_FOUND');
    }
    if (result.kind === 'already-cancelled') {
      throw new AppError(409, 'The match has already been cancelled.', 'MATCH_ALREADY_CANCELLED');
    }

    announceMatchesCancelled(studentId, result.otherStudentId, [result.matchId]);
    logger.info('[Matching Service] Unmatch success', {
      action: 'matching.match.unmatched',
      studentId,
      matchId: result.matchId,
    });
    return { matchId: result.matchId };
  }

  function announceMatchesCancelled(
    firstStudentId: string,
    secondStudentId: string,
    matchIds: readonly string[]
  ): void {
    if (matchIds.length === 0) return;
    publishSafely(
      [firstStudentId, secondStudentId],
      { name: 'matching.match.cancelled', payload: { matchIds } },
      { actorId: firstStudentId, targetId: secondStudentId, matchIds }
    );
    // Notification listener tạo HUY_GHEP_DOI cho cả hai (m3).
    eventBus.publish('matching.match-cancelled', {
      matchIds,
      firstStudentId,
      secondStudentId,
    });
  }

  return { processLike, unmatch, announceMatchesCancelled };
}

const matchingService = createMatchingService(matchingRepository);
export const processLike = matchingService.processLike;
export const unmatch = matchingService.unmatch;
export const announceMatchesCancelled = matchingService.announceMatchesCancelled;
