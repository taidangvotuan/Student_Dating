import type { z } from "zod";
import {
  conversationsResponse,
  notificationsResponse,
  type Conversation,
} from "./api";
import type { usePilot } from "./PilotProvider";

export type NotificationItem = z.infer<
  typeof notificationsResponse
>["items"][number];

/** Where a "someone liked you" notification leads: the incoming likes tab. */
export const RECEIVED_LIKES_PATH = "/likes?tab=received";

export async function notificationDestination(
  request: ReturnType<typeof usePilot>["request"],
  item: NotificationItem,
  conversations: Conversation[],
): Promise<string | undefined> {
  if (item.type === "DUOC_THICH") return RECEIVED_LIKES_PATH;
  const { conversationId, matchId } = item.references;
  let destination =
    conversationId ||
    conversations.find((chat) => chat.matchId === matchId)?.id;
  if (!destination && matchId) {
    let cursor: string | null = null;
    const visited = new Set<string>();
    do {
      const latest: z.infer<typeof conversationsResponse> = await request(
        `/chat?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        conversationsResponse,
      );
      destination = latest.conversations.find(
        (chat) => chat.matchId === matchId,
      )?.id;
      cursor = latest.nextCursor;
      if (cursor && visited.has(cursor)) break;
      if (cursor) visited.add(cursor);
    } while (!destination && cursor);
  }
  return destination ? `/chat/${destination}` : matchId ? "/chat" : undefined;
}
