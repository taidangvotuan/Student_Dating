import { expect, it } from "vitest";
import { candidates, createInitialState } from "../mocks/data";
import { discover, interact, receiveLike, unblock, unmatch } from "./discovery";
import { sendMessage } from "./chat";

it("advances after a one-sided like without creating a match", () => {
  const result = interact(createInitialState(), "linh", "THICH");
  expect(result.state.conversations).toHaveLength(0);
  expect(discover(result.state)[0].id).toBe("an");
  expect(result.match).toBeUndefined();
});
it("creates exactly one conversation and deep-linked notification on mutual like", () => {
  const result = interact(createInitialState(), "an", "THICH");
  expect(result.match?.participantId).toBe("an");
  expect(result.state.notifications[0].conversationId).toBe(result.match?.id);
  expect(
    interact(result.state, "an", "THICH").state.conversations,
  ).toHaveLength(1);
});
it("filters age, gender, faculty and verification and excludes interacted profiles", () => {
  const state = createInitialState();
  state.profile.preferences = {
    minAge: 18,
    maxAge: 100,
    preferredGender: "Nữ",
    preferredFaculty: "Thiết kế",
    verifiedOnly: true,
  };
  expect(discover(state).map((item) => item.id)).toEqual(["an"]);
  state.profile.preferences.preferredCohort = "2022";
  expect(discover(state)).toEqual([]);
  state.profile.preferences.preferredCohort = "2023";
  expect(discover(state).map((item) => item.id)).toEqual(["an"]);
  expect(discover(interact(state, "an", "BO_QUA").state)).toEqual([]);
});
it("ranks eligible profiles by shared interests and keeps a stable order for ties", () => {
  const state = createInitialState();
  state.profile.interests = ["Du lịch", "Nấu ăn", "Điện ảnh"];

  expect(discover(state).map((item) => item.id)).toEqual([
    "mai",
    "linh",
    "an",
    "nam",
  ]);

  state.profile.preferences.verifiedOnly = true;
  expect(discover(state).map((item) => item.id)).toEqual(["linh", "an", "nam"]);
});
it("keeps blocked profiles excluded and deactivates a matched conversation", () => {
  const matched = interact(createInitialState(), "an", "THICH").state;
  const blocked = interact(matched, "an", "CHAN").state;
  expect(blocked.conversations[0].active).toBe(false);
  expect(discover(blocked).some((item) => item.id === "an")).toBe(false);
  expect(interact(blocked, "an", "THICH").state).toEqual(blocked);
  expect(candidates).toHaveLength(4);
});

it("invalidates both old likes and keeps history read-only until both fresh likes arrive", () => {
  const matched = interact(createInitialState(), "an", "THICH").state;
  const original = matched.conversations[0];
  const ended = unmatch(matched, original.id);
  expect(ended.interactions.an).toBeUndefined();
  expect(ended.peerLikes.an).toBe(false);
  expect(ended.conversations[0].messages).toEqual(original.messages);
  expect(() => sendMessage(ended, original.id, "Hello")).toThrow();

  const pending = interact(ended, "an", "THICH");
  expect(pending.match).toBeUndefined();
  expect(pending.state.conversations[0].active).toBe(false);
  expect(pending.state.notifications).toEqual(matched.notifications);
  expect(interact(pending.state, "an", "THICH").state).toEqual(pending.state);
  // A repeated unmatch must not reset an already pending reconnection.
  expect(unmatch(pending.state, original.id)).toEqual(pending.state);

  const restored = receiveLike(pending.state, "an");
  expect(restored.match?.id).toBe(original.id);
  expect(restored.match?.matchId).toBe(original.matchId);
  expect(restored.match?.messages).toEqual(original.messages);
  expect(restored.state.conversations).toHaveLength(1);
  expect(restored.state.notifications).toHaveLength(2);
  expect(
    new Set(restored.state.notifications.map((item) => item.id)).size,
  ).toBe(2);
  expect(receiveLike(restored.state, "an").state.notifications).toHaveLength(2);
  expect(() =>
    sendMessage(restored.state, original.id, "Hello again"),
  ).not.toThrow();
});

it("also requires the viewer's fresh like when the peer reconnects first", () => {
  const matched = interact(createInitialState(), "an", "THICH").state;
  const ended = unmatch(matched, "conversation-an");
  const incoming = receiveLike(ended, "an");
  expect(incoming.match).toBeUndefined();
  expect(incoming.state.conversations[0].active).toBe(false);
  expect(incoming.state.notifications).toEqual(matched.notifications);
  expect(interact(incoming.state, "an", "THICH").match?.active).toBe(true);
});

it("blocks pending reconnects and never restores likes or chat when unblocked", () => {
  const matched = interact(createInitialState(), "an", "THICH").state;
  const ended = unmatch(matched, "conversation-an");
  const pending = interact(ended, "an", "THICH").state;
  const blocked = interact(pending, "an", "CHAN").state;
  expect(receiveLike(blocked, "an").state).toEqual(blocked);
  expect(interact(blocked, "an", "THICH").state).toEqual(blocked);
  const unblocked = unblock(blocked, "an");
  expect(unblocked.interactions.an).toBeUndefined();
  expect(unblocked.peerLikes.an).toBe(false);
  expect(unblocked.conversations[0].active).toBe(false);
  expect(unblocked.conversations[0].messages).toEqual(
    matched.conversations[0].messages,
  );
  expect(unblock(unblocked, "an")).toEqual(unblocked);
  expect(interact(unblocked, "an", "THICH").match).toBeUndefined();
});
