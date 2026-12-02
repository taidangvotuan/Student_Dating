import { candidates, INTEREST_FILTER_GROUPS } from "../mocks/data";
import { ageAt, type Conversation, type DemoState } from "./models";

export function formatRoundedDistance(distanceKm: number): string {
  if (distanceKm <= 5) return "Dưới 5 km";
  if (distanceKm <= 10) return "Dưới 10 km";
  return "Dưới 20 km";
}

function matchesInterestGroup(
  candidateInterests: readonly string[],
  selectedGroup: string,
): boolean {
  const group = INTEREST_FILTER_GROUPS.find(
    (item) => item.label === selectedGroup,
  );
  if (group) {
    return candidateInterests.some(
      (tag) => tag === group.label || group.tags.includes(tag),
    );
  }
  return candidateInterests.includes(selectedGroup);
}

export function discover(state: DemoState) {
  const p = state.profile.preferences;
  const maxDistance = p.maxDistanceKm;
  const preferredInterests = p.preferredInterests ?? [];
  return candidates.filter(
    (item) =>
      !state.interactions[item.id] &&
      ageAt(item.birthDate) >= p.minAge &&
      ageAt(item.birthDate) <= p.maxAge &&
      (!p.preferredGender || item.gender === p.preferredGender) &&
      (!p.preferredFaculty || item.faculty === p.preferredFaculty) &&
      (!p.preferredCohort || item.cohort === p.preferredCohort) &&
      (maxDistance === undefined || item.distanceKm <= maxDistance) &&
      (preferredInterests.length === 0 ||
        preferredInterests.some((group) =>
          matchesInterestGroup(item.interests, group),
        )) &&
      (!p.verifiedOnly || item.verified),
  );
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
    next.conversations = state.conversations.map((item) =>
      item.participantId === targetId
        ? { ...item, active: false, disabledReason: "blocked" }
        : item,
    );
  }
  if (
    kind === "THICH" &&
    person.likedMe &&
    !state.conversations.some((item) => item.participantId === targetId)
  ) {
    const now = new Date().toISOString();
    const match: Conversation = {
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
    next.conversations = [match, ...state.conversations];
    next.notifications = [
      {
        id: `notification-${targetId}`,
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

export function undoInteraction(state: DemoState, targetId: string): DemoState {
  if (state.interactions[targetId] !== "BO_QUA") return state;
  const remaining = { ...state.interactions };
  delete remaining[targetId];
  return {
    ...state,
    interactions: remaining,
  };
}
