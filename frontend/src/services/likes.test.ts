import { expect, it } from "vitest";
import { createInitialState } from "../mocks/data";
import { interact, unmatch } from "./discovery";
import { likedProfiles } from "./likes";

it("starts empty without revealing incoming likes", () => {
  expect(likedProfiles(createInitialState())).toEqual([]);
});

it("includes only outgoing likes to known profiles", () => {
  const state = createInitialState();
  state.interactions = {
    linh: "THICH",
    an: "BO_QUA",
    nam: "CHAN",
    unknown: "THICH",
  };
  expect(likedProfiles(state).map(({ person }) => person.id)).toEqual(["linh"]);
  expect(likedProfiles(state)[0].conversationId).toBeUndefined();
});

it("links mutual likes to active conversations and removes blocked likes", () => {
  const state = interact(createInitialState(), "an", "THICH").state;
  expect(likedProfiles(state)[0].conversationId).toBe("conversation-an");
  expect(likedProfiles(interact(state, "an", "CHAN").state)).toEqual([]);
});

it("uses current interactions and does not link an inactive conversation", () => {
  const matched = interact(createInitialState(), "an", "THICH").state;
  const ended = unmatch(matched, "conversation-an");
  expect(likedProfiles(ended)).toEqual([]);
  const likedAgain = interact(ended, "an", "THICH").state;
  expect(likedProfiles(likedAgain).map(({ person }) => person.id)).toEqual([
    "an",
  ]);
  expect(likedProfiles(likedAgain)[0].conversationId).toBeUndefined();
});
