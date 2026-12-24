import { expect, test, type Page } from "@playwright/test";

test.skip(
  process.env.PILOT_E2E_LIVE !== "1",
  "Requires an explicitly opted-in, disposable pilot environment.",
);

type Fixture = "A" | "B" | "MODERATOR" | "ADMIN";
type Role = "USER" | "MODERATOR" | "ADMIN";

function required(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing live E2E setting: ${name}`);
  return value;
}

function origin(name: string): string {
  const value = required(name).trim();
  if (!URL.canParse(value)) throw new Error(`Invalid live E2E origin: ${name}`);
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
      ))
  ) {
    throw new Error(`Use an HTTPS origin or loopback HTTP for ${name}.`);
  }
  return url.origin;
}

function credentials(fixture: Fixture) {
  return {
    email: required(`PILOT_E2E_${fixture}_EMAIL`).trim(),
    password: required(`PILOT_E2E_${fixture}_PASSWORD`),
  };
}

function endpoint(url: string, api: string, path: string) {
  const parsed = new URL(url);
  return parsed.origin === api && parsed.pathname === path;
}

function mainNav(page: Page, name: "Hồ sơ" | "Khám phá" | "Kiểm duyệt") {
  return page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("link", { name: new RegExp(`^${name}`) });
}

// Notifications sit behind the header bell, not in the main navigation.
async function openNotifications(page: Page) {
  await page
    .getByRole("button", { name: /^Thông báo nhanh,/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("link", { name: "Xem tất cả thông báo" }).click();
}

async function signIn(
  page: Page,
  web: string,
  api: string,
  fixture: ReturnType<typeof credentials>,
  role: Role,
) {
  await page.goto(`${web}/login`);
  if (new URL(page.url()).origin !== web) {
    throw new Error(
      "The staging login redirected away from the configured origin.",
    );
  }
  try {
    await page.getByLabel("Email sinh viên (.edu.vn)").fill(fixture.email);
    await page.getByLabel("Mật khẩu").fill(fixture.password);
  } catch {
    throw new Error(`Could not fill the staging ${role} login form.`);
  }
  const identity = page.waitForResponse(
    (response) =>
      endpoint(response.url(), api, "/api/account/status") &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();

  const result = await identity;
  expect(result.status()).toBe(200);
  const authorization = await result.request().headerValue("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("The staging browser did not send a bearer session.");
  }
  // Students land on discovery; staff have only the moderation and admin pages.
  await expect(
    mainNav(page, role === "USER" ? "Khám phá" : "Kiểm duyệt"),
  ).toBeVisible();
  if (role !== "USER") await expect(mainNav(page, "Khám phá")).toHaveCount(0);
  // Auth redirects can discard Chromium's response body. Verify the same browser
  // bearer session directly after navigation, without relying on that buffer.
  const account = await fetch(`${api}/api/account/status`, {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(10_000),
  });
  expect(account.status).toBe(200);
  const body = (await account.json()) as {
    data: { id: string; role: Role; emailVerified: boolean; verified: boolean };
  };
  expect(body.data.role).toBe(role);
  expect(body.data.emailVerified).toBe(true);
  expect(body.data.verified).toBe(true);
  return {
    id: body.data.id,
    call(path: string, options: { method?: string; body?: object } = {}) {
      return fetch(`${api}${path}`, {
        method: options.method,
        redirect: "error",
        headers: {
          Authorization: authorization,
          ...(options.body && { "Content-Type": "application/json" }),
        },
        body: options.body && JSON.stringify(options.body),
        signal: AbortSignal.timeout(10_000),
      });
    },
  };
}

async function publishProfile(page: Page, name: string) {
  await mainNav(page, "Hồ sơ").click();
  const hidden = page.getByRole("checkbox", { name: "Ẩn hồ sơ khỏi Khám phá" });
  await expect(hidden).toBeChecked();
  await page.getByLabel("Tên hiển thị").fill(name);
  await page.getByLabel("Giới thiệu bản thân").fill(`Kết nối cùng ${name}`);
  await hidden.uncheck();
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã lưu hồ sơ\./)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Tên hiển thị")).toHaveValue(name);
  await expect(hidden).not.toBeChecked();
}

async function send(page: Page, message: string) {
  await page.getByLabel("Tin nhắn mới").fill(message);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByRole("log")).toContainText(message);
}

function observeSocket(page: Page) {
  const state = { connected: false, disconnected: false, connections: 0 };
  page.on("websocket", (socket) => {
    if (!new URL(socket.url()).pathname.startsWith("/socket.io")) return;
    let authenticated = false;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string" && payload.startsWith("40")) {
        authenticated = true;
        state.connected = true;
        state.connections += 1;
      }
    });
    socket.on("close", () => {
      if (authenticated) {
        state.connected = false;
        state.disconnected = true;
      }
    });
  });
  return state;
}

test("UIT pilot journey on real auth, API, database and realtime", async ({
  browser,
}) => {
  const web = origin("PILOT_E2E_WEB_URL");
  const api = origin("PILOT_E2E_API_URL");
  const fixtures = {
    a: credentials("A"),
    b: credentials("B"),
    moderator: credentials("MODERATOR"),
    admin: credentials("ADMIN"),
  };
  if (
    new Set(Object.values(fixtures).map(({ email }) => email.toLowerCase()))
      .size !== 4
  ) {
    throw new Error("Provide four distinct synthetic accounts.");
  }

  const contextA = await browser.newContext({ locale: "vi-VN" });
  const contextB = await browser.newContext({
    locale: "vi-VN",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await contextB.addInitScript(() => {
    const NativeWebSocket = window.WebSocket;

    // Also close the established transport, since browser offline emulation
    // can reject new requests while leaving an existing socket open.
    window.WebSocket = class extends NativeWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        // Interrupt only the app transport; closing Vite HMR can reload the
        // document while offline and replace the app with Chromium's error page.
        if (
          !new URL(url, window.location.href).pathname.startsWith("/socket.io")
        )
          return;
        const interrupt = () =>
          this.close(1000, "Pilot E2E network interruption");
        window.addEventListener("pilot-e2e-interrupt", interrupt);
        this.addEventListener(
          "close",
          () => window.removeEventListener("pilot-e2e-interrupt", interrupt),
          { once: true },
        );
      }
    };
  });
  const contextStaff = await browser.newContext({ locale: "vi-VN" });
  const contextAdmin = await browser.newContext({ locale: "vi-VN" });
  try {
    const a = await contextA.newPage();
    const b = await contextB.newPage();
    const staffPage = await contextStaff.newPage();
    const adminPage = await contextAdmin.newPage();

    await test.step("Protect direct navigation before login", async () => {
      await a.goto(`${web}/chat`);
      await expect(a.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
      const response = await fetch(`${api}/api/users/me`, {
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      expect(response.status).toBe(401);
    });

    const userA = await signIn(a, web, api, fixtures.a, "USER");
    const userB = await signIn(b, web, api, fixtures.b, "USER");
    const moderator = await signIn(
      staffPage,
      web,
      api,
      fixtures.moderator,
      "MODERATOR",
    );
    const admin = await signIn(adminPage, web, api, fixtures.admin, "ADMIN");
    const label = Date.now().toString(36);
    const nameA = `Pilot E2E A ${label}`;
    const nameB = `Pilot E2E B ${label}`;
    const note = `Pilot E2E ${label}`;

    await test.step("Verify student controls and opt in to discovery", async () => {
      await expect(a.getByRole("link", { name: "Kiểm duyệt" })).toHaveCount(0);
      expect((await userA.call("/api/reports")).status).toBe(403);
      expect(
        (
          await userA.call("/api/profile", {
            method: "PATCH",
            body: { birthDate: "2000-01-01" },
          })
        ).status,
      ).toBe(422);
      await publishProfile(a, nameA);
      await a.goto(`${web}/discover`);
      await expect(
        a.getByRole("heading", { name: /Bạn đã xem hết hồ sơ phù hợp/ }),
      ).toBeVisible();
      await publishProfile(b, nameB);
    });

    await test.step("Claim and approve pending profile revisions before publication", async () => {
      const queue = await moderator.call(
        "/api/moderation/profiles?scope=unassigned&status=PENDING",
      );
      expect(queue.status).toBe(200);
      const payload = (await queue.json()) as {
        data: {
          items: { id: string; studentId: string; bio: string | null }[];
        };
      };
      for (const user of [userA, userB]) {
        const pending = payload.data.items.find(
          (item) => item.studentId === user.id,
        );
        expect(pending).toBeDefined();
        expect(pending!.bio).toBeNull();
        expect(
          (
            await moderator.call(
              `/api/moderation/profiles/${pending!.id}/claim`,
              { method: "POST" },
            )
          ).status,
        ).toBe(200);
        const detail = await moderator.call(
          `/api/moderation/profiles/${pending!.id}`,
        );
        const revision = (await detail.json()) as {
          data: { version: number; bio: string };
        };
        expect(revision.data.bio).toContain("Kết nối cùng");
        expect(
          (
            await moderator.call(
              `/api/moderation/profiles/${pending!.id}/review`,
              {
                method: "POST",
                body: {
                  version: revision.data.version,
                  decision: "APPROVED",
                  reason: note,
                },
              },
            )
          ).status,
        ).toBe(200);
      }
    });

    const socketB = observeSocket(b);
    await test.step("Match once on two concurrent likes and open the notification", async () => {
      await Promise.all([a.goto(`${web}/discover`), b.goto(`${web}/discover`)]);
      await expect
        .poll(() => socketB.connected, { timeout: 20_000 })
        .toBe(true);
      // Anchored: the side panel also has a "Về <name>" heading.
      await expect(
        a.getByRole("heading", { name: new RegExp(`^${nameB}`) }),
      ).toBeVisible();
      await expect(
        b.getByRole("heading", { name: new RegExp(`^${nameA}`) }),
      ).toBeVisible();
      await expect(
        a.getByRole("img", {
          name: "Đã xác thực email sinh viên",
          exact: true,
        }),
      ).toBeVisible();
      const likeB = a.getByRole("button", {
        name: `Thích ${nameB}`,
        exact: true,
      });
      const likeA = b.getByRole("button", {
        name: `Thích ${nameA}`,
        exact: true,
      });
      await expect(likeA).toBeInViewport();
      await Promise.all([likeB.click(), likeA.click()]);

      for (const [page, account] of [
        [a, userA],
        [b, userB],
      ] as const) {
        await openNotifications(page);
        const notification = page.getByRole("button", {
          name: /Tương hợp mới/,
        });
        await expect(notification).toHaveCount(1, { timeout: 30_000 });
        await expect(notification).toContainText("Chưa đọc");
        await notification.click();
        await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
        const unread = await account.call("/api/notifications/unread-count");
        expect(unread.status).toBe(200);
        expect(await unread.json()).toMatchObject({ data: { unreadCount: 0 } });
      }

      const conversationPath = new URL(a.url()).pathname;
      expect(new URL(b.url()).pathname).toBe(conversationPath);
      const list = await userA.call("/api/chat");
      expect(list.status).toBe(200);
      const body = (await list.json()) as {
        data: { conversations: unknown[] };
      };
      expect(body.data.conversations).toHaveLength(1);
      // Staff cannot use the chat API at all; message evidence reaches them
      // only through a report.
      expect(
        (await moderator.call(`/api${conversationPath}/messages`)).status,
      ).toBe(403);
    });

    const chatPath = `/api${new URL(a.url()).pathname}`;
    const messageA = `Lời chào A ${label}`;
    const messageB = `Lời chào B ${label}`;
    await test.step("Exchange messages over realtime and report without an attachment", async () => {
      await send(a, messageA);
      await expect(b.getByRole("log")).toContainText(messageA);
      await send(b, messageB);
      await expect(a.getByRole("log")).toContainText(messageB);

      await test.step("Recover a missed message through REST after reconnecting", async () => {
        const missed = `Tin nhắn khi mất mạng ${label}`;
        const connections = socketB.connections;
        await b.evaluate(() =>
          window.dispatchEvent(new Event("pilot-e2e-interrupt")),
        );
        // Let the WebSocket close handshake finish before disabling networking.
        // Chromium can keep the socket in CLOSING when the handshake is cut off.
        await expect.poll(() => socketB.connected).toBe(false);
        await contextB.setOffline(true);
        await expect(b.getByRole("log")).toBeVisible();
        await send(a, missed);
        await expect(b.getByRole("log")).not.toContainText(missed);

        const refreshed = b.waitForResponse(
          (response) =>
            endpoint(response.url(), api, `${chatPath}/messages`) &&
            response.request().method() === "GET" &&
            response.ok(),
        );
        await contextB.setOffline(false);
        await expect
          .poll(() => socketB.connections, { timeout: 20_000 })
          .toBeGreaterThan(connections);
        await refreshed;
        await expect(b.getByRole("log")).toContainText(missed);
      });
      await b.reload();
      await expect(b.getByRole("log")).toContainText(messageA);
      await expect(b.getByRole("log")).toContainText(messageB);

      await a.getByRole("button", { name: "Báo cáo tin nhắn" }).click();
      await a.getByLabel("Lý do", { exact: true }).selectOption("QUAY_ROI");
      await a.getByLabel("Ghi chú (tùy chọn)").fill(note);
      await a.getByRole("button", { name: "Gửi báo cáo" }).click();
      await expect(a.getByText("Đã gửi báo cáo.")).toBeVisible();
    });

    await test.step("Review message evidence, suspend account and restore as admin", async () => {
      const suspensionSocket = observeSocket(b);
      await b.reload();
      await expect
        .poll(() => suspensionSocket.connected, { timeout: 20_000 })
        .toBe(true);
      await staffPage.getByRole("link", { name: "Kiểm duyệt" }).click();
      await staffPage
        .getByLabel("Phân công", { exact: true })
        .selectOption("unassigned");
      const report = staffPage.getByRole("button", { name: /Quấy rối/ });
      await expect(report).toHaveCount(1);
      await report.click();
      const dialog = staffPage.getByRole("dialog", {
        name: "Chi tiết báo cáo",
      });
      await expect(dialog).toContainText(note);
      await expect(dialog).toContainText(messageB);
      await dialog.getByLabel("Quyết định").selectOption("SUSPEND");
      await dialog
        .getByLabel("Tạm khóa đến", { exact: true })
        .fill("01/01/2099");
      await dialog.getByLabel("Hết tạm khóa lúc").fill("12:00");
      await dialog.getByLabel("Lý do xử lý").fill(note);
      await dialog.getByRole("button", { name: "Xác nhận" }).click();
      await expect(staffPage.getByText("Đã lưu quyết định.")).toBeVisible();
      expect((await userB.call("/api/users/me")).status).toBe(403);
      await expect.poll(() => suspensionSocket.disconnected).toBe(true);

      const restore = `/api/admin/accounts/${userB.id}/restore`;
      const options = { method: "POST", body: { reason: note } };
      expect((await moderator.call(restore, options)).status).toBe(403);
      expect((await admin.call(restore, options)).status).toBe(200);
      expect((await userB.call("/api/users/me")).status).toBe(200);
    });

    await test.step("Block both directions while retaining chat history", async () => {
      await a.getByRole("button", { name: "Chặn", exact: true }).click();
      await a
        .getByRole("dialog")
        .getByRole("button", { name: "Chặn", exact: true })
        .click();
      const closedThread = /^Hội thoại đã đóng\. Lịch sử vẫn được giữ lại/;
      await expect(a.getByText(closedThread)).toBeVisible();
      await b.reload();
      await expect(b.getByText(closedThread)).toBeVisible();
      await expect(b.getByRole("log")).toContainText(messageA);
      for (const user of [userA, userB]) {
        expect(
          (
            await user.call(`${chatPath}/messages`, {
              method: "POST",
              body: { body: note },
            })
          ).status,
        ).toBe(409);
      }
    });
  } finally {
    await Promise.all(
      [contextA, contextB, contextStaff, contextAdmin].map((context) =>
        context.close(),
      ),
    );
  }
});
