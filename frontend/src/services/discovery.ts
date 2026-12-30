import { candidates } from "../mocks/data";
import { ageAt, type Conversation, type DemoState } from "./models";

export function discover(state: DemoState) {
  const p = state.profile.preferences;
  const interests = new Set(state.profile.interests);
  return candidates
    .filter(
      (item) =>
        !state.interactions[item.id] &&
        ageAt(item.birthDate) >= p.minAge &&
        ageAt(item.birthDate) <= p.maxAge &&
        (!p.preferredGender || item.gender === p.preferredGender) &&
        (!p.preferredFaculty || item.faculty === p.preferredFaculty) &&
        (!p.preferredCohort || item.cohort === p.preferredCohort) &&
        (!p.verifiedOnly || item.verified),
    )
    .map((item) => ({
      item,
      sharedCount: new Set(item.interests.filter((tag) => interests.has(tag)))
        .size,
    }))
    .sort((a, b) => b.sharedCount - a.sharedCount)
    .map(({ item }) => item);
}

// Demo adapter only. Real likes return an acknowledgement; matching arrives later
// through matching.match.created, followed by refreshing GET /api/chat.
export function interact(
  state: DemoState,
  targetId: string,
  kind: "THICH" | "BO_QUA" | "CHAN",
): { state: DemoState; match?: Conversation } {
  const person = candidates.find((item) => item.id === targetId);
  if (!person || state.interactions[targetId] === "CHAN") return { state };
  const next: DemoState = {
    ...state,
    interactions: { ...state.interactions, [targetId]: kind },
  };
  if (kind === "CHAN") {
    next.peerLikes = { ...state.peerLikes, [targetId]: false };
    next.conversations = state.conversations.map((item) =>
      item.participantId === targetId ? { ...item, active: false } : item,
    );
  }
  const existing = state.conversations.find(
    (item) => item.participantId === targetId,
  );
  // Seeded likes apply only to the first connection, never to a closed chat.
  const peerLiked = state.peerLikes[targetId] ?? (!existing && person.likedMe);
  if (kind === "THICH" && peerLiked && !existing?.active) {
    const now = new Date().toISOString();
    const match: Conversation = existing
      ? { ...existing, active: true, hidden: false }
      : {
          id: `conversation-${targetId}`,
          matchId: `match-${targetId}`,
          participantId: targetId,
          active: true,
          unreadCount: 1,
          messages: [
            {
              id: `hello-${targetId}`,
              senderId: targetId,
              body: `Chào bạn! Rất vui vì chúng mình đã kết nối. Bạn có thích đi cà phê cuối tuần không?`,
              sentAt: now,
            },
          ],
        };
    next.peerLikes = { ...state.peerLikes, [targetId]: true };
    next.conversations = existing
      ? state.conversations.map((item) => (item.id === match.id ? match : item))
      : [match, ...state.conversations];
    next.notifications = [
      {
        id: existing ? crypto.randomUUID() : `notification-${targetId}`,
        actorId: targetId,
        matchId: match.matchId,
        conversationId: match.id,
        readAt: null,
        createdAt: now,
      },
      ...state.notifications,
    ];
    return { state: next, match };
  }
  return { state: next };
}

export function unmatch(state: DemoState, conversationId: string): DemoState {
  const conversation = state.conversations.find(
    (item) => item.id === conversationId,
  );
  if (!conversation?.active) return state;
  const interactions = { ...state.interactions };
  if (interactions[conversation.participantId] !== "CHAN")
    delete interactions[conversation.participantId];
  return {
    ...state,
    interactions,
    peerLikes: { ...state.peerLikes, [conversation.participantId]: false },
    conversations: state.conversations.map((item) =>
      item.id === conversationId ? { ...item, active: false } : item,
    ),
  };
}

export function unblock(state: DemoState, targetId: string): DemoState {
  if (state.interactions[targetId] !== "CHAN") return state;
  const interactions = { ...state.interactions };
  delete interactions[targetId];
  return {
    ...state,
    interactions,
    peerLikes: { ...state.peerLikes, [targetId]: false },
  };
}

// Demo input from the other participant; never inferred from our reconnect click.
export function receiveLike(
  state: DemoState,
  targetId: string,
): {
  state: DemoState;
  match?: Conversation;
} {
  if (
    !candidates.some((item) => item.id === targetId) ||
    state.interactions[targetId] === "CHAN"
  )
    return { state };
  const next = {
    ...state,
    peerLikes: { ...state.peerLikes, [targetId]: true },
  };
  return state.interactions[targetId] === "THICH"
    ? interact(next, targetId, "THICH")
    : { state: next };
}
