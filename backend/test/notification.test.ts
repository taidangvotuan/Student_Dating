import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NotificationType,
  NotificationStatus,
  type PrismaClient,
} from "@prisma/client";
import {
  formatNotificationText,
  type CreateNotificationInput,
} from "../src/modules/notification/notification.types.js";
import {
  NotificationPageQuerySchema,
  NotificationParamsSchema,
} from "../src/modules/notification/notification.schemas.js";
import {
  createNotificationRepository,
  type NotificationRepository,
  type NotificationRecipientWithEvent,
} from "../src/modules/notification/notification.repository.js";
import {
  createNotificationService,
  mapRecipientRecordToInboxItem,
} from "../src/modules/notification/notification.service.js";
import { createNotificationController } from "../src/modules/notification/notification.controller.js";
import { registerReportNotificationListener } from "../src/modules/notification/notification.listener.js";
import { AppError } from "../src/shared/errors/AppError.js";
import { EventBus } from "../src/shared/events/event-bus.js";
import type { ReportEvents } from "../src/shared/events/report.events.js";

const studentId = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const otherStudentId = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";
const mockReceiptId = "c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33";
const mockNotificationId = "d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44";
const mockMatchId = "e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55";

function createMockRecipientRecord(
  overrides?: Partial<NotificationRecipientWithEvent>,
): NotificationRecipientWithEvent {
  return {
    id: mockReceiptId,
    notificationId: mockNotificationId,
    recipientId: studentId,
    status: NotificationStatus.CHUA_DOC,
    readAt: null,
    createdAt: new Date("2026-11-07T00:00:00.000Z"),
    notification: {
      id: mockNotificationId,
      type: NotificationType.GHEP_DOI,
      actorId: otherStudentId,
      matchId: mockMatchId,
      conversationId: null,
      metadata: {},
      createdAt: new Date("2026-11-07T00:00:00.000Z"),
      actor: {
        id: otherStudentId,
        accountStatus: "HOAT_DONG",
        createdAt: new Date(),
        updatedAt: new Date(),
        profile: {
          fullName: "Tran Thi B",
        },
      },
    },
    ...overrides,
  };
}

describe("Notification Module & Schema Contracts", () => {
  it("exports expected NotificationType enum values", () => {
    assert.equal(NotificationType.GHEP_DOI, "GHEP_DOI");
    assert.equal(NotificationType.HUY_GHEP_DOI, "HUY_GHEP_DOI");
    assert.equal(NotificationType.TIN_NHAN_MOI, "TIN_NHAN_MOI");
    assert.equal(NotificationType.XAC_THUC_CHO_DUYET, "XAC_THUC_CHO_DUYET");
    assert.equal(NotificationType.XAC_THUC_DUYET, "XAC_THUC_DUYET");
    assert.equal(NotificationType.XAC_THUC_TU_CHOI, "XAC_THUC_TU_CHOI");
  });

  it("exports expected NotificationStatus enum values", () => {
    assert.equal(NotificationStatus.CHUA_DOC, "CHUA_DOC");
    assert.equal(NotificationStatus.DA_DOC, "DA_DOC");
  });

  it("formats notification text dynamically without static text in database (vi & en)", () => {
    const viMatch = formatNotificationText(
      NotificationType.GHEP_DOI,
      "Nguyen Van B",
      "vi",
    );
    assert.equal(viMatch.title, "Tương hợp mới!");
    assert.match(viMatch.body, /Nguyen Van B/);

    const enMatch = formatNotificationText(
      NotificationType.GHEP_DOI,
      "Nguyen Van B",
      "en",
    );
    assert.equal(enMatch.title, "New Match!");
    assert.match(enMatch.body, /Nguyen Van B/);

    const viMsg = formatNotificationText(
      NotificationType.TIN_NHAN_MOI,
      "Le Thi C",
      "vi",
    );
    assert.equal(viMsg.title, "Tin nhắn mới");
    assert.match(viMsg.body, /Le Thi C/);
  });

  it("renders historical verification events in both inbox locales", () => {
    const history = [
      [NotificationType.XAC_THUC_CHO_DUYET, "được tiếp nhận", "was received"],
      [NotificationType.XAC_THUC_DUYET, "được duyệt", "was approved"],
      [NotificationType.XAC_THUC_TU_CHOI, "bị từ chối", "was rejected"],
    ] as const;

    for (const [type, viOutcome, enOutcome] of history) {
      const record = createMockRecipientRecord();
      record.notification.type = type;
      const vi = mapRecipientRecordToInboxItem(record, "vi");
      const en = mapRecipientRecordToInboxItem(record, "en");

      assert.equal(vi.type, type);
      assert.equal(en.type, type);
      assert.match(vi.title, /trước đây/);
      assert.match(en.title, /Past/);
      assert.ok(vi.body.includes(viOutcome));
      assert.ok(en.body.includes(enOutcome));
      assert.doesNotMatch(vi.body, /thẻ|tải|gửi lại/i);
      assert.doesNotMatch(en.body, /card|upload|try again/i);
    }
  });

  it("maps recipient record to inbox item correctly", () => {
    const record = createMockRecipientRecord();
    const item = mapRecipientRecordToInboxItem(record, "vi");
    assert.equal(item.id, mockReceiptId);
    assert.equal(item.notificationId, mockNotificationId);
    assert.equal(item.type, NotificationType.GHEP_DOI);
    assert.equal(item.status, NotificationStatus.CHUA_DOC);
    assert.equal(item.title, "Tương hợp mới!");
    assert.match(item.body, /Tran Thi B/);
    assert.equal(item.references.matchId, mockMatchId);
  });
});

