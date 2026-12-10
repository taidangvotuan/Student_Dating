import {
  ConversationStatus,
  MatchStatus,
  MessageStatus,
  Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { resolvePilotAccount } from '../../shared/middleware/pilot-account.js';
import { findBlockBetween, lockInteractionPair } from '../interaction/interaction-pair.js';
import { AppError } from '../../shared/errors/AppError.js';
import { z } from 'zod';
import { createHash } from 'node:crypto';

const participantSelect = {
  studentId: true,
} satisfies Prisma.ProfileSelect;

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  status: true,
  sentAt: true,
  deletedAt: true,
} satisfies Prisma.MessageSelect;

export type ChatMessage = Prisma.MessageGetPayload<{
  select: typeof messageSelect;
}>;

export interface ChatParticipant {
  readonly id: string;
  readonly fullName: string;
}

function encodeConversationCursor(cursor: ConversationCursor): string {
  return Buffer.from(
    JSON.stringify({
      id: cursor.id,
      activityAt: cursor.activityAt.toISOString(),
      snapshotAt: cursor.snapshotAt.toISOString(),
      visibilityFingerprint: cursor.visibilityFingerprint,
    })
  ).toString('base64url');
}

function decodeConversationCursor(cursor: string): ConversationCursor {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new AppError(422, 'Invalid conversation cursor.');
  }
  const parsed = ConversationCursorPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(422, 'Invalid conversation cursor.');
  }
  return {
    id: parsed.data.id,
    activityAt: new Date(parsed.data.activityAt),
    snapshotAt: new Date(parsed.data.snapshotAt),
    visibilityFingerprint: parsed.data.visibilityFingerprint,
  };
}

export interface ConversationRelationship {
  readonly canReconnect: boolean;
  readonly hasLiked: boolean;
  readonly isBlockedByMe: boolean;
}

export interface ConversationListItem extends ConversationRelationship {
  readonly id: string;
  readonly matchId: string;
  readonly status: ConversationStatus;
  readonly participant: ChatParticipant;
  readonly latestMessage: Pick<ChatMessage, 'id' | 'senderId' | 'body' | 'sentAt'> | null;
  readonly unreadCount: number;
  readonly createdAt: Date;
  readonly activityAt: Date;
}

export interface ConversationDetails extends ConversationRelationship {
  readonly id: string;
  readonly matchId: string;
  readonly status: ConversationStatus;
  readonly participants: readonly ChatParticipant[];
  readonly lastReadAt: Date | null;
  readonly lastReadMessageId: string | null;
  readonly otherLastReadAt: Date | null;
  readonly otherLastReadMessageId: string | null;
  readonly latestMessage: Pick<ChatMessage, 'id' | 'senderId' | 'body' | 'sentAt'> | null;
  readonly unreadCount: number;
  readonly createdAt: Date;
  readonly activityAt: Date;
}

export interface ConversationPage {
  readonly conversations: readonly ConversationListItem[];
  readonly nextCursor: string | null;
}

export interface MessagePage {
  readonly messages: readonly ChatMessage[];
  readonly nextCursor: string | null;
}

export type SendMessageResult =
  | { readonly kind: 'created'; readonly message: ChatMessage; readonly recipientId: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'inactive' };

export type DeletedChatMessage = Omit<ChatMessage, 'body' | 'status' | 'deletedAt'> & {
  readonly body: null;
  readonly status: typeof MessageStatus.DA_XOA;
  readonly deletedAt: Date;
};

export type DeleteMessageResult =
  | { readonly kind: 'deleted'; readonly message: DeletedChatMessage; readonly recipientId: string }
  | { readonly kind: 'already-deleted'; readonly message: ChatMessage }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'inactive' }
  | { readonly kind: 'forbidden' };

export interface ReadMarker {
  readonly conversationId: string;
  readonly studentId: string;
  readonly lastReadAt: Date;
  readonly lastReadMessageId: string | null;
}

