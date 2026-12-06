import { candidates } from "../mocks/data";
import type { DemoState } from "./models";

export function likedProfiles(state: DemoState) {
  return candidates
    .filter((person) => state.interactions[person.id] === "THICH")
    .map((person) => ({
      person,
      conversationId: state.conversations.find(
        (conversation) =>
          conversation.participantId === person.id && conversation.active,
      )?.id,
    }));
}
