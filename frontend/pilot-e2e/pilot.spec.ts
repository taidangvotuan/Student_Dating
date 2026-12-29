import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const studentId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const secondId = "55555555-5555-4555-8555-555555555555";
const interestId = "66666666-6666-4666-8666-666666666666";
const conversationId = "33333333-3333-4333-8333-333333333333";
const matchId = "44444444-4444-4444-8444-444444444444";
const sentAt = "2026-11-29T12:00:00.000Z";
const user = {
  id: studentId,
  aud: "authenticated",
  role: "authenticated",
  email: "student@gm.uit.edu.vn",
  email_confirmed_at: sentAt,
  created_at: sentAt,
  app_metadata: {},
  user_metadata: {},
};

function reply(
  route: Route,
  json: object,
  status = 200,
  headers: Record<string, string> = {},
) {
  return route.fulfill({
    status,
    json,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      ...headers,
    },
  });
}
const success = (data: unknown) => ({ status: "success", data });
const authVersionHeaders = {
  "X-Supabase-Api-Version": "2024-01-01",
  "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
};

async function mockAuth(page: Page, { expired = false } = {}) {
  await page.route("https://auth.pilot.test/auth/v1/**", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/auth/v1/signup") {
      expect(route.request().postDataJSON().data).toMatchObject({
        terms_accepted: true,
        terms_version: "2026-12-29",
      });
      return reply(route, user);
    }
    if (path === "/auth/v1/logout") return reply(route, {});
    if (
      path === "/auth/v1/token" &&
      expired &&
      url.searchParams.get("grant_type") === "refresh_token"
    )
      return reply(
        route,
        { code: "refresh_token_not_found", message: "Invalid refresh token" },
        400,
      );
    if (path === "/auth/v1/token")
      return reply(route, {
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        expires_in: 3600,
        token_type: "bearer",
        user,
      });
    return reply(route, { message: "Unexpected auth request" }, 400);
  });
}

interface ApiFixture {
  role?: "USER" | "MODERATOR" | "ADMIN";
  deactivated?: boolean;
  omitChatFromList?: boolean;
  avatarAssetId?: string;
  admissionStatus?: 401 | 403;
  additionalCandidate?: boolean;
  chatWithHistory?: boolean;
  failInterestSave?: boolean;
  omitRelationshipFlags?: boolean;
  incomingLike?: boolean;
  /** The student's own profile is unpublished, so the API holds their likes back. */
  heldLike?: boolean;
}

async function mockApi(page: Page, options: ApiFixture = {}) {
  const sentMessages: {
    id: string;
    senderId: string;
    body: string | null;
    sentAt: string;
  }[] = [];
  let matched = options.chatWithHistory ?? false;
  let hasConversation = matched;
  let hasLiked = matched;
  let peerLiked = matched || (options.incomingLike ?? false);
  let blocked = false;
  let chatRead = false;
  let chatHidden = false;
  let deactivated = options.deactivated ?? false;
  let failFirstSend = options.chatWithHistory ?? false;
  let failInterestSave = options.failInterestSave ?? false;
  let bio = "";
  let name = "Nguyễn Văn A";
  let selectedInterests: string[] = [];
  const actions: string[] = [];
  const dismissed = new Set<string>();
  const skipped = new Set<string>();
  const defaultCriteria = {
    minAge: 18,
    maxAge: 100,
    preferredGender: null,
    preferredFaculty: null,
    verifiedOnly: true,
  };
  let criteria = defaultCriteria;
  const interest = { id: interestId, name: "Sách" };
  const incoming = {
    id: "incoming",
    senderId: otherId,
    body: "Chào từ An",
    sentAt,
  };
  const olderMessage: (typeof sentMessages)[number] = {
    id: "older",
    senderId: otherId,
    body: "Tin nhắn trước đó",
    sentAt: "2026-11-28T12:00:00.000Z",
  };
  let read = false;
  let reported = false;
  let visibility = "BI_AN";
  let role = options.role ?? "USER";
  // Dating API calls made while signed in as staff; the backend refuses them.
  const staffDatingCalls: string[] = [];
  let announceMatch: (() => void) | undefined;
  let announceCancellation: (() => void) | undefined;
  let announceRecall: (() => void) | undefined;
  await page.routeWebSocket(
    /^wss:\/\/api\.pilot\.test\/socket\.io\//,
    (socket) => {
      socket.send(
        '0{"sid":"pilot-transport","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}',
      );
      socket.onMessage((message) => {
        if (typeof message !== "string" || !message.startsWith("40")) return;
        expect(JSON.parse(message.slice(2))).toEqual({
          accessToken: "test-access-token",
        });
        socket.send('40{"sid":"pilot-socket"}');
        announceMatch = () =>
          socket.send(
            `42${JSON.stringify(["matching.match.created", { matchId }])}`,
          );
        announceCancellation = () =>
          socket.send(
            `42${JSON.stringify(["matching.match.cancelled", { matchIds: [matchId] }])}`,
          );
        announceRecall = () =>
          socket.send(
            `42${JSON.stringify(["chat.message.deleted", { conversationId, messageId: olderMessage.id, deletedById: otherId, deletedAt: sentAt }])}`,
          );
      });
    },
  );
  const report = {
    id: "report-id",
    status: "CHO_DUYET",
    reasonCategory: "QUAY_ROI",
    reasonNote: "Phiền trong chat",
    reportedStudentId: otherId,
    createdAt: sentAt,
    updatedAt: sentAt,
    context: { type: "CONVERSATION", id: conversationId },
  };
  await page.route("https://api.pilot.test/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === "OPTIONS") return reply(route, {});
    if (path.startsWith("/socket.io")) return reply(route, {}, 503);
    if (path === "/api/account/community-rules")
      return reply(route, success({ communityRules: "Tôn trọng nhau." }));
    const authenticated =
      request.headers()["authorization"] === "Bearer test-access-token";
    if (!authenticated) return reply(route, { message: "Unauthorized" }, 401);
    if (path === "/api/account/requests" && method === "GET")
      return reply(route, success([]));
    if (
      role !== "USER" &&
      (/^\/api\/(discovery|interactions|chat|profile)(\/|$)/.test(path) ||
        /^\/api\/media\/(upload-url|finalize)$/.test(path))
    ) {
      staffDatingCalls.push(`${method} ${path}`);
      return reply(
        route,
        {
          error: "Staff accounts cannot use student dating features.",
          code: "STAFF_NOT_ALLOWED",
        },
        403,
      );
    }

    if (path === "/api/account/status") {
      if (options.admissionStatus)
        return reply(
          route,
          { message: "Admission refused" },
          options.admissionStatus,
        );
      return reply(
        route,
        success({
          id: studentId,
          email: user.email,
          emailVerified: true,
          role,
          accountStatus: "HOAT_DONG",
          deactivated,
          verified: true,
          canReactivate: deactivated,
        }),
      );
    }
    if (path === "/api/account/reactivate") {
      actions.push("reactivate");
      deactivated = false;
      return reply(route, success({}));
    }
    if (path === "/api/interactions/likes/received")
      return reply(
        route,
        success({
          items:
            peerLiked && !hasLiked && !blocked && !dismissed.has(otherId)
              ? [
                  {
                    studentId: otherId,
                    avatarAssetId: options.avatarAssetId ?? null,
                    fullName: "Bạn An",
                    age: 22,
                    gender: "Nữ",
                    bio: "Mình thích đọc sách",
                    faculty: "Khoa học máy tính",
                    cohort: null,
                    connectionGoal: "Bạn bè",
                    interests: ["Sách"],
                    verified: true,
                  },
                ]
              : [],
          nextCursor: null,
        }),
      );
    if (path === "/api/interactions/likes")
      return reply(
        route,
        success({
          items:
            hasLiked && !blocked
              ? [
                  {
                    studentId: otherId,
                    avatarAssetId: options.avatarAssetId ?? null,
                    fullName: "Bạn An",
                    age: 22,
                    gender: "Nữ",
                    bio: "Mình thích đọc sách",
                    faculty: "Khoa học máy tính",
                    cohort: null,
                    connectionGoal: "Bạn bè",
                    interests: ["Sách"],
                    verified: true,
                  },
                ]
              : [],
          nextCursor: null,
        }),
      );
    if (path === "/api/interactions/skips")
      return reply(
        route,
        success({
          items:
            skipped.has(otherId) && !blocked
              ? [
                  {
                    studentId: otherId,
                    avatarAssetId: options.avatarAssetId ?? null,
                    fullName: "Bạn An",
                    age: 22,
                    gender: "Nữ",
                    bio: "Mình thích đọc sách",
                    faculty: "Khoa học máy tính",
                    cohort: null,
                    connectionGoal: "Bạn bè",
                    interests: ["Sách"],
                    verified: true,
                  },
                ]
              : [],
          nextCursor: null,
        }),
      );
    if (path === "/api/interactions/blocks")
      return reply(
        route,
        success({
          items: blocked
            ? [{ id: otherId, fullName: "Bạn An", blockedAt: sentAt }]
            : [],
          nextCursor: null,
        }),
      );
    if (path === "/api/profile") {
      if (method === "PATCH") {
        const changes = request.postDataJSON();
        expect(changes).not.toHaveProperty("birthDate");
        visibility = changes.visibility;
        expect(changes).not.toHaveProperty("fullName");
        name = changes.displayName;
        bio = changes.bio;
        return reply(route, success({}));
      }
      return reply(
        route,
        success({
          fullName: "Nguyễn Văn A",
          displayName: name,
          schoolDomain: "gm.uit.edu.vn",
          birthDate: "2000-01-01",
          visibility,
          bio,
          profileInterests: selectedInterests.map(() => ({ interest })),
        }),
      );
    }
    if (path === "/api/profile/interests") {
      if (method === "PUT") {
        if (failInterestSave) {
          failInterestSave = false;
          return reply(route, { message: "Temporary failure" }, 503);
        }
        selectedInterests = request.postDataJSON().interestIds;
        return reply(route, success({}));
      }
      return reply(route, success([interest]));
    }
    if (path === "/api/discovery") {
      const candidate = {
        studentId: otherId,
        avatarAssetId: options.avatarAssetId ?? null,
        fullName: "Bạn An",
        age: 22,
        gender: "Nữ",
        bio: "Mình thích đọc sách",
        faculty: "Khoa học máy tính",
        connectionGoal: "Bạn bè",
        interests: ["Sách"],
        verified: true,
      };
      const candidates = [
        candidate,
        ...(options.additionalCandidate
          ? [
              {
                ...candidate,
                studentId: secondId,
                fullName: "Bạn Bình",
                age: 24,
              },
            ]
          : []),
      ];
      return reply(
        route,
        success(
          matched
            ? []
            : candidates.filter((person) => !dismissed.has(person.studentId)),
        ),
      );
    }
    if (path === "/api/discovery/criteria") {
      if (method === "PUT") {
        const updated = request.postDataJSON();
        expect(updated.verifiedOnly).toBe(true);
        criteria = updated;
        actions.push("criteria");
      }
      return reply(route, success(criteria));
    }
    if (path === `/api/interactions/${otherId}/skip`) {
      if (method === "DELETE") {
        actions.push("unskip");
        skipped.delete(otherId);
        dismissed.delete(otherId);
        return reply(route, success({ action: "HUY_BO_QUA" }));
      }
      actions.push("skip");
      dismissed.add(otherId);
      skipped.add(otherId);
      // Answering an incoming like settles its notification, as the API does.
      if (options.incomingLike) read = true;
      return reply(route, success({ action: "BO_QUA" }));
    }
    if (
      path === `/api/interactions/${otherId}/block` ||
      path === `/api/interactions/${secondId}/block`
    ) {
      if (method === "DELETE") {
        actions.push("unblock");
        blocked = false;
        return reply(route, success({ action: "BO_CHAN" }));
      }
      actions.push("block");
      blocked = true;
      matched = false;
      hasLiked = false;
      peerLiked = false;
      announceCancellation?.();
      dismissed.add(path.split("/")[3]);
      return reply(route, success({ action: "CHAN" }));
    }
    if (path === `/api/interactions/${otherId}/unmatch`) {
      actions.push("unmatch");
      matched = false;
      hasLiked = false;
      peerLiked = false;
      announceCancellation?.();
      return reply(route, success({ action: "HUY_KET_NOI" }));
    }
    if (path === `/api/interactions/${otherId}/like`) {
      if (blocked) return reply(route, { message: "Blocked" }, 403);
      actions.push("like");
      skipped.delete(otherId);
      hasLiked = true;
      if (options.incomingLike) read = true;
      if (options.heldLike)
        return reply(
          route,
          success({ action: "THICH", heldUntilPublished: true }),
        );
      matched = peerLiked || !hasConversation;
      if (matched) {
        hasConversation = true;
        announceMatch?.();
      }
      return reply(
        route,
        success({ action: "THICH", heldUntilPublished: false }),
      );
    }
    if (path === `/api/chat/${conversationId}` && method === "DELETE") {
      chatHidden = true;
      actions.push("hide-chat");
      return reply(route, success({}));
    }
    if (path === `/api/chat/${conversationId}/restore`) {
      chatHidden = false;
      actions.push("restore-chat");
      return reply(route, success({}));
    }
    if (path === `/api/chat/${conversationId}`)
      return reply(
        route,
        success({
          id: conversationId,
          matchId,
          status: matched && !blocked ? "HOAT_DONG" : "KHONG_HOAT_DONG",
          ...(!options.omitRelationshipFlags && {
            canReconnect: !matched && !blocked,
            hasLiked,
            isBlockedByMe: blocked,
          }),
          participants: [
            { id: studentId, fullName: name },
            { id: otherId, fullName: "Bạn An" },
          ],
          latestMessage: sentMessages.at(-1) ?? null,
          unreadCount: options.chatWithHistory && !chatRead ? 1 : 0,
          lastReadMessageId: chatRead ? incoming.id : null,
          otherLastReadAt: sentAt,
          otherLastReadMessageId: "new-message-1",
        }),
      );
    if (path === "/api/chat" || path === "/api/chat/hidden")
      return reply(
        route,
        success({
          conversations:
            hasConversation &&
            !options.omitChatFromList &&
            (path.endsWith("/hidden") ? chatHidden : !chatHidden)
              ? [
                  {
                    id: conversationId,
                    matchId,
                    status:
                      matched && !blocked ? "HOAT_DONG" : "KHONG_HOAT_DONG",
                    ...(!options.omitRelationshipFlags && {
                      canReconnect: !matched && !blocked,
                      hasLiked,
                      isBlockedByMe: blocked,
                    }),
                    participant: { id: otherId, fullName: "Bạn An" },
                    latestMessage: sentMessages.at(-1) ?? null,
                    unreadCount: options.chatWithHistory && !chatRead ? 1 : 0,
                  },
                ]
              : [],
          nextCursor: null,
        }),
      );
    if (path === `/api/chat/${conversationId}/read`) {
      expect(request.postDataJSON()).toEqual({ messageId: incoming.id });
      actions.push("chat-read");
      chatRead = true;
      return reply(route, success({}));
    }
    if (
      path.startsWith(`/api/chat/${conversationId}/messages/`) &&
      method === "DELETE"
    ) {
      const message = sentMessages.find(
        (item) => item.id === path.split("/").at(-1),
      );
      if (!message) return reply(route, { message: "Missing message" }, 404);
      message.body = null;
      actions.push("recall-chat-message");
      return reply(route, success(message));
    }
    if (path === `/api/chat/${conversationId}/messages`) {
      if (method === "POST") {
        if (failFirstSend) {
          failFirstSend = false;
          return reply(route, { message: "Temporary failure" }, 503);
        }
        const body = request.postDataJSON().body;
        const message = {
          id: `new-message-${sentMessages.length + 1}`,
          senderId: studentId,
          body,
          sentAt,
        };
        sentMessages.push(message);
        return reply(route, success(message), 201);
      }
      if (new URL(request.url()).searchParams.has("cursor"))
        return reply(
          route,
          success({ messages: [olderMessage], nextCursor: null }),
        );
      return reply(
        route,
        success({
          messages: options.chatWithHistory
            ? [incoming, ...sentMessages]
            : sentMessages,
          nextCursor: options.chatWithHistory ? "older-cursor" : null,
        }),
      );
    }
    if (
      path === "/api/notifications" &&
      options.incomingLike &&
      !hasConversation
    )
      return reply(
        route,
        success({
          items: [
            {
              id: "receipt",
              type: "DUOC_THICH",
              title: "Có người thích bạn",
              body: "Bạn An đã thích bạn. Xem hồ sơ và quyết định có thích lại không.",
              status: read ? "DA_DOC" : "CHUA_DOC",
              createdAt: sentAt,
              references: { actorId: otherId },
              actorProfile: { fullName: "Bạn An" },
              canRespond: !hasLiked && !skipped.has(otherId),
            },
          ],
          unreadCount: read ? 0 : 1,
        }),
      );
    if (path === "/api/notifications")
      return reply(
        route,
        success({
          items: hasConversation
            ? [
                {
                  id: "receipt",
                  title: "Kết nối mới",
                  body: "Bạn đã ghép đôi với Bạn An.",
                  status: read ? "DA_DOC" : "CHUA_DOC",
                  createdAt: sentAt,
                  references: { matchId },
                },
              ]
            : [],
          unreadCount: hasConversation && !read ? 1 : 0,
        }),
      );
    if (path === "/api/notifications/read-all") {
      actions.push("notifications-read-all");
      read = true;
      return reply(route, success({ updatedCount: hasConversation ? 1 : 0 }));
    }
    if (path === "/api/notifications/receipt/read") {
      actions.push("notification-read");
      read = true;
      return reply(route, success({}));
    }
    if (path === "/api/reports" && method === "POST") {
      const body = request.postDataJSON();
      expect(body.evidenceUrls).toBeUndefined();
      expect(body.context.id).toBe(
        body.context.type === "MESSAGE" ? incoming.id : conversationId,
      );
      actions.push(`report:${body.context.type}`);
      reported = true;
      return reply(route, success(report), 201);
    }
    if (path === "/api/reports")
      return reply(route, success({ items: reported ? [report] : [] }));
    if (path === "/api/reports/report-id") return reply(route, success(report));
    if (path === "/api/reports/report-id/status") {
      const body = request.postDataJSON();
      expect(body.version).toBe(sentAt);
      expect(Date.parse(body.endsAt)).toBeGreaterThan(Date.now());
      if (body.moderationAction !== "SUSPEND")
        return reply(route, { message: "Incorrect review" }, 422);
      reported = false;
      return reply(route, success({ ...report, status: "DA_XU_LY" }));
    }
    return reply(route, { message: "Unexpected API request" }, 404);
  });
  return {
    actions,
    staffDatingCalls,
    /** Switches the signed-in account's role; reload the page to apply it. */
    setRole: (next: NonNullable<ApiFixture["role"]>) => {
      role = next;
    },
    getCriteria: () => criteria,
    likeBack: () => {
      peerLiked = true;
      if (hasLiked && !blocked) {
        matched = true;
        announceMatch?.();
      }
    },
    staleMatchEvent: () => announceMatch?.(),
    recallOlderFromPeer: () => {
      olderMessage.body = null;
      announceRecall?.();
    },
    cancelFromPeer: () => {
      matched = false;
      hasLiked = false;
      peerLiked = false;
      announceCancellation?.();
    },
  };
}