export interface ReadMarkerResult extends ReadMarker {
  readonly recipientId: string | null;
}

export interface ChatRepository {
  activateConversation(matchId: string): Promise<void>;
  deactivateConversations(matchIds: readonly string[]): Promise<void>;
  listConversations(
    studentId: string,
    limit: number,
    cursor?: string,
    hidden?: boolean
  ): Promise<ConversationPage>;
  getConversation(studentId: string, conversationId: string): Promise<ConversationDetails | null>;
  listMessages(
    studentId: string,
    conversationId: string,
    limit: number,
    cursor?: string
  ): Promise<MessagePage | null>;
  sendMessage(studentId: string, conversationId: string, body: string): Promise<SendMessageResult>;
  deleteMessage(
    studentId: string,
    conversationId: string,
    messageId: string
  ): Promise<DeleteMessageResult>;
  markRead(studentId: string, conversationId: string, messageId: string): Promise<ReadMarkerResult | null>;
}

interface ConversationCursor {
  readonly id: string;
  readonly activityAt: Date;
  readonly snapshotAt: Date;
  readonly visibilityFingerprint: string;
}

const ConversationCursorPayloadSchema = z.object({
  id: z.string().uuid(),
  activityAt: z.string().datetime(),
  snapshotAt: z.string().datetime(),
  visibilityFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

function participantWhere(studentId: string): Prisma.MatchWhereInput {
  return {
    OR: [{ studentAId: studentId }, { studentBId: studentId }],
  };
}

function conversationSelect(studentId: string) {
  return {
    id: true,
    matchId: true,
    status: true,
    createdAt: true,
    updatedAt: true,
    match: {
      select: {
        studentA: { select: participantSelect },
        studentB: { select: participantSelect },
      },
    },
    reads: {
      where: { studentId },
      select: { lastReadAt: true, lastReadMessageId: true },
      take: 1,
    },
    messages: {
      where: { status: MessageStatus.DA_GUI },
      orderBy: [{ sentAt: 'desc' as const }, { id: 'desc' as const }],
      take: 1,
      select: {
        id: true,
        senderId: true,
        body: true,
        sentAt: true,
      },
    },
  } satisfies Prisma.ConversationSelect;
}

type ConversationRecord = Prisma.ConversationGetPayload<{
  select: ReturnType<typeof conversationSelect>;
}>;

function toParticipant(profile: ConversationRecord['match']['studentA'], fullName?: string): ChatParticipant {
  return { id: profile.studentId, fullName: fullName ?? 'Sinh viên UIT' };
}

interface RelationshipRecord extends ConversationRelationship {
  readonly publicNameA?: string;
  readonly publicNameB?: string;
  readonly otherLastReadAt?: Date | null;
  readonly otherLastReadMessageId?: string | null;
  readonly canMessage?: boolean;
}
function publicRelationship(row?: RelationshipRecord): ConversationRelationship {
  return { canReconnect: row?.canReconnect ?? false, hasLiked: row?.hasLiked ?? false, isBlockedByMe: row?.isBlockedByMe ?? false };
}

function toLatestMessage(record: ConversationRecord) {
  return record.messages[0] ?? null;
}

export function createChatRepository(client: PrismaClient = prisma): ChatRepository {
  async function getRelationships(
    db: Prisma.TransactionClient,
    studentId: string,
    conversations: readonly ConversationRecord[]
  ): Promise<Map<string, RelationshipRecord>> {
    if (conversations.length === 0) return new Map();
    const rows = await db.$queryRaw<(RelationshipRecord & { matchId: string })[]>(Prisma.sql`
      SELECT pairing.id AS "matchId",
        student_private.public_profile(pairing.student_a_id)->>'fullName' AS "publicNameA",
        student_private.public_profile(pairing.student_b_id)->>'fullName' AS "publicNameB",
        peer_receipt.last_read_at AS "otherLastReadAt",
        peer_receipt.last_read_message_id AS "otherLastReadMessageId",
        (pairing.status <> 'DA_HUY' AND student_a.account_status = 'HOAT_DONG' AND student_b.account_status = 'HOAT_DONG'
          AND student_private.is_pilot_member(student_a.id) AND student_private.is_pilot_member(student_b.id)
          AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE
            (b.blocker_id = pairing.student_a_id AND b.blocked_id = pairing.student_b_id) OR
            (b.blocker_id = pairing.student_b_id AND b.blocked_id = pairing.student_a_id))) AS "canMessage",
        (pairing.status = 'DA_HUY'
          AND student_a.account_status = 'HOAT_DONG' AND student_b.account_status = 'HOAT_DONG'
          AND student_private.is_pilot_member(student_a.id)
          AND student_private.is_pilot_member(student_b.id)
          AND student_private.is_profile_published(student_a.id) AND student_private.is_profile_published(student_b.id)
          AND NOT EXISTS (
            SELECT 1 FROM public.blocks AS blocked
            WHERE (blocked.blocker_id = pairing.student_a_id AND blocked.blocked_id = pairing.student_b_id)
               OR (blocked.blocker_id = pairing.student_b_id AND blocked.blocked_id = pairing.student_a_id)
          )) AS "canReconnect",
        EXISTS (
          SELECT 1 FROM public.interactions AS own_like
          WHERE own_like.actor_id = ${studentId}::uuid AND own_like.kind = 'THICH'
            AND own_like.target_id = CASE WHEN pairing.student_a_id = ${studentId}::uuid
              THEN pairing.student_b_id ELSE pairing.student_a_id END
        ) AS "hasLiked",
        EXISTS (
          SELECT 1 FROM public.blocks AS own_block
          WHERE own_block.blocker_id = ${studentId}::uuid
            AND own_block.blocked_id = CASE WHEN pairing.student_a_id = ${studentId}::uuid
              THEN pairing.student_b_id ELSE pairing.student_a_id END
        ) AS "isBlockedByMe"
      FROM public.matches AS pairing
      JOIN public.students AS student_a ON student_a.id = pairing.student_a_id
      JOIN public.students AS student_b ON student_b.id = pairing.student_b_id
      JOIN public.profiles AS profile_a ON profile_a.student_id = pairing.student_a_id
      JOIN public.profiles AS profile_b ON profile_b.student_id = pairing.student_b_id
      JOIN public.conversations AS conversation ON conversation.match_id = pairing.id
      LEFT JOIN public.conversation_reads AS peer_receipt ON peer_receipt.conversation_id = conversation.id
        AND peer_receipt.student_id = CASE WHEN pairing.student_a_id = ${studentId}::uuid
          THEN pairing.student_b_id ELSE pairing.student_a_id END
      WHERE pairing.id IN (${Prisma.join(conversations.map((record) => Prisma.sql`${record.matchId}::uuid`))})
        AND (pairing.student_a_id = ${studentId}::uuid OR pairing.student_b_id = ${studentId}::uuid)
    `);
    return new Map(rows.map(({ matchId, ...relationship }) => [matchId, relationship]));
  }

  async function getUnreadCounts(
    client: Prisma.TransactionClient,
    studentId: string,
    conversations: readonly ConversationRecord[]
  ): Promise<Map<string, number>> {
    if (conversations.length === 0) return new Map();

    const counts = await client.$queryRaw<{ conversationId: string; count: bigint }[]>(Prisma.sql`
      SELECT message.conversation_id AS "conversationId", count(*) AS count
      FROM public.messages AS message
      LEFT JOIN public.conversation_reads AS receipt ON receipt.conversation_id = message.conversation_id
        AND receipt.student_id = ${studentId}::uuid
      WHERE message.conversation_id IN (${Prisma.join(conversations.map(({ id }) => Prisma.sql`${id}::uuid`))})
        AND message.sender_id <> ${studentId}::uuid
        AND message.status = 'DA_GUI'
        AND (receipt.last_read_at IS NULL OR message.sent_at > receipt.last_read_at
          OR (message.sent_at = receipt.last_read_at AND message.id > receipt.last_read_message_id))
      GROUP BY message.conversation_id
    `);
    return new Map(counts.map(({ conversationId, count }) => [conversationId, Number(count)]));
  }

  return {
    async activateConversation(matchId) {
      await client.conversation.upsert({
        where: { matchId },
        create: { matchId },
        update: { status: ConversationStatus.HOAT_DONG },
      });
    },

    async deactivateConversations(matchIds) {
      if (matchIds.length === 0) return;
      await client.conversation.updateMany({
        where: { matchId: { in: [...matchIds] } },
        data: { status: ConversationStatus.KHONG_HOAT_DONG },
      });
    },

    async listConversations(studentId, limit, cursor, hidden = false) {
      return client.$transaction(async (transaction) => {
        const preferences = await transaction.$queryRaw<{ id: string }[]>`
          SELECT conversation_id AS id FROM student_private.conversation_preferences WHERE student_id = ${studentId}::uuid
        `;
        const hiddenIds = preferences.map((row) => row.id);
        const visibilityFingerprint = createHash('sha256')
          .update(JSON.stringify({ hidden, ids: [...hiddenIds].sort() }))
          .digest('hex');
        const access = { match: { is: participantWhere(studentId) }, id: hidden ? { in: hiddenIds } : { notIn: hiddenIds } };
        const position = cursor ? decodeConversationCursor(cursor) : undefined;
        let snapshotAt: Date;

        if (position) {
          if (position.visibilityFingerprint !== visibilityFingerprint) {
            throw new AppError(409, 'Conversation visibility changed; restart pagination.');
          }
          snapshotAt = position.snapshotAt;
          const cursorConversation = await transaction.conversation.findFirst({
            where: { AND: [access, { id: position.id }] },
            select: { updatedAt: true },
          });
          if (!cursorConversation) {
            throw new AppError(422, 'Invalid conversation cursor.');
          }
          if (cursorConversation.updatedAt.getTime() !== position.activityAt.getTime()) {
            throw new AppError(409, 'Conversation list changed; restart pagination.');
          }

          const changedCount = await transaction.conversation.count({
            where: { ...access, updatedAt: { gt: snapshotAt } },
          });
          if (changedCount > 0) {
            throw new AppError(409, 'Conversation list changed; restart pagination.');
          }
        } else {
          const aggregate = await transaction.conversation.aggregate({
            where: access,
            _max: { updatedAt: true },
          });
          snapshotAt = aggregate._max.updatedAt ?? new Date();
        }

        const records = await transaction.conversation.findMany({
          where: {
            AND: [
              access,
              { updatedAt: { lte: snapshotAt } },
              ...(position
                ? [{
                  OR: [
                    { updatedAt: { lt: position.activityAt } },
                    { updatedAt: position.activityAt, id: { lt: position.id } },
                  ],
                }]
                : []),
            ],
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
          select: conversationSelect(studentId),
        });
        const hasMore = records.length > limit;
        const pageRecords = hasMore ? records.slice(0, limit) : records;
        const unreadCounts = await getUnreadCounts(transaction, studentId, pageRecords);
        const relationships = await getRelationships(transaction, studentId, pageRecords);
        const conversations = pageRecords.map((record): ConversationListItem => {
          const otherProfile =
            record.match.studentA.studentId === studentId
              ? record.match.studentB
              : record.match.studentA;
          return {
            id: record.id,
            matchId: record.matchId,
            status: relationships.get(record.matchId)?.canMessage === false ? ConversationStatus.KHONG_HOAT_DONG : record.status,
            ...publicRelationship(relationships.get(record.matchId)),
            participant: toParticipant(otherProfile, otherProfile.studentId === record.match.studentA.studentId
              ? relationships.get(record.matchId)?.publicNameA : relationships.get(record.matchId)?.publicNameB),
            latestMessage: toLatestMessage(record),
            unreadCount: unreadCounts.get(record.id) ?? 0,
            createdAt: record.createdAt,
            activityAt: record.updatedAt,
          };
        });

        const lastRecord = hasMore ? pageRecords.at(-1) : undefined;
        return {
          conversations,
          nextCursor: lastRecord
            ? encodeConversationCursor({
              id: lastRecord.id,
              activityAt: lastRecord.updatedAt,
              snapshotAt,
              visibilityFingerprint,
            })
            : null,
        };
      }, { isolationLevel: 'RepeatableRead' });
    },

    async getConversation(studentId, conversationId) {
      const record = await client.conversation.findFirst({
        where: {
          id: conversationId,
          match: { is: participantWhere(studentId) },
        },
        select: conversationSelect(studentId),
      });
      if (!record) return null;

      const relationships = await getRelationships(client, studentId, [record]);
      const relationship = relationships.get(record.matchId);
      const status = relationship?.canMessage === false ? ConversationStatus.KHONG_HOAT_DONG : record.status;
      const showPeerReceipt = status === ConversationStatus.HOAT_DONG;
      const read = record.reads[0];
      const unreadCounts = await getUnreadCounts(client, studentId, [record]);

      return {
        id: record.id,
        matchId: record.matchId,
        status,
        ...publicRelationship(relationship),
        participants: [
          toParticipant(record.match.studentA, relationship?.publicNameA),
          toParticipant(record.match.studentB, relationship?.publicNameB),
        ],
        lastReadAt: read?.lastReadAt ?? null,
        lastReadMessageId: read?.lastReadMessageId ?? null,
        otherLastReadAt: showPeerReceipt ? relationship?.otherLastReadAt ?? null : null,
        otherLastReadMessageId: showPeerReceipt ? relationship?.otherLastReadMessageId ?? null : null,
        latestMessage: toLatestMessage(record),
        unreadCount: unreadCounts.get(conversationId) ?? 0,
        createdAt: record.createdAt,
        activityAt: record.updatedAt,
      };
    },

    async listMessages(studentId, conversationId, limit, cursor) {
      const conversation = await client.conversation.findFirst({
        where: {
          id: conversationId,
          match: { is: participantWhere(studentId) },
        },
        select: { id: true },
      });
      if (!conversation) return null;

      if (cursor) {
        const cursorMessage = await client.message.findFirst({
          where: { id: cursor, conversationId },
          select: { id: true },
        });
        if (!cursorMessage) {
          throw new AppError(422, 'Invalid message cursor.');
        }
      }

      const records = await client.message.findMany({
        where: { conversationId },
        orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: messageSelect,
      });
      const hasMore = records.length > limit;
      const messages = hasMore ? records.slice(0, limit) : records;
      return {
        messages,
        nextCursor: hasMore ? messages.at(-1)?.id ?? null : null,
      };
    },

    async sendMessage(studentId, conversationId, body) {
      return client.$transaction(async (transaction) => {
        const conversation = await transaction.conversation.findFirst({
          where: {
            id: conversationId,
            match: { is: participantWhere(studentId) },
          },
          select: {
            id: true,
            status: true,
            match: {
              select: {
                status: true,
                studentAId: true,
                studentBId: true,
              },
            },
          },
        });
        if (!conversation) return { kind: 'not-found' };
        if (
          conversation.status !== ConversationStatus.HOAT_DONG ||
          conversation.match.status === MatchStatus.DA_HUY
        ) {
          return { kind: 'inactive' };
        }

        const { studentAId, studentBId } = conversation.match;
        await lockInteractionPair(transaction, studentAId, studentBId);
        const current = await transaction.conversation.findFirst({
          where: { id: conversationId },
          select: {
            status: true,
            match: { select: { status: true } },
            messages: { orderBy: { sentAt: 'desc' }, take: 1, select: { sentAt: true } },
          },
        });
        if (!current || current.status !== ConversationStatus.HOAT_DONG || current.match.status === MatchStatus.DA_HUY) {
          return { kind: 'inactive' };
        }
        const recipientId = studentAId === studentId ? studentBId : studentAId;
        if (
          !(await resolvePilotAccount(studentId, transaction, true)) ||
          !(await resolvePilotAccount(recipientId, transaction, true)) ||
          await findBlockBetween(transaction, studentId, recipientId)
        ) {
          return { kind: 'inactive' };
        }

        const previousMessageAt = current.messages[0]?.sentAt.getTime() ?? 0;
        const sentAt = new Date(Math.max(Date.now(), previousMessageAt + 1));
        const activated = await transaction.conversation.updateMany({
          where: {
            id: conversationId,
            status: ConversationStatus.HOAT_DONG,
          },
          data: { updatedAt: sentAt },
        });
        if (activated.count === 0) return { kind: 'inactive' };

        const message = await transaction.message.create({
          data: { conversationId, senderId: studentId, body, sentAt },
          select: messageSelect,
        });
        return { kind: 'created', message, recipientId };
      });
    },

    async deleteMessage(studentId, conversationId, messageId) {
      return client.$transaction(async (transaction) => {
        const conversation = await transaction.conversation.findFirst({
          where: {
            id: conversationId,
            match: { is: participantWhere(studentId) },
          },
          select: {
            id: true,
            match: {
              select: {
                studentAId: true,
                studentBId: true,
              },
            },
          },
        });
        if (!conversation) return { kind: 'not-found' };

        const { studentAId, studentBId } = conversation.match;
        await lockInteractionPair(transaction, studentAId, studentBId);
        const current = await transaction.conversation.findFirst({
          where: { id: conversationId },
          select: { status: true, match: { select: { status: true } } },
        });
        if (
          !current || current.status !== ConversationStatus.HOAT_DONG || current.match.status === MatchStatus.DA_HUY ||
          await findBlockBetween(transaction, studentAId, studentBId) ||
          !(await resolvePilotAccount(studentId, transaction, true)) ||
          !(await resolvePilotAccount(studentAId === studentId ? studentBId : studentAId, transaction, true))
        ) {
          return { kind: 'inactive' };
        }

        const message = await transaction.message.findFirst({
          where: { id: messageId, conversationId },
          select: messageSelect,
        });
        if (!message) return { kind: 'not-found' };
        if (message.senderId !== studentId) return { kind: 'forbidden' };
        if (message.status === MessageStatus.DA_XOA) {
          return { kind: 'already-deleted', message };
        }

        const deletedAt = new Date();
        const result = await transaction.message.updateMany({
          where: { id: messageId, conversationId, senderId: studentId, status: MessageStatus.DA_GUI },
          data: { status: MessageStatus.DA_XOA, body: null, deletedAt },
        });
        if (result.count === 0) {
          const currentMessage = await transaction.message.findFirst({
            where: { id: messageId, conversationId, senderId: studentId },
            select: messageSelect,
          });
          if (!currentMessage) return { kind: 'not-found' };
          if (currentMessage.status === MessageStatus.DA_XOA) {
            return { kind: 'already-deleted', message: currentMessage };
          }
          return { kind: 'not-found' };
        }

        await transaction.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: deletedAt },
        });

        return {
          kind: 'deleted',
          message: { ...message, body: null, status: MessageStatus.DA_XOA, deletedAt },
          recipientId:
            conversation.match.studentAId === studentId
              ? conversation.match.studentBId
              : conversation.match.studentAId,
        };
      });
    },

    async markRead(studentId, conversationId, messageId) {
      return client.$transaction(async (transaction) => {
        const conversation = await transaction.conversation.findFirst({
          where: {
            id: conversationId,
            match: { is: participantWhere(studentId) },
          },
          select: {
            id: true,
            match: {
              select: {
                studentAId: true,
                studentBId: true,
              },
            },
          },
        });
        if (!conversation) return null;

        const { studentAId, studentBId } = conversation.match;
        const recipientId = studentAId === studentId ? studentBId : studentAId;
        await lockInteractionPair(transaction, studentAId, studentBId);

        const [marker] = await transaction.$queryRaw<(Pick<ReadMarker, 'lastReadAt' | 'lastReadMessageId'> & { advanced: boolean })[]>`
          WITH target AS (
            SELECT id, conversation_id, sent_at FROM public.messages
            WHERE id = ${messageId}::uuid AND conversation_id = ${conversationId}::uuid
              AND sender_id = ${recipientId}::uuid
          ), advanced AS (
            INSERT INTO public.conversation_reads AS receipt (conversation_id, student_id, last_read_at, last_read_message_id)
            SELECT conversation_id, ${studentId}::uuid, sent_at, id FROM target
            ON CONFLICT (conversation_id, student_id) DO UPDATE
            SET last_read_at = excluded.last_read_at, last_read_message_id = excluded.last_read_message_id
            WHERE receipt.last_read_at < excluded.last_read_at
              OR (receipt.last_read_at = excluded.last_read_at AND receipt.last_read_message_id < excluded.last_read_message_id)
            RETURNING last_read_at, last_read_message_id
          )
          SELECT last_read_at AS "lastReadAt", last_read_message_id AS "lastReadMessageId", true AS advanced
          FROM advanced
          UNION ALL
          SELECT receipt.last_read_at, receipt.last_read_message_id, false
          FROM public.conversation_reads AS receipt
          JOIN target ON target.conversation_id = receipt.conversation_id
          WHERE receipt.student_id = ${studentId}::uuid AND NOT EXISTS (SELECT 1 FROM advanced)
        `;
        if (!marker) throw new AppError(422, 'Read marker must reference an incoming message in this conversation.');

        const current = await transaction.conversation.findFirst({
          where: { id: conversationId },
          select: { status: true, match: { select: { status: true } } },
        });
        const canNotify = marker.advanced && current?.status === ConversationStatus.HOAT_DONG &&
          current.match.status !== MatchStatus.DA_HUY &&
          !(await findBlockBetween(transaction, studentId, recipientId)) &&
          Boolean(await resolvePilotAccount(recipientId, transaction, true));

        return {
          conversationId,
          studentId,
          lastReadAt: marker.lastReadAt,
          lastReadMessageId: marker.lastReadMessageId,
          recipientId: canNotify ? recipientId : null,
        };
      });
    },
  };
}

export const chatRepository = createChatRepository();

export async function setConversationHidden(studentId: string, conversationId: string, hidden: boolean, client: PrismaClient = prisma): Promise<void> {
  await client.$transaction(async (tx) => {
    const record = await tx.conversation.findFirst({
      where: { id: conversationId, match: { is: participantWhere(studentId) } },
      select: { match: { select: { studentAId: true, studentBId: true } } },
    });
    if (!record) throw new AppError(404, 'Conversation not found.');
    await lockInteractionPair(tx, record.match.studentAId, record.match.studentBId);
    if (hidden) {
      await tx.$executeRaw`INSERT INTO student_private.conversation_preferences (student_id, conversation_id)
        VALUES (${studentId}::uuid, ${conversationId}::uuid) ON CONFLICT DO NOTHING`;
    } else {
      await tx.$executeRaw`DELETE FROM student_private.conversation_preferences
        WHERE student_id = ${studentId}::uuid AND conversation_id = ${conversationId}::uuid`;
    }
  });
}
