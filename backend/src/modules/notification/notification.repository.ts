import {
  NotificationStatus,
  NotificationType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { getPublicProfile } from "../../shared/profiles/public-profile.js";
import { prisma as defaultPrisma } from "../../database/prisma.js";
import {
  announceHeldLikes,
  pendingLikeSenders,
} from "../interaction/incoming-like-notices.js";
import type { CreateNotificationInput } from "./notification.types.js";

const recipientInclude = {
  notification: {
    include: {
      actor: {
        include: {
          profile: {
            select: {
              fullName: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.NotificationRecipientInclude;

export type NotificationRecipientWithEvent =
  Prisma.NotificationRecipientGetPayload<{
    include: typeof recipientInclude;
  }> & {
    /** Set on listed DUOC_THICH notices: the like still waits for an answer. */
    readonly canRespond?: boolean;
  };

export interface NotificationRepository {
  createNotification(input: CreateNotificationInput): Promise<string>;
  listNotifications(
    studentId: string,
    limit: number,
    cursor?: string,
    status?: NotificationStatus,
  ): Promise<{
    items: readonly NotificationRecipientWithEvent[];
    nextCursor?: string;
  }>;
  getUnreadCount(studentId: string): Promise<number>;
  markAsRead(
    studentId: string,
    receiptId: string,
  ): Promise<NotificationRecipientWithEvent | null>;
  markAllAsRead(studentId: string): Promise<number>;
  deleteNotification(studentId: string, receiptId: string): Promise<boolean>;
  /** Announces likes held back until their sender's profile was published. */
  announceHeldLikes(studentId: string): Promise<number>;
}

export function createNotificationRepository(
  db: Prisma.TransactionClient | PrismaClient = defaultPrisma,
): NotificationRepository {
  async function projectActor(
    record: NotificationRecipientWithEvent,
  ): Promise<NotificationRecipientWithEvent> {
    if (!record.notification.actorId || !record.notification.actor)
      return record;
    const profile = await getPublicProfile(record.notification.actorId, db);
    return {
      ...record,
      notification: {
        ...record.notification,
        actor: {
          ...record.notification.actor,
          profile: { fullName: profile?.fullName ?? "Sinh viên" },
        },
      },
    };
  }

  async function createNotification(
    input: CreateNotificationInput,
  ): Promise<string> {
    if (input.recipientIds.length === 0) {
      throw new Error(
        "At least one recipient is required to create a notification.",
      );
    }

    const notification = await db.notification.create({
      data: {
        type: input.type,
        actorId: input.actorId,
        matchId: input.matchId,
        conversationId: input.conversationId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
        recipients: {
          create: input.recipientIds.map((recipientId) => ({
            recipientId,
            status: NotificationStatus.CHUA_DOC,
          })),
        },
      },
    });

    return notification.id;
  }

  async function listNotifications(
    studentId: string,
    limit: number,
    cursor?: string,
    status?: NotificationStatus,
  ) {
    const where: Prisma.NotificationRecipientWhereInput = {
      recipientId: studentId,
      ...(status ? { status } : {}),
    };

    const records = await db.notificationRecipient.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: recipientInclude,
    });

    const hasMore = records.length > limit;
    const items = hasMore ? records.slice(0, limit) : records;
    const nextCursor = hasMore ? items[items.length - 1].id : undefined;
    const likeSenders = items.flatMap((item) =>
      item.notification.type === NotificationType.DUOC_THICH &&
      item.notification.actorId
        ? [item.notification.actorId]
        : [],
    );
    const pending = await pendingLikeSenders(studentId, likeSenders, db);
    const projected = await Promise.all(items.map(projectActor));

    return {
      items: projected.map((item) =>
        item.notification.type === NotificationType.DUOC_THICH
          ? {
              ...item,
              canRespond: pending.has(
                item.notification.actorId?.toLowerCase() ?? "",
              ),
            }
          : item,
      ),
      nextCursor,
    };
  }

  async function getUnreadCount(studentId: string): Promise<number> {
    return db.notificationRecipient.count({
      where: {
        recipientId: studentId,
        status: NotificationStatus.CHUA_DOC,
      },
    });
  }

  async function markAsRead(
    studentId: string,
    receiptId: string,
  ): Promise<NotificationRecipientWithEvent | null> {
    const now = new Date();
    const updateResult = await db.notificationRecipient.updateMany({
      where: {
        id: receiptId,
        recipientId: studentId,
      },
      data: {
        status: NotificationStatus.DA_DOC,
        readAt: now,
      },
    });

    if (updateResult.count === 0) {
      return null;
    }

    const record = await db.notificationRecipient.findUnique({
      where: { id: receiptId },
      include: recipientInclude,
    });
    return record ? projectActor(record) : null;
  }

  async function markAllAsRead(studentId: string): Promise<number> {
    const result = await db.notificationRecipient.updateMany({
      where: {
        recipientId: studentId,
        status: NotificationStatus.CHUA_DOC,
      },
      data: {
        status: NotificationStatus.DA_DOC,
        readAt: new Date(),
      },
    });

    return result.count;
  }

  async function deleteNotification(
    studentId: string,
    receiptId: string,
  ): Promise<boolean> {
    const result = await db.notificationRecipient.deleteMany({
      where: {
        id: receiptId,
        recipientId: studentId,
      },
    });

    return result.count > 0;
  }

  return {
    createNotification,
    listNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    announceHeldLikes: (studentId) => announceHeldLikes(studentId, db),
  };
}

export const notificationRepository = createNotificationRepository();
