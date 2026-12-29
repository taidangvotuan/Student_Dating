import { describe, expect, it } from "vitest";
import {
  notificationsResponse,
  reportsResponse,
  conversationSchema,
  candidateSchema,
  profileResponse,
} from "./api";

describe("pilot API compatibility", () => {
  it("keeps the approved and proposed names separate", () => {
    const profile = profileResponse.parse({
      status: "success",
      data: {
        fullName: "Private identity",
        displayName: "Published name",
        birthDate: "2000-01-01",
        visibility: "CON_HOAT_DONG",
        profileInterests: [],
        approvedRevision: {
          id: "approved",
          version: 1,
          displayName: "Published name",
          avatarAssetId: null,
          status: "APPROVED",
        },
        pendingRevision: {
          id: "pending",
          version: 2,
          displayName: "Draft name",
          avatarAssetId: null,
          status: "PENDING",
        },
      },
    });
    expect(profile.approvedRevision?.displayName).toBe(profile.displayName);
    expect(profile.pendingRevision?.displayName).toBe("Draft name");
  });
  it("renders terminal notification and report pages when the server omits the cursor", () => {
    const notifications = notificationsResponse.parse({
      status: "success",
      data: {
        items: [
          {
            id: "receipt",
            title: "Tương hợp mới!",
            body: "Bạn có kết nối mới",
            status: "CHUA_DOC",
            createdAt: "2026-12-03T00:00:00Z",
            references: { conversationId: "chat" },
          },
        ],
        unreadCount: 1,
      },
    });
    expect(notifications.items).toHaveLength(1);
    expect(notifications.nextCursor).toBeNull();
    const reports = reportsResponse.parse({
      status: "success",
      data: {
        items: [
          {
            id: "report",
            reasonCategory: "QUAY_ROI",
            status: "CHO_DUYET",
            createdAt: "2026-12-03T00:00:00Z",
          },
        ],
      },
    });
    expect(reports.items[0].reportedStudentId).toBeUndefined();
    expect(reports.nextCursor).toBeNull();
  });
  it("keeps older chat responses closed to reconnect when permission flags are absent", () => {
    const conversation = conversationSchema.parse({
      id: "chat",
      matchId: "match",
      status: "KHONG_HOAT_DONG",
      participant: { id: "peer", fullName: "Bạn học" },
      latestMessage: null,
      unreadCount: 0,
    });
    expect(conversation.canReconnect).toBe(false);
    expect(conversation.isBlockedByMe).toBe(false);
  });
  it("accepts privacy-redacted discovery fields without fabricating an age", () => {
    const candidate = candidateSchema.parse({
      studentId: "peer",
      fullName: "Bạn học",
      age: null,
      gender: null,
      faculty: null,
      cohort: null,
      connectionGoal: null,
      bio: null,
      interests: [],
      verified: true,
    });
    expect(candidate.age).toBeNull();
    expect(candidate.faculty).toBe("");
    expect(candidate.interests).toEqual([]);
  });
});
