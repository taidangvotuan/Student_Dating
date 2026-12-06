import { expect, it } from "vitest";
import { createInitialState } from "../mocks/data";
import { interact } from "./discovery";
import {
  deleteConversation,
  markConversationRead,
  openNotification,
  sendMessage,
  submitViolationReport,
  unmatchConversation,
} from "./chat";

it("sends a trimmed message only to the selected active conversation", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const result = sendMessage(state, "conversation-an", "  Xin chào An!  ");
  expect(result.conversations[0].messages.at(-1)?.body).toBe("Xin chào An!");
  expect(result.conversations[0].messages.at(-1)?.senderId).toBe(
    state.profile.id,
  );
  expect(() => sendMessage(state, "missing", "hello")).toThrow();
  expect(() => sendMessage(state, "conversation-an", "  ")).toThrow();
  expect(() =>
    sendMessage(
      interact(state, "an", "CHAN").state,
      "conversation-an",
      "hello",
    ),
  ).toThrow();
});
it("opening chat clears message unread count independently of notification read state", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const read = markConversationRead(state, "conversation-an");
  expect(read.conversations[0].unreadCount).toBe(0);
  expect(read.notifications[0].readAt).toBeNull();
});
it("opens notification to its exact conversation and marks only that notification read", () => {
  const state = interact(
    interact(createInitialState(), "an", "THICH").state,
    "mai",
    "THICH",
  ).state;
  const result = openNotification(state, "notification-an");
  expect(result.conversationId).toBe("conversation-an");
  expect(
    result.state.notifications.find((item) => item.id === "notification-an")
      ?.readAt,
  ).toBeTruthy();
  expect(
    result.state.notifications.find((item) => item.id === "notification-mai")
      ?.readAt,
  ).toBeNull();
});
it("unmatches, deletes conversations, and records violation reports with optional block", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const unmatched = unmatchConversation(state, "conversation-an");
  expect(unmatched.conversations[0].active).toBe(false);
  expect(unmatched.conversations[0].disabledReason).toBe("unmatched");

  const reported = submitViolationReport(state, {
    targetId: "an",
    conversationId: "conversation-an",
    context: "message",
    reason: "Tin nhắn xúc phạm",
    details: "Nội dung không phù hợp",
    alsoBlocked: true,
  });
  expect(reported.reports).toHaveLength(1);
  expect(reported.reports?.[0].reason).toBe("Tin nhắn xúc phạm");
  expect(reported.interactions.an).toBe("CHAN");
  expect(reported.conversations[0].disabledReason).toBe("blocked");

  const deleted = deleteConversation(reported, "conversation-an");
  expect(deleted.conversations).toHaveLength(0);
});