async function openNotifications(page: Page) {
  await page
    .getByRole("button", { name: /^Thông báo nhanh,/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("link", { name: "Xem tất cả thông báo" }).click();
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByLabel("Mật khẩu").fill("test-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

test("coastal mobile navigation exposes account tools for a student", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const navigation = page.getByRole("navigation", {
    name: "Điều hướng chính",
  });
  await expect(
    navigation.getByRole("link", { includeHidden: false }),
  ).toHaveCount(4);
  await navigation.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  await expect(page.getByLabel("Tên hiển thị")).toBeVisible();
  await page.getByText("Công cụ tài khoản", { exact: true }).click();
  const tools = page.getByRole("navigation", { name: "Công cụ tài khoản" });
  await expect(
    tools.getByRole("link", { name: "Cài đặt tài khoản", exact: true }),
  ).toBeVisible();
  await expect(
    tools.getByRole("button", { name: "Đăng xuất", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Kiểm duyệt" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Quản trị" })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("coastal-tools-user.png"),
    fullPage: true,
    animations: "disabled",
  });
  await tools
    .getByRole("link", { name: "Cài đặt tài khoản", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Cài đặt tài khoản", exact: true }),
  ).toBeVisible();
});

for (const role of ["MODERATOR", "ADMIN"] as const) {
  for (const width of [390, 1440]) {
    test(`${role} sees only staff pages, without dating links, at ${width}px`, async ({
      page,
    }, info) => {
      await mockAuth(page);
      const fixture = await mockApi(page, { role });
      await page.setViewportSize({ width, height: 844 });
      await signIn(page);

      await expect(page).toHaveURL(/\/moderation$/);
      await expect(
        page.getByRole("heading", { name: "Kiểm duyệt", exact: true }),
      ).toBeVisible();
      const navigation = page.getByRole("navigation", {
        name: "Điều hướng chính",
      });
      const expected =
        role === "ADMIN"
          ? ["Kiểm duyệt", "Quản trị", "Cài đặt"]
          : ["Kiểm duyệt", "Cài đặt"];
      await expect(
        navigation.getByRole("link", { includeHidden: false }),
      ).toHaveText(expected);
      for (const name of ["Khám phá", "Lượt thích", "Trò chuyện", "Hồ sơ"])
        await expect(page.getByRole("link", { name, exact: true })).toHaveCount(
          0,
        );
      await expect(page.getByRole("button", { name: /Thông báo/ })).toHaveCount(
        0,
      );

      // The dating pages no longer exist for staff: every address lands on
      // the moderation page.
      for (const path of [
        "/discover",
        "/likes?tab=received",
        "/chat",
        "/profile",
        "/notifications",
      ]) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/moderation$/);
      }

      await navigation
        .getByRole("link", { name: "Cài đặt", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Cài đặt tài khoản", exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Danh sách đã chặn")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Vô hiệu hóa", exact: true }),
      ).toBeVisible();

      if (width === 390) {
        await page.getByText("Tài khoản", { exact: true }).click();
        await expect(
          page
            .getByRole("navigation", { name: "Công cụ tài khoản" })
            .getByRole("button", { name: "Đăng xuất", exact: true }),
        ).toBeVisible();
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`staff-shell-${role.toLowerCase()}-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
      expect(fixture.staffDatingCalls).toEqual([]);
    });
  }
}

async function mockRecovery(
  page: Page,
  options: {
    sendStatuses?: number[];
    passwordErrors?: string[];
    failFirstLogout?: boolean;
  } = {},
) {
  await mockAuth(page);
  await mockApi(page);
  const calls = { send: 0, verify: 0, update: 0, logout: 0 };
  await page.route("https://auth.pilot.test/auth/v1/recover*", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    expect(route.request().postDataJSON()).toMatchObject({ email: user.email });
    const status = options.sendStatuses?.[calls.send] ?? 200;
    calls.send++;
    return status === 200
      ? reply(route, {})
      : reply(
          route,
          {
            code:
              status === 429
                ? "over_email_send_rate_limit"
                : "unexpected_failure",
            message: "Request failed",
          },
          status,
          authVersionHeaders,
        );
  });
  await page.route("https://auth.pilot.test/auth/v1/verify", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    calls.verify++;
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ email: user.email, type: "recovery" });
    return body.token !== "123456"
      ? reply(
          route,
          { code: "otp_expired", message: "Token expired" },
          403,
          authVersionHeaders,
        )
      : reply(route, {
          access_token: "test-access-token",
          refresh_token: "test-refresh-token",
          expires_in: 3600,
          token_type: "bearer",
          user,
        });
  });
  await page.route("https://auth.pilot.test/auth/v1/user*", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    if (route.request().method() === "GET") return reply(route, user);
    const code = options.passwordErrors?.[calls.update];
    calls.update++;
    return code
      ? reply(
          route,
          {
            code,
            message: "Password rejected",
            ...(code === "weak_password"
              ? { weak_password: { reasons: ["length"] } }
              : {}),
          },
          422,
          authVersionHeaders,
        )
      : reply(route, user);
  });
  await page.route("https://auth.pilot.test/auth/v1/logout*", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    calls.logout++;
    return options.failFirstLogout && calls.logout === 1
      ? reply(route, { message: "Logout failed" }, 500)
      : reply(route, {});
  });
  return calls;
}

test("recovery requests OTP, handles password errors, and reports remote signout failure", async ({
  page,
}) => {
  const calls = await mockRecovery(page, {
    passwordErrors: ["same_password", "weak_password"],
    failFirstLogout: true,
  });
  await page.goto("/forgot-password");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gửi lại mã sau 60 giây" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await page.getByLabel("Mã khôi phục").fill("123456");
  await page.getByRole("button", { name: "Xác minh mã", exact: true }).click();
  await expect(page.getByLabel("Mật khẩu mới")).toBeVisible();
  await page.getByLabel("Mật khẩu mới").fill("New-password!123");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "phải khác mật khẩu hiện tại",
  );
  await page.getByLabel("Mật khẩu mới").fill("New-password!456");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(page.getByRole("alert")).toContainText("Mật khẩu chưa đủ mạnh");
  await page.getByLabel("Mật khẩu mới").fill("New-password!789");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Máy chủ chưa xác nhận đăng xuất hoàn tất",
  );
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Thử đăng xuất lại" }),
  ).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(
    "Mật khẩu đã đổi và bạn đã đăng xuất trên thiết bị này",
  );
  await page.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập", exact: true }),
  ).toBeVisible();
  expect(calls).toEqual({ send: 1, verify: 1, update: 3, logout: 1 });
});

for (const callbackLocation of ["?", "#"]) {
  test(`recovery expired callback ${callbackLocation} allows unused code and rejects wrong code`, async ({
    page,
  }, testInfo) => {
    const calls = await mockRecovery(page);
    await page.goto(
      `/reset-password${callbackLocation}error=access_denied&error_code=otp_expired&error_description=Expired`,
    );
    await expect(page.getByRole("alert")).toContainText(
      "đã hết hạn hoặc đã được dùng",
    );
    await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Gửi mã khôi phục", exact: true }),
    ).toBeEnabled();
    await expect(page).toHaveURL(/\/reset-password$/);
    await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
    await page.getByRole("button", { name: "Đã có mã? Nhập mã" }).click();
    await page.getByLabel("Mã khôi phục").fill("000000");
    await page
      .getByRole("button", { name: "Xác minh mã", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText(
      "không đúng, đã dùng hoặc đã hết hạn",
    );
    await expect(page.getByLabel("Mã khôi phục")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByLabel("Mã khôi phục")).toHaveAccessibleDescription(
      /Mã chưa hợp lệ/,
    );
    await page.screenshot({
      path: testInfo.outputPath("recovery-code-error.png"),
    });
    await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
    await page.getByLabel("Mã khôi phục").fill("123456");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByLabel("Mã khôi phục")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await page
      .getByRole("button", { name: "Xác minh mã", exact: true })
      .click();
    await expect(page.getByLabel("Mật khẩu mới")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(calls.send).toBe(0);
    expect(calls.update).toBe(0);
  });
}

test("recovery send failures and rate limits preserve a usable code form", async ({
  page,
}) => {
  const calls = await mockRecovery(page, {
    sendStatuses: [500, 429, 200, 500, 200],
  });
  await page.goto("/forgot-password");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Chưa gửi được mã khôi phục",
  );
  await expect(page.getByLabel("Mã khôi phục")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Bạn gửi yêu cầu quá nhanh",
  );
  await expect(
    page.getByRole("button", { name: "Gửi mã sau 60 giây" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Đã có mã? Nhập mã" }),
  ).toBeEnabled();
  await page.clock.fastForward(60_000);
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gửi lại mã sau 60 giây" }),
  ).toBeDisabled();
  await page.clock.fastForward(60_000);
  await page.getByRole("button", { name: "Gửi lại mã", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Chưa gửi được mã khôi phục",
  );
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Gửi lại mã", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Gửi lại mã", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Gửi lại mã sau 60 giây" }),
  ).toBeDisabled();
  expect(calls.send).toBe(5);
});

test("recovery cannot use an ordinary signed-in session to show a password form", async ({
  page,
}) => {
  const calls = await mockRecovery(page);
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  await page.goto("/reset-password?type=recovery");
  await expect(page.getByLabel("Email sinh viên (.edu.vn)")).toBeVisible();
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Gửi mã khôi phục", exact: true }),
  ).toBeEnabled();
  expect(calls.update).toBe(0);
});

test("recovery grant expires and is not restored by reloading a normal session", async ({
  page,
}) => {
  await mockRecovery(page);
  await page.goto("/forgot-password");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByRole("button", { name: "Đã có mã? Nhập mã" }).click();
  await page.getByLabel("Mã khôi phục").fill("123456");
  await page.getByRole("button", { name: "Xác minh mã", exact: true }).click();
  await expect(page.getByLabel("Mật khẩu mới")).toBeVisible();
  await page.getByLabel("Mật khẩu mới").fill("Unsubmitted-password!123");
  await page.reload();
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await expect(page.getByText(/mã cũ đã được dùng/)).toBeVisible();
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await page.getByLabel("Mã khôi phục").fill("123456");
  await page.getByRole("button", { name: "Xác minh mã", exact: true }).click();
  await expect(page.getByLabel("Mật khẩu mới")).toBeVisible();
  await expect(page.getByLabel("Mật khẩu mới")).toHaveValue("");
  await page.getByLabel("Mật khẩu mới").fill("Unsubmitted-password!456");
  await page.clock.fastForward(10 * 60_000);
  await expect(page.getByRole("alert")).toContainText(
    "Phiên khôi phục đã hết hạn",
  );
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Gửi mã khôi phục", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Đã có mã? Nhập mã" }),
  ).toBeEnabled();
});

test("recovery accepts a valid legacy recovery link event", async ({
  page,
}) => {
  const calls = await mockRecovery(page);
  await page.route(
    "https://auth.pilot.test/auth/v1/token?grant_type=pkce",
    (route) => {
      if (route.request().method() === "OPTIONS") return reply(route, {});
      expect(route.request().postDataJSON()).toMatchObject({
        auth_code: "test-recovery-code",
        code_verifier: expect.any(String),
      });
      return reply(route, {
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        expires_in: 3600,
        token_type: "bearer",
        user,
      });
    },
  );
  await page.goto("/forgot-password");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page
    .getByRole("button", { name: "Gửi mã khôi phục", exact: true })
    .click();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  await page.goto("/reset-password?code=test-recovery-code");
  await expect(page.getByLabel("Mật khẩu mới")).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel("Mật khẩu mới").fill("New-password!123");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Đã đổi mật khẩu và đăng xuất",
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(calls.update).toBe(1);
  expect(calls.logout).toBe(1);
});

test("pending email confirmation stays outside the pilot", async ({ page }) => {
  await mockAuth(page);
  await mockApi(page);
  await page.goto("/register");
  const consent = page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ });
  await expect(consent).not.toBeChecked();
  await page.getByText("Điều khoản sử dụng", { exact: true }).click();
  await expect(page.getByText(/Dùng email sinh viên/)).toBeVisible();
  await page.getByText("Quy tắc cộng đồng", { exact: true }).click();
  await expect(page.getByText("Tôn trọng nhau.")).toBeVisible();
  await consent.check();
  await page.getByLabel("Họ và tên").fill("Nguyễn Văn A");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2000");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByLabel("Mật khẩu").fill("test-password");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Xác minh email sinh viên" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Kiểm tra hộp thư trường và thư rác/),
  ).toBeVisible();
  await expect(page.getByLabel("Mã xác minh")).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(
    page.getByText(/Nếu đã xác minh email trước đó, hãy đăng nhập/),
  ).toBeVisible();
  await page.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập", exact: true }),
  ).toBeVisible();
});

for (const response of [
  "obfuscated",
  "user_already_exists",
  "email_exists",
] as const) {
  test(`registration rejects already registered email: ${response}`, async ({
    page,
  }) => {
    await mockAuth(page);
    let signupCalls = 0;
    await page.route("https://auth.pilot.test/auth/v1/signup*", (route) => {
      if (route.request().method() === "OPTIONS") return reply(route, {});
      signupCalls++;
      if (signupCalls > 1)
        return reply(route, {
          ...user,
          email: "new-student@gm.uit.edu.vn",
          email_confirmed_at: null,
          identities: [
            { id: studentId, user_id: studentId, provider: "email" },
          ],
        });
      if (response === "obfuscated")
        return reply(route, {
          ...user,
          email_confirmed_at: null,
          identities: [],
        });
      if (response === "email_exists")
        return reply(
          route,
          { error_code: response, msg: "User already registered" },
          400,
        );
      return reply(
        route,
        { code: response, message: "User already registered" },
        400,
        {
          "X-Supabase-Api-Version": "2024-01-01",
          "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
        },
      );
    });
    await page.goto("/register");
    await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
    await page.getByLabel("Họ và tên").fill("Nguyễn Văn A");
    await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2000");
    await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
    await page.getByLabel("Mật khẩu").fill("test-password");
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Email này đã được đăng ký. Vui lòng đăng nhập hoặc đặt lại mật khẩu.",
    );
    await expect(
      page.getByRole("heading", { name: "Tạo tài khoản" }),
    ).toBeVisible();
    await expect(page.getByLabel("Mã xác minh")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Gửi lại mã/ })).toHaveCount(
      0,
    );
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Đăng nhập", exact: true }),
    ).toHaveAttribute("href", "/login");
    await expect(
      page.getByRole("link", { name: "Quên mật khẩu?" }),
    ).toHaveAttribute("href", "/forgot-password");

    await page
      .getByLabel("Email sinh viên (.edu.vn)")
      .fill("new-student@gm.uit.edu.vn");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Quên mật khẩu?" }),
    ).toHaveCount(0);
    await page.getByLabel("Mật khẩu").fill("test-password");
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(
      page.getByRole("heading", { name: "Xác minh email sinh viên" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Gửi lại mã sau \d+ giây$/ }),
    ).toBeDisabled();
    expect(signupCalls).toBe(2);
  });
}

test("pending invited signup with empty identities can verify its email", async ({
  page,
}) => {
  await mockAuth(page);
  await page.route("https://auth.pilot.test/auth/v1/signup*", (route) =>
    route.request().method() === "OPTIONS"
      ? reply(route, {})
      : reply(route, {
          ...user,
          email_confirmed_at: null,
          invited_at: sentAt,
          identities: [],
        }),
  );
  await page.goto("/register");
  await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
  await page.getByLabel("Họ và tên").fill("Nguyễn Văn A");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2000");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByLabel("Mật khẩu").fill("test-password");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Xác minh email sinh viên" }),
  ).toBeVisible();
  await expect(page.getByLabel("Mã xác minh")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Gửi lại mã sau \d+ giây$/ }),
  ).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("pilot signs in, finds a match, sends chat, and moderates a report", async ({
  page,
}) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  const hidden = page.getByRole("checkbox", { name: "Ẩn hồ sơ khỏi Khám phá" });
  await expect(hidden).toBeChecked();
  await hidden.uncheck();
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã lưu hồ sơ\./)).toBeVisible();
  await page.getByRole("link", { name: "Khám phá" }).click();
  await expect(page.getByRole("button", { name: "Thích" })).toBeInViewport();
  await page.getByRole("button", { name: "Thích" }).click();
  await expect(page.getByText(/^Đã thích .+ghép đôi/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await openNotifications(page);
  await page.getByRole("button", { name: /Kết nối mới/ }).click();
  await expect(page).toHaveURL(new RegExp(conversationId));
  await page.getByLabel("Tin nhắn mới").fill("Chào bạn An!");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByRole("log")).toContainText("Chào bạn An!");
  await page.getByRole("button", { name: "Báo cáo hội thoại" }).click();
  await page.getByLabel("Ghi chú (tùy chọn)").fill("Phiền trong chat");
  await page.getByRole("button", { name: "Gửi báo cáo" }).click();
  await expect(page.getByText("Đã gửi báo cáo.")).toBeVisible();

  // A moderator, who has no dating pages of their own, handles the report.
  fixture.setRole("MODERATOR");
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/moderation$/);
  await page.getByRole("button", { name: /Quấy rối/ }).click();
  await page.getByLabel("Quyết định").selectOption("SUSPEND");
  await page.getByLabel("Tạm khóa đến", { exact: true }).fill("01/01/2099");
  await page.getByLabel("Hết tạm khóa lúc").fill("12:00");
  await page
    .getByLabel("Lý do xử lý")
    .fill("Xác nhận vi phạm qua nội dung cuộc trò chuyện");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã lưu quyết định.")).toBeVisible();
});

test("registration validates the .edu.vn email and adult birth date before calling Auth", async ({
  page,
}) => {
  const signupRequests: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes("/auth/v1/signup")
    )
      signupRequests.push(request.url());
  });
  await mockAuth(page);
  await page.goto("/register");
  await page.getByLabel("Họ và tên").fill("Nguyễn Văn A");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2020");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill("student@gmail.com");
  await page.getByLabel("Mật khẩu").fill("test-password");
  const submit = page.getByRole("button", { name: "Tạo tài khoản" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText(
    "Vui lòng dùng email sinh viên có đuôi .edu.vn",
  );
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByLabel("Mật khẩu").fill("test-password");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("18");
  // The date reads dd/mm/yyyy in any browser language: digits get their slashes.
  const birthDate = page.getByLabel("Ngày sinh", { exact: true });
  await birthDate.fill("31022004");
  await expect(birthDate).toHaveValue("31/02/2004");
  await expect(birthDate).toHaveAttribute("placeholder", "dd/mm/yyyy");
  await expect(
    page.getByRole("button", { name: "Mở lịch – Ngày sinh" }),
  ).toBeVisible();
  await page.getByLabel("Mật khẩu").fill("test-password");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText(
    "Vui lòng nhập ngày sinh hợp lệ.",
  );
  await birthDate.fill("01/01/2000");
  await page.getByLabel("Mật khẩu").fill("test-password");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("đồng ý với điều khoản");
  expect(signupRequests).toEqual([]);
});

test("student cannot open the moderator route and can sign out", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Khám phá" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kiểm duyệt" })).toHaveCount(0);
  await page.goto("/moderation");
  await expect(page).toHaveURL(/\/discover$/);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
});

test("server denial keeps the confirmed user out of the pilot", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { admissionStatus: 403 });
  await signIn(page);
  await expect(page.getByRole("alert")).toContainText(
    "Tài khoản chưa đủ điều kiện",
  );
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toHaveCount(0);
});

test("expired session returns to sign-in when refresh is refused", async ({
  page,
}) => {
  await mockAuth(page, { expired: true });
  await mockApi(page, { admissionStatus: 401 });
  await signIn(page);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("alert")).toContainText(
    "Phiên đăng nhập đã hết hạn",
  );
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("discovery swipe prevents duplicate requests, keeps a failed card and retries", async ({
  page,
}, info) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER" });
  let attempts = 0;
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    `https://api.pilot.test/api/interactions/${otherId}/like`,
    async (route) => {
      if (route.request().method() === "OPTIONS") return reply(route, {});
      attempts++;
      if (attempts === 1) {
        await pending;
        return reply(route, { message: "Temporary failure" }, 503);
      }
      return route.fallback();
    },
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  const card = page.locator(".swipe-card");
  const like = page.getByRole("button", { name: "Thích Bạn An", exact: true });
  const skip = page.getByRole("button", { name: "Bỏ qua Bạn An", exact: true });
  for (const action of [
    like,
    skip,
    page.getByRole("button", { name: "Xem hồ sơ Bạn An", exact: true }),
  ]) {
    await expect(action).toBeInViewport();
    const bounds = await action.boundingBox();
    const nav = await page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .boundingBox();
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(nav!.y);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("swipe-pilot-mobile.png"),
    fullPage: true,
  });
  async function swipeRight() {
    const bounds = await card.boundingBox();
    const x = bounds!.x + bounds!.width / 2;
    const y = bounds!.y + bounds!.height / 3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 140, y, { steps: 8 });
    await page.mouse.up();
  }
  await swipeRight();
  await expect.poll(() => attempts).toBe(1);
  await expect(like).toBeDisabled();
  await expect(skip).toBeDisabled();
  await swipeRight();
  expect(attempts).toBe(1);
  release();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  await expect(like).toBeEnabled();
  expect(fixture.actions).toEqual([]);
  await like.click();
  await expect(page.getByText(/^Đã thích .+ghép đôi/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toHaveCount(0);
  expect(attempts).toBe(2);
  expect(fixture.actions).toEqual(["like"]);
});

test("discovery validates and persists criteria, lets a user skip or block, and handles an empty feed", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions, getCriteria } = await mockApi(page, {
    role: "USER",
    additionalCandidate: true,
  });
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Đã xác thực email sinh viên", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
  const filters = page.getByRole("dialog");
  await filters.getByLabel("Tuổi tối thiểu").fill("25");
  await filters.getByLabel("Tuổi tối đa").fill("19");
  await filters.getByRole("button", { name: "Áp dụng" }).click();
  await expect(filters.getByRole("alert")).toHaveText(
    "Tuổi tối đa phải từ tuổi tối thiểu trở lên.",
  );
  expect(actions).toEqual([]);
  await filters.getByRole("button", { name: "Đặt lại" }).click();
  await expect(filters.getByLabel("Tuổi tối thiểu")).toHaveValue("18");
  await filters.getByLabel("Tuổi tối đa").fill("24");
  await filters.getByLabel("Giới tính muốn gặp").selectOption("Nữ");
  await expect(
    filters.locator('datalist option[value="Công nghệ thông tin"]'),
  ).toHaveCount(1);
  await filters.getByLabel("Khoa muốn gặp").fill("CNTT");
  await filters.getByLabel("Khóa muốn gặp").fill("K2022");
  await filters.getByRole("button", { name: "Áp dụng" }).click();
  await expect(filters).toHaveCount(0);
  expect(getCriteria()).toEqual({
    minAge: 18,
    maxAge: 24,
    preferredGender: "Nữ",
    preferredFaculty: "CNTT",
    preferredCohort: "K2022",
    interestIds: [],
    verifiedOnly: true,
  });

  await page.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(page.getByText("Đã bỏ qua hồ sơ.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Bạn Bình[ ,]+24/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Xem hồ sơ Bạn Bình", exact: true })
    .click();
  await page.getByRole("button", { name: "Chặn", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Chặn Bạn Bình?" });
  await confirm.getByRole("button", { name: "Hủy" }).click();
  await expect(confirm).toHaveCount(0);
  expect(actions).toEqual(["criteria", "skip"]);

  await page
    .getByRole("button", { name: "Xem hồ sơ Bạn Bình", exact: true })
    .click();
  await page.getByRole("button", { name: "Chặn", exact: true }).click();
  await confirm.getByRole("button", { name: "Chặn", exact: true }).click();
  await expect(page.getByText("Đã chặn hồ sơ.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bạn đã xem hết hồ sơ phù hợp" }),
  ).toBeVisible();
  expect(actions).toEqual(["criteria", "skip", "block"]);
});

test("profile shows account facts as read-only text, shows partial save and persists interests on retry", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER", failInterestSave: true });
  await signIn(page);
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  const account = page.getByRole("complementary", {
    name: "Xem trước và tài khoản",
  });
  await expect(account).toContainText(user.email);
  await expect(account).toContainText("Đã xác thực");
  await expect(
    account.getByText("gm.uit.edu.vn", { exact: true }),
  ).toBeVisible();
  const shareSchool = page.getByRole("checkbox", {
    name: "Trường (tên miền email)",
  });
  await expect(shareSchool).not.toBeChecked();
  await shareSchool.check();
  await expect(shareSchool).toBeChecked();
  await expect(page.getByLabel("Họ và tên")).toHaveCount(0);
  await expect(page.getByLabel("Ngày sinh")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Gửi yêu cầu sửa" }),
  ).toHaveCount(0);
  await page
    .getByLabel("Giới thiệu bản thân")
    .fill("Mình muốn gặp bạn cùng khoa");
  await page.getByRole("checkbox", { name: "Sách", exact: true }).check();
  const hidden = page.getByRole("checkbox", { name: "Ẩn hồ sơ khỏi Khám phá" });
  await expect(hidden).toBeChecked();
  await hidden.uncheck();
  const save = page.getByRole("button", { name: "Lưu hồ sơ" });
  await save.click();
  await expect(page.getByRole("alert")).toContainText(
    "Sở thích chưa được lưu.",
  );
  await save.click();
  await expect(page.getByText(/Đã lưu hồ sơ\./)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Giới thiệu bản thân")).toHaveValue(
    "Mình muốn gặp bạn cùng khoa",
  );
  await expect(
    page.getByRole("checkbox", { name: "Sách", exact: true }),
  ).toBeChecked();
  await expect(hidden).not.toBeChecked();
});

test("chat marks incoming read, loads history, retries send, reports a message and keeps history after a block", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions, recallOlderFromPeer } = await mockApi(page, {
    role: "USER",
    chatWithHistory: true,
  });
  await signIn(page);
  await openNotifications(page);
  const notification = page.getByRole("button", { name: /Kết nối mới/ });
  await expect(notification).toContainText("Chưa đọc");
  await notification.click();
  await expect(page).toHaveURL(new RegExp(conversationId));
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  await expect.poll(() => actions).toContain("chat-read");
  const older = page.getByRole("button", { name: "Xem tin nhắn cũ hơn" });
  await older.click();
  await expect(page.getByRole("log")).toContainText("Tin nhắn trước đó");
  await expect(older).toHaveCount(0);
  recallOlderFromPeer();
  await expect(page.getByRole("log")).not.toContainText("Tin nhắn trước đó");
  await expect(page.getByRole("log")).toContainText("Tin nhắn đã thu hồi");

  const composer = page.getByLabel("Tin nhắn mới");
  const send = page.getByRole("button", { name: "Gửi", exact: true });
  const oversized = "😀".repeat(1001);
  await composer.fill(oversized);
  await send.click();
  await expect(page.getByRole("alert")).toContainText("1.000 ký tự");
  await expect(composer).toHaveValue(oversized);
  await composer.fill("Chào lại bạn!");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Vui lòng thử lại");
  await expect(composer).toHaveValue("Chào lại bạn!");
  await send.click();
  await expect(page.getByRole("log")).toContainText("Chào lại bạn!");
  await expect(composer).toHaveValue("");
  await page.getByRole("button", { name: "Thu hồi tin nhắn" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Thu hồi", exact: true })
    .click();
  await expect(page.getByRole("log")).not.toContainText("Chào lại bạn!");
  expect(actions).toContain("recall-chat-message");

  const incoming = page
    .getByRole("log")
    .getByRole("button", { name: "Báo cáo tin nhắn" })
    .last();
  await incoming.click();
  await page.getByRole("button", { name: "Gửi báo cáo" }).click();
  await expect(page.getByText("Đã gửi báo cáo.")).toBeVisible();
  expect(actions).toContain("report:MESSAGE");
  await page.getByRole("button", { name: "Chặn", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chặn", exact: true })
    .click();
  await expect(page.getByText("Hội thoại đã đóng.")).toBeVisible();
  await expect(composer).toHaveCount(0);
  await expect(page.getByRole("log")).toContainText("Chào từ An");

  await openNotifications(page);
  await expect(notification).toContainText("Đã đọc");
  await expect(page.getByText("0 chưa đọc")).toBeVisible();
  expect(
    actions.filter((action) => action === "notification-read"),
  ).toHaveLength(1);
});

test("reconnection waits for both fresh likes, reuses history, and unblock never reactivates chat", async ({
  page,
}, info) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER", chatWithHistory: true });
  await signIn(page);
  await page.getByRole("link", { name: /Trò chuyện/ }).click();
  await page.getByRole("link", { name: /Bạn An/ }).click();
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  await page.getByRole("button", { name: "Hủy kết nối", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Hủy", exact: true })
    .click();
  expect(fixture.actions).not.toContain("unmatch");
  await page.getByRole("button", { name: "Hủy kết nối", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận hủy kết nối" }).click();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  const reconnect = page.getByRole("button", {
    name: "Kết nối lại",
    exact: true,
  });
  await expect(reconnect).toBeEnabled();
  fixture.staleMatchEvent();
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toHaveCount(0);
  await reconnect.click();
  await expect(
    page.getByRole("button", { name: "Đang chờ kết nối lại" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("pending-reconnect.png"),
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Đang chờ kết nối lại" }),
  ).toBeDisabled();
  await expect
    .poll(() => fixture.actions.filter((action) => action === "like").length)
    .toBe(1);
  fixture.likeBack();
  await expect(page.getByLabel("Tin nhắn mới")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${conversationId}$`));
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Chặn", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chặn", exact: true })
    .click();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await expect(reconnect).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Bỏ chặn", exact: true }).click();
  await expect(reconnect).toBeEnabled();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  await reconnect.click();
  await expect(
    page.getByRole("button", { name: "Đang chờ kết nối lại" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
});

test("missing relationship permissions never expose reconnect or unblock", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, {
    role: "USER",
    chatWithHistory: true,
    omitRelationshipFlags: true,
  });
  await signIn(page);
  await page.getByRole("link", { name: /Trò chuyện/ }).click();
  await page.getByRole("link", { name: /Bạn An/ }).click();
  await page.getByRole("button", { name: "Hủy kết nối", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận hủy kết nối" }).click();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Kết nối lại", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Bỏ chặn", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("log")).toContainText("Chào từ An");
});

test("peer cancellation closes the match banner and ignores a delayed created event", async ({
  page,
}) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER", chatWithHistory: true });
  await signIn(page);
  await page.getByRole("link", { name: /Trò chuyện/ }).click();
  await page.getByRole("link", { name: /Bạn An/ }).click();
  await expect(page.getByLabel("Tin nhắn mới")).toBeVisible();
  fixture.staleMatchEvent();
  const banner = page.getByRole("button", { name: "Bắt đầu trò chuyện" });
  await expect(banner).toBeVisible();
  fixture.cancelFromPeer();
  await expect(banner).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Kết nối lại", exact: true }),
  ).toBeEnabled();
  fixture.staleMatchEvent();
  await expect(page.getByLabel("Tin nhắn mới")).toHaveCount(0);
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole("log")).toContainText("Chào từ An");
});

test("locked students see their sanction and can appeal and request deletion without reactivating", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  const submissions: object[] = [];
  await page.route("https://api.pilot.test/api/account/status", (route) =>
    route.request().method() === "OPTIONS"
      ? reply(route, {})
      : reply(
          route,
          success({
            id: studentId,
            role: "USER",
            email: user.email,
            verified: true,
            emailVerified: true,
            accountStatus: "TAM_KHOA",
            deactivated: true,
            canReactivate: false,
            restrictionReason: "Nội dung lặp lại",
            restrictionEndsAt: "2027-01-21T10:00:00.000Z",
          }),
        ),
  );
  await page.route("https://api.pilot.test/api/account/requests", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return reply(route, {});
    expect(request.headers()["authorization"]).toBe("Bearer test-access-token");
    if (request.method() === "POST") {
      submissions.push(request.postDataJSON());
      return reply(route, success({ id: matchId }), 201);
    }
    return reply(
      route,
      success(
        submissions.map((entry, i) => ({
          ...entry,
          id: i ? secondId : matchId,
          createdAt: sentAt,
          closedAt: null,
          response: null,
        })),
      ),
    );
  });
  await signIn(page);
  await expect(page.getByText(/Nội dung lặp lại/)).toBeVisible();
  await expect(page.getByText(/21\/01\/2027/)).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByLabel("Mật khẩu xác nhận")).toHaveCount(0);
  const help = page.getByRole("link", { name: "Liên hệ hỗ trợ" });
  await expect(help).toHaveAttribute(
    "href",
    /^https:\/\/support\.pilot\.test\/?$/,
  );
  await expect(help).toHaveAttribute("rel", /noreferrer/);
  await page.getByRole("button", { name: "Khiếu nại quyết định" }).click();
  await page.getByLabel("Nội dung khiếu nại").fill("Xin kiểm tra lại.");
  await page.getByRole("button", { name: "Gửi khiếu nại" }).click();
  await expect(page.getByText("Khiếu nại đang chờ xử lý.")).toBeVisible();
  await page.getByRole("button", { name: "Yêu cầu xóa tài khoản" }).click();
  await page.getByRole("button", { name: "Gửi yêu cầu xóa" }).click();
  await expect(
    page.getByText("Yêu cầu xóa tài khoản đang chờ xử lý."),
  ).toBeVisible();
  expect(submissions).toEqual([
    { kind: "APPEAL", message: "Xin kiểm tra lại." },
    { kind: "DELETION", confirm: true },
  ]);
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("deactivated account reauthenticates and reactivates outside the shell", async ({
  page,
}) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER", deactivated: true });
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Kích hoạt lại tài khoản" }),
  ).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("Mật khẩu xác nhận").fill("test-password");
  await page
    .getByRole("button", { name: "Kích hoạt lại", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Khám phá" })).toBeVisible();
  expect(fixture.actions).toContain("reactivate");
});
test("chat deep link loads outside the first fifty conversations and shows read receipts", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, {
    role: "USER",
    chatWithHistory: true,
    omitChatFromList: true,
  });
  await signIn(page);
  await page.goto(`/chat/${conversationId}`);
  await expect(page.getByRole("log")).toContainText("Chào từ An");
  await page.getByLabel("Tin nhắn mới").fill("Tin nhắn sâu");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByText("Đã xem", { exact: true })).toBeVisible();
  await page.getByLabel("Tin nhắn mới").fill("Cùng thời điểm");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByRole("log")).toContainText("Cùng thời điểm");
  await expect(page.getByText("Đã xem", { exact: true })).toHaveCount(1);
});
test("chat hides and restores for the current account", async ({ page }) => {
  await mockAuth(page);
  const fixture = await mockApi(page, { role: "USER", chatWithHistory: true });
  await signIn(page);
  await page.goto(`/chat/${conversationId}`);
  await page.getByRole("button", { name: "Ẩn hội thoại", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByRole("button", { name: "Hội thoại đã ẩn" }).click();
  await expect(page.getByRole("link", { name: /Bạn An/ })).toBeVisible();
  await page.getByRole("button", { name: "Hiện lại hội thoại" }).click();
  await expect(page.getByRole("link", { name: /Bạn An/ })).toHaveCount(0);
  expect(fixture.actions).toEqual(
    expect.arrayContaining(["hide-chat", "restore-chat"]),
  );
});
test("profile and student navigation are accessible at mobile width", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  await expect(page.getByLabel("Tên hiển thị")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("profile-mobile.png"),
    fullPage: true,
  });
});

test("OTP starts a cooldown on signup, resends after expiry, and verifies the email", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  let attempts = 0;
  let resent = 0;
  await page.route("https://auth.pilot.test/auth/v1/resend*", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    resent++;
    if (resent === 1)
      return reply(route, { message: "Email sending failed" }, 500);
    return reply(route, {});
  });
  await page.route("https://auth.pilot.test/auth/v1/verify", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    attempts++;
    if (attempts === 1)
      return reply(
        route,
        { message: "Token has expired", code: "otp_expired" },
        403,
      );
    expect(route.request().postDataJSON()).toMatchObject({
      email: user.email,
      token: "123456",
      type: "signup",
    });
    return reply(route, {
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 3600,
      token_type: "bearer",
      user,
    });
  });
  await page.goto("/register");
  await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
  await page.getByLabel("Họ và tên").fill("Nguyễn Văn A");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2000");
  await page.getByLabel("Email sinh viên (.edu.vn)").fill(user.email);
  await page.getByLabel("Mật khẩu").fill("test-password");
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  const resendButton = page.getByRole("button", { name: /^Gửi lại mã/ });
  await expect(resendButton).toHaveText("Gửi lại mã sau 60 giây");
  await expect(resendButton).toBeDisabled();
  expect(resent).toBe(0);
  await page.getByLabel("Mã xác minh").fill("000000");
  await page
    .getByRole("button", { name: "Xác minh email", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Mã không đúng hoặc đã hết hạn",
  );
  await page.clock.fastForward(59_000);
  await expect(resendButton).toHaveText("Gửi lại mã sau 1 giây");
  await expect(resendButton).toBeDisabled();
  await page.clock.fastForward(1_000);
  await expect(resendButton).toHaveText("Gửi lại mã");
  await expect(resendButton).toBeEnabled();
  await resendButton.click();
  await expect.poll(() => resent).toBe(1);
  await expect(page.getByRole("alert")).toContainText(
    "Chưa gửi lại được mã. Vui lòng thử lại sau.",
  );
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(resendButton).toHaveText("Gửi lại mã");
  await expect(resendButton).toBeEnabled();
  await resendButton.click();
  await expect.poll(() => resent).toBe(2);
  await expect(resendButton).toHaveText("Gửi lại mã sau 60 giây");
  await expect(resendButton).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(
    "Yêu cầu gửi mã đã được tiếp nhận",
  );
  await page.clock.fastForward(120_000);
  await expect(resendButton).toHaveText("Gửi lại mã");
  await expect(resendButton).toBeEnabled();
  await page.getByLabel("Mã xác minh").fill("123456");
  await page
    .getByRole("button", { name: "Xác minh email", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hồ sơ của tôi" }),
  ).toBeVisible();
});

test("admin responds to an appeal without changing account status", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  let reviewed = false;
  await page.route("https://api.pilot.test/api/admin/accounts*", (route) =>
    route.request().method() === "OPTIONS"
      ? reply(route, {})
      : reply(route, success({ items: [], total: 0 })),
  );
  await page.route(
    "https://api.pilot.test/api/account/requests/**",
    (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return reply(route, {});
      if (request.method() === "POST") {
        expect(new URL(request.url()).pathname).toBe(
          "/api/account/requests/" + matchId + "/respond",
        );
        expect(request.postDataJSON()).toEqual({ response: "Đã xem xét lại." });
        reviewed = true;
        return reply(route, success({ id: matchId }));
      }
      return reply(
        route,
        success(
          reviewed
            ? []
            : [
                {
                  id: matchId,
                  studentId: otherId,
                  kind: "APPEAL",
                  message: "Xin kiểm tra lại.",
                  createdAt: sentAt,
                },
              ],
        ),
      );
    },
  );
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  await page.getByRole("button", { name: "Yêu cầu hỗ trợ" }).click();
  await expect(page.getByText("Xin kiểm tra lại.")).toBeVisible();
  await page.getByRole("button", { name: "Phản hồi", exact: true }).click();
  await page.getByLabel("Phản hồi cho người gửi").fill("Đã xem xét lại.");
  await page.getByRole("button", { name: "Gửi và đóng yêu cầu" }).click();
  await expect(
    page.getByText("Không có yêu cầu nào đang chờ xử lý."),
  ).toBeVisible();
  expect(reviewed).toBe(true);
});

test("admin sees masked accounts, looks one up by email or ID and saves the settings version", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  let settingsVersion = 1;
  const lookups: object[] = [];
  const accountUrls: string[] = [];
  const account = {
    id: otherId,
    email: "a***@gm.uit.edu.vn",
    role: "USER",
    accountStatus: "HOAT_DONG",
    deactivatedAt: null,
  };
  await page.route("https://api.pilot.test/api/admin/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (path.startsWith("/api/admin/accounts")) accountUrls.push(url.href);
    if (path === "/api/admin/accounts" && method === "GET")
      return reply(
        route,
        success({
          items: [account, { ...account, id: secondId }],
          total: 2,
        }),
      );
    if (path === "/api/admin/accounts/lookup" && method === "POST") {
      const body = route.request().postDataJSON();
      lookups.push(body);
      const found = body.id !== matchId;
      return reply(
        route,
        success({
          items: found ? [{ ...account, ...body }] : [],
          total: found ? 1 : 0,
        }),
      );
    }
    if (path === "/api/admin/roster" || path.startsWith("/api/admin/identity"))
      throw new Error(`Removed admin endpoint called: ${path}`);
    if (path === "/api/admin/settings") {
      if (method === "PUT") {
        const body = route.request().postDataJSON();
        expect(body).toMatchObject({
          version: 1,
          communityRules: "Tôn trọng nhau.",
        });
        expect(body).not.toHaveProperty("signupsOpen");
        expect(body).not.toHaveProperty("emailDomains");
        settingsVersion++;
      }
      return reply(
        route,
        success({
          version: settingsVersion,
          communityRules: "Tôn trọng nhau.",
        }),
      );
    }
    if (path === "/api/admin/semesters")
      return reply(route, success({ items: [] }));
    return reply(route, { message: "Unexpected admin request" }, 404);
  });
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  for (const code of ["#222222", "#555555"]) {
    await expect(
      page.getByRole("cell", {
        name: `a***@gm.uit.edu.vn ${code}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Chỉnh sửa tài khoản a***@gm.uit.edu.vn ${code}`,
        exact: true,
      }),
    ).toBeVisible();
  }
  await expect(page.getByText("Bạn An")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Sinh viên", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".topbar .brand")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("heading", { name: "Quản trị", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-accounts-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  const search = page.getByLabel("Tìm theo email đầy đủ hoặc ID tài khoản");
  const submit = page.getByRole("button", { name: "Tìm", exact: true });
  for (const partial of ["an", "a***@gm.uit.edu.vn", "#222222"]) {
    await search.fill(partial);
    await submit.click();
    await expect(page.getByRole("alert")).toHaveText(
      "Nhập đầy đủ email hoặc ID tài khoản.",
    );
  }
  expect(lookups).toEqual([]);
  await search.fill(" An@gm.uit.edu.vn ");
  await submit.click();
  await expect(
    page.getByRole("cell", { name: "an@gm.uit.edu.vn #222222", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(lookups.at(-1)).toEqual({ email: "an@gm.uit.edu.vn" });
  await search.fill(otherId);
  await submit.click();
  await expect(
    page.getByRole("cell", { name: "a***@gm.uit.edu.vn #222222", exact: true }),
  ).toBeVisible();
  expect(lookups.at(-1)).toEqual({ id: otherId });
  await page.screenshot({
    path: info.outputPath("admin-account-lookup.png"),
    fullPage: true,
    animations: "disabled",
  });
  await search.fill(matchId);
  await submit.click();
  await expect(
    page.getByText("Không có tài khoản với email hoặc ID này."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Xem tất cả" }).click();
  await expect(page.getByText("2 tài khoản", { exact: true })).toBeVisible();
  expect(accountUrls.join()).not.toMatch(/@|%40|email/);
  await page.getByRole("button", { name: "Cấu hình", exact: true }).click();
  await expect(page.getByText(/Đăng ký luôn mở/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Mở đăng ký" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Lưu cấu hình" }).click();
  await expect(page.getByText("Phiên bản 2")).toBeVisible();
  await page.getByRole("heading", { name: "Quản trị", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-settings-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".topbar .brand")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("heading", { name: "Quản trị", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("admin renders all ten analytics reports and exports applied filters", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  let exported = "";
  await page.route("https://api.pilot.test/api/admin/**", (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return reply(route, {});
    if (url.pathname === "/api/admin/accounts")
      return reply(route, success({ items: [], total: 0 }));
    if (url.pathname === "/api/admin/semesters")
      return reply(route, success({ items: [] }));
    if (url.pathname === "/api/admin/analytics/export") {
      exported = url.search;
      return route.fulfill({
        status: 200,
        body: "report,value\nregistered,10",
        contentType: "text/csv",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
    if (url.pathname === "/api/admin/analytics")
      return reply(
        route,
        success({
          asOf: sentAt,
          coverageStart: "2026-01-01",
          summary: {
            registered: 10,
            verified: 8,
            likes: 4,
            firstMatches: 1,
            reconnections: 0,
            conversations: 1,
            activeUsers: 3,
            matchRate: 0.25,
          },
          reports: Array.from({ length: 10 }, (_, i) => ({
            key: `report${i}`,
            title: `Báo cáo số ${i + 1}`,
            rows: [{ faculty: "KHMT", count: i + 1 }],
          })),
        }),
      );
    return reply(route, {}, 404);
  });
  await signIn(page);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Thống kê", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Báo cáo số/ })).toHaveCount(
    10,
  );
  await expect(
    page.getByText(
      /^Tính đến \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} · từ \d{2}\/\d{2}\/\d{4}$/,
    ),
  ).toBeVisible();
  await page.getByLabel("Đến ngày", { exact: true }).fill("31/12/2025");
  await page.getByLabel("Từ ngày", { exact: true }).fill("01/01/2026");
  await page.getByRole("button", { name: "Áp dụng bộ lọc thống kê" }).click();
  await expect(
    page.getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Đến ngày", { exact: true }).fill("");
  await page.getByLabel("Khoa", { exact: true }).fill("KHMT");
  await page.getByRole("button", { name: "Áp dụng bộ lọc thống kê" }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Tải CSV theo bộ lọc đang áp dụng" })
    .click();
  expect((await download).suggestedFilename()).toBe(
    "student-dating-analytics.csv",
  );
  expect(exported).toContain("from=2026-01-01");
  expect(exported).toContain("faculty=KHMT");
  await page.getByRole("heading", { name: "Quản trị", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-analytics-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("admin retries a failed account list and renders its empty state", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  let unavailable = true;
  await page.route("https://api.pilot.test/api/admin/accounts*", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    return unavailable
      ? reply(route, { message: "Account list unavailable" }, 503)
      : reply(route, success({ items: [], total: 0 }));
  });
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByText("Chưa có tài khoản trong danh sách.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/1\s*–\s*0\s*\/\s*0/)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Trang trước" }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeDisabled();
});

test("admin creates, edits and pauses interests in their selected group", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  const groups = [{ id: otherId, name: "Hoạt động", isActive: true }];
  const interests = [
    { id: interestId, name: "Cầu lông", groupId: otherId, isActive: true },
  ];
  const mutations: { path: string; body: object }[] = [];
  await page.route("https://api.pilot.test/api/admin/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (path === "/api/admin/accounts")
      return reply(route, success({ items: [], total: 0 }));
    if (path === "/api/admin/interests" && method === "GET")
      return reply(route, success({ items: interests, groups }));
    const body = route.request().postDataJSON();
    mutations.push({ path, body });
    if (path === "/api/admin/interest-groups" && method === "POST")
      groups.push({ id: secondId, name: body.name, isActive: true });
    else if (path === "/api/admin/interests" && method === "POST")
      interests.push({ id: matchId, ...body, isActive: true });
    else if (path === `/api/admin/interests/${matchId}` && method === "PATCH")
      Object.assign(
        interests.find((item) => item.id === matchId)!,
        body,
      );
    else return reply(route, { message: "Unexpected catalog request" }, 404);
    return reply(route, success({}));
  });
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  await page.getByRole("button", { name: "Sở thích", exact: true }).click();
  await page.getByLabel("Tên nhóm mới").fill("Nghệ thuật");
  await page.getByRole("button", { name: "Thêm nhóm", exact: true }).click();
  await expect(
    page
      .getByLabel("Nhóm sở thích")
      .getByRole("option", { name: "Nghệ thuật" }),
  ).toHaveCount(1);
  await page.getByLabel("Tên sở thích mới").fill("Nhiếp ảnh");
  await page.getByLabel("Nhóm sở thích").selectOption(secondId);
  await page
    .getByRole("button", { name: "Thêm sở thích", exact: true })
    .click();
  const created = page
    .locator(".admin-list-row")
    .filter({ hasText: "Nhiếp ảnh" });
  await expect(created).toBeVisible();
  await created.getByRole("button", { name: "Sửa sở thích" }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa sở thích" });
  await dialog.getByLabel("Tên danh mục").fill("Chụp ảnh");
  await dialog.getByLabel("Chuyển nhóm").selectOption(otherId);
  await dialog.getByRole("button", { name: "Lưu danh mục" }).click();
  await expect(dialog).toHaveCount(0);
  const edited = page
    .locator(".admin-list-row")
    .filter({ hasText: "Chụp ảnh" });
  await edited.getByRole("button", { name: "Ngừng dùng sở thích" }).click();
  await expect(
    edited.getByRole("button", { name: "Mở lại sở thích" }),
  ).toBeVisible();
  expect(mutations).toEqual([
    { path: "/api/admin/interest-groups", body: { name: "Nghệ thuật" } },
    {
      path: "/api/admin/interests",
      body: { name: "Nhiếp ảnh", groupId: secondId },
    },
    {
      path: `/api/admin/interests/${matchId}`,
      body: { name: "Chụp ảnh", groupId: otherId },
    },
    { path: `/api/admin/interests/${matchId}`, body: { isActive: false } },
  ]);
  await page.getByRole("heading", { name: "Quản trị", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-catalog-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("a name-only change goes to review and the student can distinguish the public name", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  const approved = {
    id: "approved",
    displayName: "Minh",
    version: 1,
    bio: "Xin chào",
    status: "APPROVED",
    avatarAssetId: null,
  };
  let draft = "Minh Anh";
  const changes: Record<string, unknown>[] = [];
  await page.route("https://api.pilot.test/api/profile", (route) => {
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (method === "PATCH") {
      const body = route.request().postDataJSON();
      changes.push(body);
      draft = body.displayName ?? draft;
      return reply(route, success({}));
    }
    return reply(
      route,
      success({
        fullName: "Nguyễn Minh",
        displayName: approved.displayName,
        birthDate: "2000-01-01",
        visibility: "CON_HOAT_DONG",
        profileInterests: [],
        bio: approved.bio,
        approvedRevision: approved,
        pendingRevision: {
          ...approved,
          id: "pending",
          version: 2,
          status: "PENDING",
          displayName: draft,
        },
      }),
    );
  });
  await signIn(page);
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  const name = page.getByLabel("Tên hiển thị");
  await expect(name).toHaveValue("Minh Anh");
  await expect(page.getByText("Tên đã được duyệt: Minh")).toBeVisible();
  await name.fill("Minh An");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(
    page.getByText(/Nội dung mới đang chờ kiểm duyệt/),
  ).toBeVisible();
  expect(changes[0]).toMatchObject({ displayName: "Minh An" });
  expect(changes[0]).not.toHaveProperty("bio");
  expect(changes[0]).not.toHaveProperty("avatarAssetId");
});

test("an admin can restore one hidden image without restoring the whole profile", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  const assetId = "77777777-7777-4777-8777-777777777777";
  const account = {
    id: otherId,
    email: "a***@gm.uit.edu.vn",
    role: "USER",
    accountStatus: "HOAT_DONG",
    moderationHidden: true,
    hiddenImages: [
      { assetId, uploadedAt: sentAt, isCurrent: true },
      { assetId: secondId, uploadedAt: sentAt, isCurrent: false },
    ],
  };
  let restored: unknown;
  await page.route("https://api.pilot.test/api/admin/accounts**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (path === "/api/admin/accounts" && method === "GET")
      return reply(route, success({ items: [account], total: 1 }));
    if (
      path === `/api/admin/accounts/${otherId}/restore-image` &&
      method === "POST"
    ) {
      restored = route.request().postDataJSON();
      account.hiddenImages = account.hiddenImages.filter(
        (image) => image.assetId !== assetId,
      );
      return reply(route, success({}));
    }
    return reply(route, { message: "Unexpected account request" }, 404);
  });
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  await page.getByRole("button", { name: /Chỉnh sửa tài khoản/ }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa tài khoản" });
  const restore = dialog.getByRole("button", {
    name: "Hiện lại ảnh #77777777",
  });
  await expect(restore).toBeDisabled();
  await expect(dialog.getByText("Ảnh đại diện hiện tại")).toBeVisible();
  await dialog
    .getByLabel("Lý do thay đổi tài khoản")
    .fill("Đã xác minh khiếu nại");
  await restore.click();
  await expect(restore).toHaveCount(0);
  expect(restored).toEqual({ assetId, reason: "Đã xác minh khiếu nại" });
  await expect(
    dialog.getByRole("button", { name: "Hiện lại ảnh #55555555" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Hiện lại hồ sơ" }),
  ).toBeVisible();
});

test("admin updates an account role in its dialog and restores focus on close", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "ADMIN" });
  const account = {
    id: otherId,
    fullName: "Nguyễn Minh An",
    email: "an@gm.uit.edu.vn",
    role: "USER",
    accountStatus: "HOAT_DONG",
    deactivatedAt: null,
  };
  let saved: unknown;
  await page.route("https://api.pilot.test/api/admin/accounts**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (path === "/api/admin/accounts" && method === "GET")
      return reply(route, success({ items: [account], total: 1 }));
    if (path === `/api/admin/accounts/${otherId}/role` && method === "PUT") {
      const body = route.request().postDataJSON();
      saved = body;
      account.role = body.role;
      return reply(route, success({}));
    }
    return reply(route, { message: "Unexpected account request" }, 404);
  });
  await signIn(page);
  await page.getByRole("link", { name: "Quản trị", exact: true }).click();
  const edit = page.getByRole("button", {
    name: `Chỉnh sửa tài khoản ${account.email} #222222`,
    exact: true,
  });
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa tài khoản" });
  await expect(dialog.getByText("#222222", { exact: true })).toBeVisible();
  await dialog.getByLabel("Quyền mới").selectOption("MODERATOR");
  await dialog
    .getByLabel("Lý do thay đổi tài khoản")
    .fill("Phân công kiểm duyệt.");
  await dialog.getByRole("button", { name: "Lưu quyền", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Đã lưu thay đổi.");
  expect(saved).toEqual({ role: "MODERATOR", reason: "Phân công kiểm duyệt." });
  await dialog.getByRole("heading", { name: "Chỉnh sửa tài khoản" }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("admin-account-dialog.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(
    page.getByRole("cell", { name: "Kiểm duyệt viên", exact: true }),
  ).toBeVisible();
});

test("moderator claims a redacted profile before reviewing its version", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "MODERATOR" });
  let claimed = false;
  let reviewed = false;
  await page.route("https://api.pilot.test/api/moderation/**", (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return reply(route, {});
    if (url.pathname.endsWith("/claim")) {
      claimed = true;
      return reply(
        route,
        success({ id: "revision-id", assignedTo: studentId }),
      );
    }
    if (url.pathname.endsWith("/review")) {
      expect(route.request().postDataJSON()).toEqual({
        version: 3,
        decision: "APPROVED",
        reason: "Nội dung phù hợp",
      });
      reviewed = true;
      return reply(route, success({ id: "revision-id", status: "APPROVED" }));
    }
    const mine = url.searchParams.get("scope") === "mine";
    return reply(
      route,
      success({
        items:
          reviewed || mine !== claimed
            ? []
            : [
                {
                  id: "revision-id",
                  studentId: otherId,
                  displayName: "Bạn An",
                  bio: claimed ? "Giới thiệu cần duyệt" : null,
                  avatarAssetId: null,
                  status: "PENDING",
                  version: 3,
                  assignedTo: claimed ? studentId : null,
                  createdAt: sentAt,
                },
              ],
        total: reviewed ? 0 : 1,
      }),
    );
  });
  await signIn(page);
  await page.getByRole("link", { name: "Kiểm duyệt" }).click();
  await page.getByRole("button", { name: "Phiên bản hồ sơ" }).click();
  await expect(page.getByText("Giới thiệu cần duyệt")).toHaveCount(0);
  await page.getByRole("button", { name: "Nhận duyệt hồ sơ" }).click();
  await expect(page.getByText("Giới thiệu cần duyệt")).toBeVisible();
  await page
    .getByLabel("Lý do duyệt hồ sơ revision-id")
    .fill("Nội dung phù hợp");
  await page.getByRole("heading", { name: "Kiểm duyệt", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("moderation-profile-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Duyệt hồ sơ", exact: true }).click();
  await expect(
    page.getByText("Không có hồ sơ ở trạng thái này."),
  ).toBeVisible();
  expect(reviewed).toBe(true);
});

test("profile finalizes uploaded image before submitting a private revision", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  const steps: string[] = [];
  const assetId = "77777777-7777-4777-8777-777777777777";
  await page.route("https://api.pilot.test/api/profile", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return reply(
      route,
      success({
        fullName: "Nguyễn Văn A",
        birthDate: "2000-01-01",
        visibility: "CON_HOAT_DONG",
        profileInterests: [],
        approvedRevision: {
          id: "reviewed-revision",
          version: 1,
          bio: "",
          avatarAssetId: "88888888-8888-4888-8888-888888888888",
          avatarModerationHidden: true,
          status: "APPROVED",
        },
      }),
    );
  });
  await page.route("https://api.pilot.test/api/media/**", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("upload-url")) {
      expect(route.request().postDataJSON()).toEqual({
        contentType: "image/png",
      });
      steps.push("ticket");
      return reply(
        route,
        success({
          bucket: "avatars",
          path: `${studentId}/avatar.png`,
          token: "signed-test-upload",
          assetId,
        }),
      );
    }
    if (path.endsWith("finalize")) {
      expect(route.request().postDataJSON()).toEqual({ assetId });
      steps.push("finalized");
      return reply(
        route,
        success({ assetId, contentType: "image/png", sizeBytes: 68 }),
      );
    }
    return reply(
      route,
      success({
        url: "https://images.pilot.test/avatar.png",
        expiresInSeconds: 60,
      }),
    );
  });
  await page.route("https://auth.pilot.test/storage/v1/**", (route) => {
    if (route.request().method() === "OPTIONS") return reply(route, {});
    steps.push("uploaded");
    return reply(route, { Key: `avatars/${studentId}/avatar.png` });
  });
  await page.route("https://images.pilot.test/**", (route) =>
    route.fulfill({
      status: 200,
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN3cAAAAASUVORK5CYII=",
        "base64",
      ),
      contentType: "image/png",
    }),
  );
  await signIn(page);
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  await expect(
    page.getByText(/Kiểm duyệt viên đã ẩn ảnh đại diện/),
  ).toBeVisible();
  await expect(page.getByAltText("Ảnh đại diện đã duyệt")).toHaveCount(0);
  await page.getByLabel("Ảnh đại diện mới").setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN3cAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(
    page.getByText("Đã tải ảnh. Lưu hồ sơ để gửi kiểm duyệt."),
  ).toBeVisible();
  expect(steps).toEqual(["ticket", "uploaded", "finalized"]);
  const save = page.waitForRequest(
    (request) =>
      request.url() === "https://api.pilot.test/api/profile" &&
      request.method() === "PATCH",
  );
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  expect((await save).postDataJSON()).toMatchObject({
    avatarAssetId: assetId,
    privacy: { age: true, interests: true },
  });
  await expect(
    page.getByText(
      "Đã lưu hồ sơ. Nội dung mới đang chờ kiểm duyệt viên xem xét.",
    ),
  ).toBeVisible();
});

test("image report stores the asset context and rejection omits sanction action", async ({
  page,
}) => {
  const assetId = "77777777-7777-4777-8777-777777777777";
  await mockAuth(page);
  const fixture = await mockApi(page, {
    role: "USER",
    avatarAssetId: assetId,
  });
  let submitted = false;
  let rejected = false;
  const report = {
    id: "image-report",
    reportedStudentId: otherId,
    reasonCategory: "NOI_DUNG_KHONG_PHU_HOP",
    reasonNote: "Ảnh cần xem xét",
    status: "DANG_XU_LY",
    createdAt: sentAt,
    updatedAt: sentAt,
    context: { type: "IMAGE", id: assetId },
    snapshot: { type: "IMAGE", asset: { id: assetId } },
  };
  await page.route("https://api.pilot.test/api/reports**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method === "OPTIONS") return reply(route, {});
    if (path === "/api/reports" && method === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({
        reportedStudentId: otherId,
        context: { type: "IMAGE", id: assetId },
      });
      submitted = true;
      return reply(route, success(report));
    }
    if (path === "/api/reports/image-report/status") {
      expect(route.request().postDataJSON()).toEqual({
        status: "BAC_BO",
        version: sentAt,
        decision: "Chưa đủ bằng chứng vi phạm",
      });
      rejected = true;
      return reply(route, success({ ...report, status: "BAC_BO" }));
    }
    if (path === "/api/reports/image-report")
      return reply(route, success(report));
    return reply(
      route,
      success({ items: submitted && !rejected ? [report] : [] }),
    );
  });
  await signIn(page);
  await page
    .getByRole("button", { name: "Xem hồ sơ Bạn An", exact: true })
    .click();
  await page.getByRole("button", { name: "Báo cáo ảnh", exact: true }).click();
  await page
    .getByLabel("Lý do", { exact: true })
    .selectOption("NOI_DUNG_KHONG_PHU_HOP");
  await page.getByRole("button", { name: "Gửi báo cáo" }).click();
  await expect(page.getByText("Đã gửi báo cáo.")).toBeVisible();
  expect(submitted).toBe(true);

  // A moderator reviews the student's report from the staff pages.
  fixture.setRole("MODERATOR");
  await page.goto("/moderation");
  await page.getByRole("button", { name: /Nội dung không phù hợp/ }).click();
  await expect(
    page.getByRole("region", { name: "Bằng chứng tại thời điểm báo cáo" }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Bác bỏ báo cáo" }).check();
  await page.getByLabel("Lý do xử lý").fill("Chưa đủ bằng chứng vi phạm");
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByText("Đã lưu quyết định.")).toBeVisible();
  expect(rejected).toBe(true);
});

test("claiming a redacted report preserves its queue status and unlocks evidence", async ({
  page,
}, info) => {
  await mockAuth(page);
  await mockApi(page, { role: "MODERATOR" });
  let claimed = false;
  let detailReads = 0;
  const metadata = {
    id: "claim-report",
    reasonCategory: "QUAY_ROI",
    status: "CHO_DUYET",
    createdAt: sentAt,
    updatedAt: sentAt,
  };
  await page.route("https://api.pilot.test/api/reports**", (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return reply(route, {});
    if (url.pathname.endsWith("/claim")) {
      claimed = true;
      return reply(route, success({ id: metadata.id, assignedTo: studentId }));
    }
    if (url.pathname.endsWith("/claim-report")) {
      expect(claimed).toBe(true);
      detailReads++;
      return reply(
        route,
        success({
          ...metadata,
          reportedStudentId: otherId,
          reasonNote: "Bằng chứng phân công riêng",
          snapshot: {
            type: "MESSAGE",
            message: { body: "Nội dung báo cáo đã lưu", sentAt },
          },
        }),
      );
    }
    const visible =
      url.searchParams.get("scope") === (claimed ? "mine" : "unassigned") &&
      url.searchParams.get("status") === "CHO_DUYET";
    return reply(route, success({ items: visible ? [metadata] : [] }));
  });
  await signIn(page);
  await page.getByRole("link", { name: "Kiểm duyệt" }).click();
  await page
    .getByLabel("Phân công", { exact: true })
    .selectOption("unassigned");
  await expect(page.getByText("Bằng chứng phân công riêng")).toHaveCount(0);
  expect(detailReads).toBe(0);
  await page.getByRole("heading", { name: "Kiểm duyệt", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("moderation-reports-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: /Nhận xử lý/ }).click();
  await expect(page.getByText("Nội dung báo cáo đã lưu")).toBeVisible();
  await page
    .getByRole("heading", { name: "Chi tiết báo cáo", exact: true })
    .click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("moderation-report-detail.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page.getByLabel("Trạng thái báo cáo")).toHaveValue("CHO_DUYET");
  await expect(page.getByRole("button", { name: /Quấy rối/ })).toBeVisible();
  expect(detailReads).toBeGreaterThan(0);
});

test("a verified student email opens the app without a student-number step", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  await signIn(page);
  await expect(page.getByLabel("Mã số sinh viên")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Quản trị", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Khám phá", exact: true }).first(),
  ).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`outgoing likes and notification preview at ${width}px`, async ({
    page,
  }) => {
    await mockAuth(page);
    const { actions } = await mockApi(page, { role: "USER" });
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    const navigation = page.getByRole("navigation", {
      name: "Điều hướng chính",
    });
    await navigation
      .getByRole("link", { name: "Lượt thích", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Bạn chưa thích ai" }),
    ).toBeVisible();
    await expect(
      navigation.getByRole("link", { name: "Thông báo", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: /Khám phá ngay/ }).click();
    await page
      .getByRole("button", { name: "Thích Bạn An", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Đóng", exact: true }).click();
    await navigation
      .getByRole("link", { name: "Lượt thích", exact: true })
      .click();
    await expect(
      page.getByRole("img", {
        name: "Đã xác thực email sinh viên",
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Xem hồ sơ Bạn An" }).click();
    const profile = page.getByRole("dialog", { name: "Hồ sơ đã thích" });
    await expect(profile).toContainText("Mình thích đọc sách");
    await profile.getByRole("button", { name: "Đóng hộp thoại" }).click();
    const bell = page
      .getByRole("button", { name: "Thông báo nhanh, 1 chưa đọc" })
      .filter({ visible: true });
    await bell.click();
    const preview = page.getByRole("dialog", {
      name: "Thông báo",
      exact: true,
    });
    await expect(
      preview.getByRole("button", { name: /Kết nối mới/ }),
    ).toContainText("Chưa đọc");
    expect(actions).not.toContain("notification-read");
    await preview.getByRole("button", { name: "Đọc tất cả" }).click();
    await expect(
      preview.getByText("Bạn đã đọc hết thông báo", { exact: true }),
    ).toBeVisible();
    expect(actions).toContain("notifications-read-all");
    await page.keyboard.press("Escape");
    await expect(preview).not.toBeVisible();
    await expect(
      page
        .getByRole("button", { name: "Thông báo nhanh, 0 chưa đọc" })
        .filter({ visible: true }),
    ).toBeFocused();
    await openNotifications(page);
    await expect(
      page.getByRole("heading", { name: "Thông báo", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Kết nối mới/ }),
    ).toContainText("Đã đọc");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

for (const width of [390, 1440]) {
  test(`incoming like notification leads to like back at ${width}px`, async ({
    page,
  }) => {
    await mockAuth(page);
    const { actions } = await mockApi(page, {
      role: "USER",
      incomingLike: true,
    });
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page
      .getByRole("button", { name: "Thông báo nhanh, 1 chưa đọc" })
      .filter({ visible: true })
      .click();
    const preview = page.getByRole("dialog", {
      name: "Thông báo",
      exact: true,
    });
    await preview.getByRole("button", { name: /Có người thích bạn/ }).click();
    await expect(page).toHaveURL(/\/likes\?tab=received$/);
    expect(actions).toContain("notification-read");
    await expect(
      page.getByRole("button", { name: "Thích bạn", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const likers = page.getByRole("list", { name: "Người đã thích bạn" });
    await expect(likers).toContainText("Bạn An");
    await likers.getByRole("button", { name: "Xem hồ sơ Bạn An" }).click();
    const profile = page.getByRole("dialog", { name: "Người đã thích bạn" });
    await expect(profile).toContainText("Mình thích đọc sách");
    await profile
      .getByRole("button", { name: "Thích lại Bạn An", exact: true })
      .click();
    expect(actions).toContain("like");
    await expect(
      page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Đóng", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Chưa có ai thích bạn" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Đã thích", exact: true }).click();
    await expect(page).toHaveURL(/\/likes$/);
    await expect(
      page.getByRole("list", { name: "Hồ sơ đã thích" }),
    ).toContainText("Bạn An");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test("a liked-you notification is answered with a like back from the bell", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions } = await mockApi(page, { role: "USER", incomingLike: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page
    .getByRole("button", { name: "Thông báo nhanh, 1 chưa đọc" })
    .filter({ visible: true })
    .click();
  const preview = page.getByRole("dialog", { name: "Thông báo", exact: true });
  const answer = preview.getByRole("group", {
    name: "Trả lời lượt thích của Bạn An",
  });
  await expect(answer).toBeVisible();
  await expect(
    preview.getByRole("button", { name: /Có người thích bạn/ }),
  ).toContainText("Bạn An đã thích bạn.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await answer
    .getByRole("button", { name: "Thích lại Bạn An", exact: true })
    .click();
  expect(actions).toContain("like");
  // Replying keeps the menu open and does not count as opening the notice.
  expect(actions).not.toContain("notification-read");
  await expect(
    preview.getByText(
      "Bạn đã thích lại Bạn An. Hai bạn sẽ được ghép đôi trong giây lát.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(answer).toHaveCount(0);
  // The buttons are gone, so focus moves to the result instead of the page.
  await expect(page.locator(":focus")).toContainText("Bạn đã thích lại Bạn An");
  await page.keyboard.press("Escape");
  await expect(preview).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toBeVisible();
});

test("a liked-you notification can be skipped from the notifications page and revisited", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions } = await mockApi(page, { role: "USER", incomingLike: true });
  await signIn(page);
  await openNotifications(page);
  const answer = page.getByRole("group", {
    name: "Trả lời lượt thích của Bạn An",
  });
  await expect(answer).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await answer
    .getByRole("button", { name: "Bỏ qua Bạn An", exact: true })
    .click();
  expect(actions).toContain("skip");
  await expect(
    page.getByText("Đã bỏ qua Bạn An.", { exact: true }),
  ).toBeVisible();
  await expect(answer).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Có người thích bạn/ }),
  ).toContainText("Đã đọc");
  await page.getByRole("link", { name: "Đổi ý trong mục Đã bỏ qua" }).click();
  await expect(page).toHaveURL(/\/likes\?tab=skipped$/);
  await expect(
    page.getByRole("list", { name: "Hồ sơ đã bỏ qua" }),
  ).toContainText("Bạn An");
});

test("a like held by the student's unpublished profile says when it will be sent", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions } = await mockApi(page, { role: "USER", heldLike: true });
  await signIn(page);
  await page.goto("/discover");
  await page.getByRole("button", { name: "Thích Bạn An", exact: true }).click();
  expect(actions).toContain("like");
  await expect(
    page.getByText(
      "Đã thích Bạn An. Bạn ấy sẽ nhận được thông báo khi hồ sơ của bạn được duyệt và hiển thị công khai.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bắt đầu trò chuyện" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Hoàn thiện hồ sơ" }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test("skipping an incoming like removes it from the list", async ({ page }) => {
  await mockAuth(page);
  const { actions } = await mockApi(page, { role: "USER", incomingLike: true });
  await signIn(page);
  await page.goto("/likes?tab=received");
  await page
    .getByRole("button", { name: "Bỏ qua Bạn An", exact: true })
    .click();
  expect(actions).toContain("skip");
  await expect(
    page.getByText("Đã bỏ qua Bạn An.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Chưa có ai thích bạn" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Hoàn tác bỏ qua Bạn An", exact: true })
    .click();
  expect(actions).toContain("unskip");
  await expect(
    page.getByText("Đã hoàn tác. Bạn An đã trở lại danh sách.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Người đã thích bạn" }),
  ).toContainText("Bạn An");
});

test("a skip can be undone in Discovery and revisited from Lượt thích", async ({
  page,
}) => {
  await mockAuth(page);
  const { actions } = await mockApi(page, {
    role: "USER",
    additionalCandidate: true,
  });
  await signIn(page);
  const skipAn = page.getByRole("button", {
    name: "Bỏ qua Bạn An",
    exact: true,
  });
  await skipAn.click();
  await expect(page.getByText("Đã bỏ qua hồ sơ.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Bạn Bình[ ,]+24/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Hoàn tác bỏ qua Bạn An", exact: true })
    .click();
  await expect(page.getByText("Đã đưa Bạn An trở lại.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Hoàn tác bỏ qua Bạn An" }),
  ).toHaveCount(0);

  await skipAn.click();
  await page.getByRole("link", { name: "Xem mục Đã bỏ qua" }).click();
  await expect(page).toHaveURL(/\/likes\?tab=skipped$/);
  await expect(
    page.getByRole("button", { name: "Đã bỏ qua", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  const skippedList = page.getByRole("list", { name: "Hồ sơ đã bỏ qua" });
  await expect(skippedList).toContainText("Bạn An");
  await skippedList
    .getByRole("button", { name: "Đưa Bạn An trở lại Khám phá" })
    .click();
  await expect(
    page.getByText("Bạn An sẽ xuất hiện lại trong Khám phá.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bạn chưa bỏ qua ai" }),
  ).toBeVisible();
  await page.goto("/discover");
  await expect(
    page.getByRole("heading", { name: /^Bạn An[ ,]+22/ }),
  ).toBeVisible();

  await skipAn.click();
  await page.goto("/likes?tab=skipped");
  await page.getByRole("button", { name: "Xem hồ sơ Bạn An" }).click();
  await page
    .getByRole("dialog", { name: "Hồ sơ đã bỏ qua" })
    .getByRole("button", { name: "Thích Bạn An", exact: true })
    .click();
  await expect(page.getByText(/^Đã thích Bạn An\. /)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bạn chưa bỏ qua ai" }),
  ).toBeVisible();
  expect(actions).toEqual(["skip", "unskip", "skip", "unskip", "skip", "like"]);
});

test("notification preview retains unread item after a failed read and allows retry", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER", chatWithHistory: true });
  let failed = false;
  await page.route(
    "https://api.pilot.test/api/notifications/receipt/read",
    async (route) => {
      if (failed) return route.fallback();
      failed = true;
      return reply(route, { message: "Vui lòng thử lại" }, 503);
    },
  );
  await signIn(page);
  await page
    .getByRole("button", { name: /^Thông báo nhanh,/ })
    .filter({ visible: true })
    .click();
  const preview = page.getByRole("dialog", { name: "Thông báo", exact: true });
  const item = preview.getByRole("button", { name: /Kết nối mới/ });
  await item.click();
  await expect(preview.getByRole("alert")).toContainText("Vui lòng thử lại");
  await expect(item).toContainText("Chưa đọc");
  await expect(page).toHaveURL(/\/discover$/);
  await item.click();
  await expect(page).toHaveURL(new RegExp(conversationId));
  await expect(preview).not.toBeVisible();
});

test("a failed discovery request follows the selected language", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER" });
  await page.route("https://api.pilot.test/api/discovery?*", (route) =>
    reply(route, { error: "Internal Server Error" }, 503),
  );
  await signIn(page);
  await expect(
    page.getByText("Máy chủ đang gặp sự cố. Vui lòng thử lại."),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Chọn ngôn ngữ" })
    .filter({ visible: true })
    .getByRole("button", { name: "English" })
    .click();
  await expect(
    page.getByText("The server ran into a problem. Please try again."),
  ).toBeVisible();
  await expect(
    page.getByText("Máy chủ đang gặp sự cố. Vui lòng thử lại."),
  ).toHaveCount(0);
});

test("language toggle switches pilot UI to EN and requests locale=en notifications", async ({
  page,
}) => {
  await mockAuth(page);
  await mockApi(page, { role: "USER", chatWithHistory: true });
  const notificationLocales: string[] = [];
  await page.route("https://api.pilot.test/api/notifications**", (route) => {
    const url = new URL(route.request().url());
    const loc = url.searchParams.get("locale");
    if (loc) notificationLocales.push(loc);
    return route.fallback();
  });

  await signIn(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await page
    .getByRole("group", { name: "Chọn ngôn ngữ" })
    .filter({ visible: true })
    .getByRole("button", { name: "English" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: "Discover", exact: true }),
  ).toBeVisible();
  await expect.poll(() => notificationLocales).toContain("en");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: "Discover", exact: true }),
  ).toBeVisible();
});