describe("Notification Request Validation Schemas", () => {
  it("renders subject warnings without exposing reporter metadata", () => {
    const record = createMockRecipientRecord();
    record.notification.type = NotificationType.BAO_CAO_CAP_NHAT;
    record.notification.metadata = {
      recipientKind: "SUBJECT",
      moderationAction: "WARN",
      reason: "private moderator note",
    };
    const item = mapRecipientRecordToInboxItem(record);
    assert.equal(item.title, "Thông báo kiểm duyệt");
    assert.match(item.body, /cảnh cáo/);
    assert.equal(
      JSON.stringify(item).includes("private moderator note"),
      false,
    );
    assert.doesNotMatch(item.body, /Báo cáo của bạn/);
  });
  it("validates notification params with uuid", () => {
    const valid = NotificationParamsSchema.safeParse({ id: mockReceiptId });
    assert.equal(valid.success, true);

    const invalid = NotificationParamsSchema.safeParse({ id: "not-a-uuid" });
    assert.equal(invalid.success, false);
  });

  it("validates query pagination, status filter, and locale defaults", () => {
    const defaults = NotificationPageQuerySchema.parse({});
    assert.equal(defaults.limit, 20);
    assert.equal(defaults.cursor, undefined);
    assert.equal(defaults.status, undefined);
    assert.equal(defaults.locale, undefined);

    const parsed = NotificationPageQuerySchema.parse({
      limit: "15",
      cursor: mockReceiptId,
      status: "CHUA_DOC",
      locale: "en",
    });
    assert.equal(parsed.limit, 15);
    assert.equal(parsed.cursor, mockReceiptId);
    assert.equal(parsed.status, NotificationStatus.CHUA_DOC);
    assert.equal(parsed.locale, "en");

    const invalidLimit = NotificationPageQuerySchema.safeParse({
      limit: "100",
    });
    assert.equal(invalidLimit.success, false);
  });
});

