import { describe, expect, it, vi } from "vitest";
import { notificationsResponse } from "./api";
import {
  notificationDestination,
  RECEIVED_LIKES_PATH,
  type NotificationItem,
} from "./notification-actions";

function item(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: "receipt",
    title: "Thông báo",
    body: "Nội dung",
    status: "CHUA_DOC",
    createdAt: "2026-12-16T00:00:00.000Z",
    references: {},
    ...overrides,
  };
}

describe("notificationDestination", () => {
  it("opens the incoming likes tab for a liked-you notification without loading chats", async () => {
    const request = vi.fn();
    const destination = await notificationDestination(
      request,
      item({ type: "DUOC_THICH", references: { actorId: "liker" } }),
      [],
    );
    expect(destination).toBe(RECEIVED_LIKES_PATH);
    expect(destination).toBe("/likes?tab=received");
    expect(request).not.toHaveBeenCalled();
  });

  it("still opens the conversation for a message notification", async () => {
    const destination = await notificationDestination(
      vi.fn(),
      item({ type: "TIN_NHAN_MOI", references: { conversationId: "chat-1" } }),
      [],
    );
    expect(destination).toBe("/chat/chat-1");
  });

  it("accepts inbox items with a type and actor reference", () => {
    const parsed = notificationsResponse.parse({
      status: "success",
      data: {
        items: [
          item({ type: "DUOC_THICH", references: { actorId: "liker" } }),
        ],
        unreadCount: 1,
      },
    });
    expect(parsed.items[0]).toMatchObject({
      type: "DUOC_THICH",
      references: { actorId: "liker" },
    });
  });
});
