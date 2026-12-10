import { expect, it } from "vitest";
import { createInitialState } from "../mocks/data";
import { interact } from "./discovery";
import { stateSchema } from "./models";
import {
  markConversationRead,
  openNotification,
  recallMessage,
  sendMessage,
  setConversationHidden,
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
it("accepts 1,000 characters in new messages and keeps longer saved messages readable", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const thread = state.conversations[0];
  thread.messages[0].body = "x".repeat(2000);
  const loaded = stateSchema.parse(state);
  expect(loaded.conversations[0].messages[0].body).toHaveLength(2000);

  const text = "😀".repeat(1000);
  const sent = sendMessage(loaded, thread.id, ` ${text} `);
  expect(sent.conversations[0].messages.at(-1)?.body).toBe(text);
  expect(() => sendMessage(loaded, thread.id, `${text}x`)).toThrow("1.000");
});
it("opening chat clears message unread count independently of notification read state", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const read = markConversationRead(state, "conversation-an", "hello-an");
  expect(read.conversations[0].unreadCount).toBe(0);
  expect(read.notifications[0].readAt).toBeNull();
});
it("preserves an incoming message sent after the displayed one as unread", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const thread = state.conversations[0];
  thread.messages.push({ ...thread.messages[0], id: "later", body: "Mới" });
  thread.unreadCount = 2;
  expect(
    markConversationRead(state, thread.id, "hello-an").conversations[0]
      .unreadCount,
  ).toBe(1);
  expect(
    markConversationRead(state, thread.id, "later").conversations[0]
      .unreadCount,
  ).toBe(0);
});
it("recalls only the sender's message and retains it after hide and restore", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  const sent = sendMessage(state, "conversation-an", "Xin chào!");
  const thread = sent.conversations[0];
  const message = thread.messages[1];
  expect(
    recallMessage(sent, thread.id, "hello-an").conversations[0].messages[0],
  ).toEqual(thread.messages[0]);
  const recalled = recallMessage(sent, thread.id, message.id);
  const hidden = setConversationHidden(recalled, thread.id, true);
  expect(hidden.conversations[0].hidden).toBe(true);
  const restored = setConversationHidden(hidden, thread.id, false);
  expect(restored.conversations[0]).toMatchObject({
    hidden: false,
    messages: [thread.messages[0], { ...message, body: null }],
  });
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