describe("Notification Repository", () => {
  it("creates notification and recipients", async () => {
    let createArgs: any;
    const mockPrisma = {
      notification: {
        create: async (args: any) => {
          createArgs = args;
          return { id: mockNotificationId };
        },
      },
    } as unknown as PrismaClient;

    const repository = createNotificationRepository(mockPrisma);
    const id = await repository.createNotification({
      type: NotificationType.GHEP_DOI,
      matchId: mockMatchId,
      recipientIds: [studentId, otherStudentId],
    });

    assert.equal(id, mockNotificationId);
    assert.equal(createArgs.data.type, NotificationType.GHEP_DOI);
    assert.equal(createArgs.data.recipients.create.length, 2);
  });

  it("lists notifications and computes nextCursor", async () => {
    const record1 = createMockRecipientRecord({
      id: "11111111-1111-1111-1111-111111111111",
    });
    const record2 = createMockRecipientRecord({
      id: "22222222-2222-2222-2222-222222222222",
    });

    const mockPrisma = {
      $queryRaw: async () => [{ profile: { fullName: "Public alias" } }],
      notificationRecipient: {
        findMany: async () => [record1, record2],
      },
    } as unknown as PrismaClient;

    const repository = createNotificationRepository(mockPrisma);
    const page = await repository.listNotifications(studentId, 1);

    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].id, record1.id);
    assert.equal(page.nextCursor, record1.id);
    assert.equal(
      page.items[0].notification.actor?.profile?.fullName,
      "Public alias",
    );
  });

  it("flags listed liked-you notices whose like still waits for an answer", async () => {
    const thirdStudentId = "f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66";
    const likeRecord = (id: string, actorId: string) =>
      createMockRecipientRecord({
        id,
        notification: {
          ...createMockRecipientRecord().notification,
          type: NotificationType.DUOC_THICH,
          actorId,
          matchId: null,
        },
      });
    const records = [
      likeRecord("11111111-1111-1111-1111-111111111111", otherStudentId),
      likeRecord("22222222-2222-2222-2222-222222222222", thirdStudentId),
      createMockRecipientRecord({ id: "33333333-3333-3333-3333-333333333333" }),
    ];
    const pendingQueries: { sql: string; values: unknown[] }[] = [];
    const mockPrisma = {
      $queryRaw: async (query: any) => {
        if (typeof query?.sql === "string" && query.sql.includes('"actorId"')) {
          pendingQueries.push(query);
          // Postgres answers in lower case whatever case the IDs were stored in.
          return [{ actorId: otherStudentId }];
        }
        return [{ profile: { fullName: "Public alias" } }];
      },
      notificationRecipient: { findMany: async () => records },
    } as unknown as PrismaClient;

    const page = await createNotificationRepository(mockPrisma).listNotifications(
      studentId,
      10,
    );

    assert.deepEqual(
      page.items.map((item) => item.canRespond),
      [true, false, undefined],
    );
    assert.equal(pendingQueries.length, 1);
    assert.match(pendingQueries[0].sql, /interaction\.kind = 'THICH'/);
    assert.match(
      pendingQueries[0].sql,
      /student_private\.is_profile_published\(interaction\.actor_id\)/,
    );
    assert.deepEqual(pendingQueries[0].values.slice(0, 2), [
      studentId,
      [otherStudentId, thirdStudentId],
    ]);
  });

  it("skips the pending-like lookup when a page has no liked-you notice", async () => {
    const mockPrisma = {
      $queryRaw: async (query: any) => {
        assert.equal(
          typeof query?.sql === "string" && query.sql.includes('"actorId"'),
          false,
        );
        return [{ profile: { fullName: "Public alias" } }];
      },
      notificationRecipient: {
        findMany: async () => [createMockRecipientRecord()],
      },
    } as unknown as PrismaClient;
    const page = await createNotificationRepository(mockPrisma).listNotifications(
      studentId,
      10,
    );
    assert.equal(page.items[0].canRespond, undefined);
  });

  it("marks single notification as read", async () => {
    const updatedRecord = createMockRecipientRecord({
      status: NotificationStatus.DA_DOC,
      readAt: new Date(),
    });

    const mockPrisma = {
      $queryRaw: async () => [{ profile: null }],
      notificationRecipient: {
        updateMany: async () => ({ count: 1 }),
        findUnique: async () => updatedRecord,
      },
    } as unknown as PrismaClient;

    const repository = createNotificationRepository(mockPrisma);
    const result = await repository.markAsRead(studentId, mockReceiptId);

    assert.notEqual(result, null);
    assert.equal(result!.status, NotificationStatus.DA_DOC);
    assert.equal(
      result!.notification.actor?.profile?.fullName,
      "Sinh viên",
    );
  });

  it("returns null when marking non-existent notification as read", async () => {
    const mockPrisma = {
      notificationRecipient: {
        updateMany: async () => ({ count: 0 }),
      },
    } as unknown as PrismaClient;

    const repository = createNotificationRepository(mockPrisma);
    const result = await repository.markAsRead(studentId, mockReceiptId);
    assert.equal(result, null);
  });

  it("marks all as read and deletes notification", async () => {
    const mockPrisma = {
      notificationRecipient: {
        updateMany: async () => ({ count: 5 }),
        deleteMany: async () => ({ count: 1 }),
      },
    } as unknown as PrismaClient;

    const repository = createNotificationRepository(mockPrisma);
    const updatedCount = await repository.markAllAsRead(studentId);
    assert.equal(updatedCount, 5);

    const deleted = await repository.deleteNotification(
      studentId,
      mockReceiptId,
    );
    assert.equal(deleted, true);
  });
});

