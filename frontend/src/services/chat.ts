import type { DemoState } from "./models";

const MAX_MESSAGE_CHARACTERS = 1000;

export function validateMessageBody(text: string): string {
  const body = text.trim();
  if (!body || Array.from(body).length > MAX_MESSAGE_CHARACTERS)
    throw new Error("Tin nhắn cần từ 1 đến 1.000 ký tự.");
  return body;
}

export function sendMessage(
  state: DemoState,
  conversationId: string,
  text: string,
): DemoState {
  const conversation = state.conversations.find(
    (item) => item.id === conversationId,
  );
  if (
    !conversation?.active ||
    state.interactions[conversation.participantId] === "CHAN"
  )
    throw new Error(
      "Hội thoại không còn hoạt động. Bạn không thể gửi tin nhắn.",
    );
  const body = validateMessageBody(text);
  const message = {
    id: crypto.randomUUID(),
    senderId: state.profile.id,
    body,
    sentAt: new Date().toISOString(),
  };
  return {
    ...state,
    conversations: state.conversations.map((item) =>
      item.id === conversationId
        ? { ...item, hidden: false, messages: [...item.messages, message] }
        : item,
    ),
  };
}
export function markConversationRead(
  state: DemoState,
  conversationId: string,
  messageId: string,
): DemoState {
  const conversation = state.conversations.find(
    (item) => item.id === conversationId,
  );
  if (!conversation?.unreadCount) return state;
  const index = conversation.messages.findIndex(
    (item) => item.id === messageId && item.senderId !== state.profile.id,
  );
  if (index < 0) return state;
  const remaining = conversation.messages
    .slice(index + 1)
    .filter(
      (item) => item.senderId !== state.profile.id && item.body !== null,
    ).length;
  const unreadCount = Math.min(conversation.unreadCount, remaining);
  if (unreadCount === conversation.unreadCount) return state;
  return {
    ...state,
    conversations: state.conversations.map((item) =>
      item.id === conversationId ? { ...item, unreadCount } : item,
    ),
  };
}

export function recallMessage(
  state: DemoState,
  conversationId: string,
  messageId: string,
): DemoState {
  const conversation = state.conversations.find(
    (item) => item.id === conversationId,
  );
  if (
    !conversation?.active ||
    state.interactions[conversation.participantId] === "CHAN"
  )
    return state;
  return {
    ...state,
    conversations: state.conversations.map((item) =>
      item.id === conversationId
        ? {
            ...item,
            messages: item.messages.map((message) =>
              message.id === messageId && message.senderId === state.profile.id
                ? { ...message, body: null }
                : message,
            ),
          }
        : item,
    ),
  };
}

export function setConversationHidden(
  state: DemoState,
  conversationId: string,
  hidden: boolean,
): DemoState {
  return {
    ...state,
    conversations: state.conversations.map((item) =>
      item.id === conversationId ? { ...item, hidden } : item,
    ),
  };
}

export function openNotification(
  state: DemoState,
  id: string,
): { state: DemoState; conversationId?: string } {
  const notification = state.notifications.find((item) => item.id === id);
  if (!notification) return { state };
  return {
    state: {
      ...state,
      notifications: state.notifications.map((item) =>
        item.id === id
          ? { ...item, readAt: item.readAt || new Date().toISOString() }
          : item,
      ),
    },
    conversationId: notification.conversationId,
  };
}
export function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
export function dateLabel(iso: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}