describe("Notification Service", () => {
  function createRepoStub(): NotificationRepository {
    const record = createMockRecipientRecord();
    return {
      createNotification: async () => mockNotificationId,
      listNotifications: async () => ({
        items: [record],
        nextCursor: undefined,
      }),
      getUnreadCount: async () => 1,
      markAsRead: async () => ({
        ...record,
        status: NotificationStatus.DA_DOC,
        readAt: new Date(),
      }),
      markAllAsRead: async () => 3,
      deleteNotification: async () => true,
      announceHeldLikes: async () => 0,
    };
  }

  it("announces held likes before it lists notices or counts unread ones", async () => {
    const steps: string[] = [];
    const service = createNotificationService({
      ...createRepoStub(),
      announceHeldLikes: async (id) => {
        assert.equal(id, studentId);
        steps.push("announce");
        return 1;
      },
      listNotifications: async () => {
        steps.push("list");
        return {
          items: [
            createMockRecipientRecord({
              notification: {
                ...createMockRecipientRecord().notification,
                type: NotificationType.DUOC_THICH,
                matchId: null,
              },
              canRespond: true,
            }),
          ],
          nextCursor: undefined,
        };
      },
      getUnreadCount: async () => {
        steps.push("count");
        return 1;
      },
    });

    const page = await service.listNotifications(studentId, 20);
    assert.equal(steps[0], "announce");
    assert.equal(page.items[0].canRespond, true);
    assert.equal(page.items[0].title, "Có người thích bạn");
    assert.match(page.items[0].body, /Tran Thi B đã thích bạn/);

    steps.length = 0;
    await service.getUnreadCount(studentId);
    assert.deepEqual(steps, ["announce", "count"]);
  });

  it("still lists notices when announcing held likes fails", async () => {
    const service = createNotificationService({
      ...createRepoStub(),
      announceHeldLikes: async () => {
        throw new Error("database unavailable");
      },
    });
    const page = await service.listNotifications(studentId, 20);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].canRespond, undefined);
    assert.deepEqual(await service.getUnreadCount(studentId), { unreadCount: 1 });
  });

  it("lists notifications with dynamic localization and unread count", async () => {
    const service = createNotificationService(createRepoStub());
    const res = await service.listNotifications(
      studentId,
      20,
      undefined,
      undefined,
      "en",
    );

    assert.equal(res.items.length, 1);
    assert.equal(res.unreadCount, 1);
    assert.equal(res.items[0].title, "New Match!");
  });

  it("gets unread count", async () => {
    const service = createNotificationService(createRepoStub());
    const res = await service.getUnreadCount(studentId);
    assert.equal(res.unreadCount, 1);
  });

  it("marks notification as read or throws 404", async () => {
    const service = createNotificationService(createRepoStub());
    const res = await service.markAsRead(studentId, mockReceiptId);
    assert.equal(res.status, NotificationStatus.DA_DOC);

    const notFoundService = createNotificationService({
      ...createRepoStub(),
      markAsRead: async () => null,
    });
    await assert.rejects(
      () => notFoundService.markAsRead(studentId, mockReceiptId),
      (err: any) => err instanceof AppError && err.statusCode === 404,
    );
  });

  it("marks all as read", async () => {
    const service = createNotificationService(createRepoStub());
    const res = await service.markAllAsRead(studentId);
    assert.equal(res.updatedCount, 3);
  });

  it("deletes notification or throws 404", async () => {
    const service = createNotificationService(createRepoStub());
    await assert.doesNotReject(() =>
      service.deleteNotification(studentId, mockReceiptId),
    );

    const notFoundService = createNotificationService({
      ...createRepoStub(),
      deleteNotification: async () => false,
    });
    await assert.rejects(
      () => notFoundService.deleteNotification(studentId, mockReceiptId),
      (err: any) => err instanceof AppError && err.statusCode === 404,
    );
  });

  it("dispatches match and chat notification events", async () => {
    const created: CreateNotificationInput[] = [];
    const service = createNotificationService({
      ...createRepoStub(),
      createNotification: async (input) => {
        created.push(input);
        return "notif-id";
      },
    });

    await service.notifyMatchCreated(mockMatchId, studentId, otherStudentId);
    await service.notifyMatchCancelled(mockMatchId, studentId, otherStudentId);
    await service.notifyNewMessage("conversation-id", studentId, otherStudentId);

    assert.deepEqual(created, [
      {
        type: NotificationType.GHEP_DOI,
        matchId: mockMatchId,
        recipientIds: [studentId, otherStudentId],
      },
      {
        type: NotificationType.HUY_GHEP_DOI,
        matchId: mockMatchId,
        recipientIds: [studentId, otherStudentId],
      },
      {
        type: NotificationType.TIN_NHAN_MOI,
        conversationId: "conversation-id",
        actorId: studentId,
        recipientIds: [otherStudentId],
      },
    ]);
  });
});

describe("Notification Controller", () => {
  function createMockResponse() {
    const res: any = {};
    res.status = (code: number) => {
      res.statusCode = code;
      return res;
    };
    res.json = (body: any) => {
      res.body = body;
      return res;
    };
    return res;
  }

  it("handles listNotifications HTTP request", async () => {
    const controller = createNotificationController({
      listNotifications: async () => ({ items: [], unreadCount: 0 }),
    } as any);

    const req: any = {
      user: { id: studentId },
      query: { limit: "10" },
      headers: {},
    };
    const res = createMockResponse();

    await controller.listNotifications(req, res, () => {});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, "success");
  });

  it("answers in Vietnamese unless the request asks for English", async () => {
    const locales: unknown[] = [];
    const controller = createNotificationController({
      listNotifications: async (...args: unknown[]) => {
        locales.push(args[4]);
        return { items: [], unreadCount: 0 };
      },
    } as any);
    for (const [query, acceptLanguage] of [
      [{}, "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7"],
      [{}, "en-US,en;q=0.9"],
      [{ locale: "en" }, "vi-VN"],
    ] as const) {
      await controller.listNotifications(
        {
          user: { id: studentId },
          query,
          headers: { "accept-language": acceptLanguage },
        } as any,
        createMockResponse(),
        (error?: unknown) => assert.fail(String(error)),
      );
    }
    assert.deepEqual(locales, ["vi", "vi", "en"]);
  });

  it("handles markAsRead HTTP request", async () => {
    const controller = createNotificationController({
      markAsRead: async () => ({
        id: mockReceiptId,
        status: NotificationStatus.DA_DOC,
      }),
    } as any);

    const req: any = {
      user: { id: studentId },
      params: { id: mockReceiptId },
      query: {},
      headers: {},
    };
    const res = createMockResponse();

    await controller.markAsRead(req, res, () => {});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, "success");
  });

  it("handles deleteNotification HTTP request", async () => {
    const controller = createNotificationController({
      deleteNotification: async () => {},
    } as any);

    const req: any = {
      user: { id: studentId },
      params: { id: mockReceiptId },
    };
    const res = createMockResponse();

    await controller.deleteNotification(req, res, () => {});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, "success");
  });
});

describe("NotificationListener (In-memory Event Bus)", () => {
  it("dispatches report events and unsubscribes both handlers", () => {
    const reportBus = new EventBus<ReportEvents>();
    const calls: string[][] = [];

    const unregister = registerReportNotificationListener(reportBus, {
      notifyReportSubmitted: async (reporterId) => {
        calls.push(["submitted", reporterId]);
        return "notif-id";
      },
      notifyReportReviewed: async (reporterId, status) => {
        calls.push(["reviewed", reporterId, status]);
        return "notif-id";
      },
    });

    const submitted = { reportId: "report-id", reporterId: studentId };
    const reviewed = {
      ...submitted,
      reviewerId: otherStudentId,
      status: "DA_XU_LY",
    } as const;
    reportBus.publish("report.submitted", submitted);
    reportBus.publish("report.reviewed", reviewed);
    unregister();
    reportBus.publish("report.submitted", submitted);
    reportBus.publish("report.reviewed", reviewed);

    assert.deepEqual(calls, [
      ["submitted", studentId],
      ["reviewed", studentId, "DA_XU_LY"],
    ]);
  });
});
