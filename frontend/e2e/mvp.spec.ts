import { test, expect, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Trải nghiệm demo" }).click();
  await expect(
    page.getByRole("heading", { name: "Khám phá", exact: true }),
  ).toBeVisible();
}
async function nav(page: Page, name: string) {
  if (name === "Thông báo") {
    await page
      .getByRole("button", { name: /^Thông báo nhanh,/ })
      .filter({ visible: true })
      .click();
    await page
      .getByRole("link", { name: "Xem tất cả thông báo", exact: true })
      .click();
    return;
  }
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("link", { name: new RegExp(`^${name}`) })
    .click();
}
async function audit(page: Page) {
  await expect(page.locator("main")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((item) => ({
      id: item.id,
      nodes: item.nodes.map((node) => ({
        target: node.target,
        reason: node.failureSummary,
      })),
    })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator("img")
      .evaluateAll((images) =>
        images.every((img) => img.complete && img.naturalWidth > 0),
      ),
  ).toBe(true);
}
async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

test("coastal welcome keeps its scene, logo and type across auth routes", async ({
  page,
}, info) => {
  if (info.project.name === "desktop")
    await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Gặp người mới. Bắt đầu từ một lời chào.",
    }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".coastal-header .brand")).toHaveCount(1);
  await expect(page.locator(".brand")).toHaveCSS("font-family", /Inter/);
  await expect(page.locator(".brand")).toHaveCSS("color", "rgb(16, 83, 71)");
  await expect(page.locator(".brand-mark")).toHaveCSS(
    "background-color",
    "rgb(23, 107, 91)",
  );
  await expect(page.locator(".coastal-auth")).toHaveCSS(
    "font-family",
    /Be Vietnam Pro/,
  );
  // One sans family across the app: the welcome accent no longer switches to a serif.
  await expect(page.locator("#welcome-title em")).not.toHaveCSS(
    "font-family",
    /Cormorant Garamond/,
  );
  await expect(page.locator(".coastal-video")).toHaveCount(0);
  const scene = await page.locator(".coastal-scene").elementHandle();
  expect(scene).not.toBeNull();
  const sceneBounds = await page.locator(".coastal-scene").boundingBox();
  const columnBounds = await page.locator(".coastal-column").boundingBox();
  if (info.project.name === "desktop") {
    expect(sceneBounds!.x + sceneBounds!.width).toBeLessThanOrEqual(
      columnBounds!.x + 1,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(960);
  } else {
    expect(sceneBounds!.y).toBeGreaterThanOrEqual(
      columnBounds!.y + columnBounds!.height - 1,
    );
  }
  await audit(page);
  await shot(page, info, "coastal-welcome");
  await page.getByRole("link", { name: "Tạo tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByLabel("Họ và tên", { exact: true })).toBeVisible();
  expect(await scene!.evaluate((node) => node.isConnected)).toBe(true);
  if (info.project.name === "mobile") {
    const formBounds = await page.locator(".coastal-column").boundingBox();
    const photoBounds = await page.locator(".coastal-scene").boundingBox();
    expect(photoBounds!.y).toBeGreaterThanOrEqual(
      formBounds!.y + formBounds!.height - 1,
    );
  }
  await page.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email sinh viên")).toBeVisible();
  expect(await scene!.evaluate((node) => node.isConnected)).toBe(true);
  await audit(page);
  await shot(page, info, "coastal-login");
});

test("coastal failed video retains its poster and usable sign-in", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let videoRequested = false;
  await page.route("**/media/coastal-loop.mp4", (route) => {
    videoRequested = true;
    return route.abort();
  });
  await page.goto("/login");
  await expect.poll(() => videoRequested).toBe(true);
  await expect(page.locator(".coastal-poster")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".coastal-poster")
        .evaluate(
          (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
        ),
    )
    .toBe(true);
  await expect(page.locator(".coastal-video")).toHaveCSS("opacity", "0");
  await page.getByLabel("Email sinh viên").fill("not-a-student@example.com");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("short");
  await page
    .getByRole("button", { name: "Đăng nhập demo", exact: true })
    .click();
  await expect(
    page.getByText("Sử dụng email sinh viên có đuôi .edu.vn."),
  ).toBeVisible();
  await shot(page, info, "coastal-video-fallback");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".coastal-video")).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

async function dragCard(
  page: Page,
  offset: number,
  touch = false,
  vertical = 0,
) {
  const bounds = await page.locator(".swipe-card").boundingBox();
  expect(bounds).not.toBeNull();
  const x = bounds!.x + bounds!.width / 2;
  const y = bounds!.y + bounds!.height / 3;
  if (touch) {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let step = 1; step <= 8; step++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: x + (offset * step) / 8, y: y + (vertical * step) / 8 },
        ],
      });
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await client.detach();
    return;
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + offset, y + vertical, { steps: 8 });
  await page.mouse.up();
}

test("discovery swipe keeps a short drag, likes right and skips left", async ({
  page,
}, info) => {
  await demo(page);
  const card = page.locator(".swipe-card");
  await expect(
    card.getByRole("img", { name: "Đã xác minh MSSV", exact: true }),
  ).toBeVisible();
  const touch = info.project.name === "mobile";
  const first = await card.boundingBox();
  await dragCard(page, 0, touch, 90);
  await dragCard(page, 25, touch);
  await expect(
    page.getByRole("heading", { name: /Trần Khánh Linh/ }),
  ).toBeVisible();
  await expect
    .poll(async () => (await card.boundingBox())!.x)
    .toBeCloseTo(first!.x, 0);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("student-dating:demo:v1")!)
          .interactions,
    ),
  ).toEqual({});
  await audit(page);
  for (const label of [
    "Bỏ qua Trần Khánh Linh",
    "Xem hồ sơ Trần Khánh Linh",
    "Thích Trần Khánh Linh",
  ]) {
    const action = page.getByRole("button", { name: label, exact: true });
    await expect(action).toBeInViewport();
    if (touch) {
      const buttonBounds = await action.boundingBox();
      const navBounds = await page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .boundingBox();
      expect(buttonBounds!.y + buttonBounds!.height).toBeLessThanOrEqual(
        navBounds!.y,
      );
    }
  }
  await shot(page, info, "swipe-discovery");
  if (touch) {
    await page.setViewportSize({ width: 320, height: 568 });
    const navBounds = await page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .boundingBox();
    const cardBounds = await card.boundingBox();
    expect(cardBounds!.x).toBeGreaterThanOrEqual(0);
    expect(cardBounds!.x + cardBounds!.width).toBeLessThanOrEqual(320);
    for (const action of await page.locator(".swipe-actions button").all()) {
      const actionBounds = await action.boundingBox();
      expect(actionBounds!.y).toBeGreaterThanOrEqual(
        cardBounds!.y + cardBounds!.height,
      );
      expect(actionBounds!.y + actionBounds!.height).toBeLessThanOrEqual(
        navBounds!.y,
      );
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await shot(page, info, "swipe-compact-mobile");
    await page.setViewportSize({ width: 740, height: 390 });
    const landscapeLike = page.getByRole("button", {
      name: "Thích Trần Khánh Linh",
      exact: true,
    });
    await landscapeLike.scrollIntoViewIfNeeded();
    const landscapeAction = await landscapeLike.boundingBox();
    const landscapeNav = await page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .boundingBox();
    expect(landscapeAction!.y).toBeGreaterThanOrEqual(0);
    expect(landscapeAction!.y + landscapeAction!.height).toBeLessThanOrEqual(
      landscapeNav!.y,
    );
    await page.screenshot({
      path: info.outputPath("swipe-landscape-mobile.png"),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await dragCard(page, 140, touch);
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
  await dragCard(page, -140, touch);
  await expect(
    page.getByRole("heading", { name: /Phạm Hải Nam/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("student-dating:demo:v1")!)
          .interactions,
    ),
  ).toEqual({ linh: "THICH", an: "BO_QUA" });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: /Phạm Hải Nam/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Bỏ qua Phạm Hải Nam", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: /Vũ Ngọc Mai/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bỏ qua Vũ Ngọc Mai", exact: true }),
  ).toBeFocused();
});

test("full demo acceptance, accessibility and persistence", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/login");
  await audit(page);
  await shot(page, info, "login");
  await page.getByRole("button", { name: "Trải nghiệm demo" }).click();
  await audit(page);
  await shot(page, info, "discovery");
  await page
    .getByRole("button", { name: "Xem hồ sơ Trần Khánh Linh", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Trần Khánh Linh");
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await page
    .getByRole("button", { name: "Thích Trần Khánh Linh", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("đã ghép đôi");
  await shot(page, info, "match");
  await page.getByRole("button", { name: "Bắt đầu trò chuyện" }).click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await page
    .getByLabel("Tin nhắn của bạn")
    .fill("Chào An! Cuối tuần mình cùng đi cà phê nhé?");
  await page.getByRole("button", { name: "Gửi tin nhắn", exact: true }).click();
  await expect(page.getByRole("log")).toContainText(
    "Chào An! Cuối tuần mình cùng đi cà phê nhé?",
  );
  await audit(page);
  await shot(page, info, "chat");
  await page.reload();
  await expect(page.getByRole("log")).toContainText(
    "Chào An! Cuối tuần mình cùng đi cà phê nhé?",
  );
  if (info.project.name === "mobile") {
    await page
      .getByRole("link", { name: "Quay lại danh sách trò chuyện" })
      .click();
    await expect(
      page.getByRole("region", { name: "Danh sách hội thoại" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Lê Hoài An/ }).click();
  }
  await nav(page, "Thông báo");
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới!/ }),
  ).toContainText("Chưa đọc");
  await audit(page);
  await shot(page, info, "notifications");
  await page.getByRole("button", { name: /Bạn có một kết nối mới!/ }).click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await nav(page, "Thông báo");
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới!/ }),
  ).toContainText("Đã đọc");
  await expect(
    page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("link", { name: "Đã thích", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("link", { name: /^Thông báo/ }),
  ).toHaveCount(0);
  await nav(page, "Hồ sơ");
  await page
    .getByLabel("Giới thiệu bản thân", { exact: true })
    .fill("Mình thích cà phê, nhạc indie và những buổi chiều bình yên.");
  await page.getByRole("button", { name: "Du lịch", exact: true }).click();
  await page.getByRole("button", { name: "Lưu hồ sơ", exact: true }).click();
  await expect(
    page.getByText("Đã lưu thành công", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("Giới thiệu bản thân", { exact: true }),
  ).toHaveValue("Mình thích cà phê, nhạc indie và những buổi chiều bình yên.");
  await expect(
    page.getByRole("button", { name: "Du lịch", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await audit(page);
  await shot(page, info, "profile");
  expect(errors).toEqual([]);
});

test("liked profiles show outgoing likes, open details and persist after reload", async ({
  page,
}, info) => {
  await demo(page);
  await nav(page, "Đã thích");
  await expect(page).toHaveURL(/\/likes$/);
  await expect(
    page.getByRole("heading", { name: "Bạn chưa thích hồ sơ nào" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Khám phá ngay", exact: true }).click();
  await page
    .getByRole("button", { name: "Thích Trần Khánh Linh", exact: true })
    .click();
  await nav(page, "Đã thích");
  const liked = page.getByRole("list", { name: "Hồ sơ đã thích" });
  await expect(liked.getByRole("listitem")).toHaveCount(1);
  await expect(liked).toContainText("Trần Khánh Linh");
  await expect(liked).not.toContainText("Lê Hoài An");
  const profile = page.getByRole("button", {
    name: "Xem hồ sơ Trần Khánh Linh",
    exact: true,
  });
  await profile.click();
  await expect(page.getByRole("dialog")).toContainText("Trần Khánh Linh");
  await expect(page.getByRole("dialog")).toContainText("Nhiếp ảnh");
  await audit(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(profile).toBeFocused();
  await page.reload();
  await expect(liked.getByRole("listitem")).toHaveCount(1);
  await expect(liked).toContainText("Trần Khánh Linh");
  await audit(page);
  await shot(page, info, "liked-profiles");
});

test("notification quick view preserves unread state, focus and full history", async ({
  page,
}, info) => {
  await demo(page);
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  const bell = page
    .getByRole("button", { name: /^Thông báo nhanh,/ })
    .filter({ visible: true });
  await expect(bell).toHaveAccessibleName("Thông báo nhanh, 1 chưa đọc");
  const bellBounds = await bell.boundingBox();
  await bell.click();
  const quickView = page.getByRole("dialog", {
    name: "Thông báo",
    exact: true,
  });
  await expect(quickView).toBeVisible();
  await expect(page).toHaveURL(/\/discover$/);
  await expect(quickView).toContainText("1 chưa đọc");
  await expect(
    quickView.getByRole("button", { name: /Lê Hoài An/ }),
  ).toContainText("Chưa đọc");
  const bounds = await quickView.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  if (info.project.name === "mobile") {
    expect(bounds!.y + bounds!.height).toBeGreaterThanOrEqual(
      viewport.height - 1,
    );
  } else {
    expect(bounds!.y).toBeGreaterThanOrEqual(
      bellBounds!.y + bellBounds!.height,
    );
  }
  await audit(page);
  await shot(page, info, "notification-quick-view");
  await page.keyboard.press("Escape");
  await expect(quickView).toHaveCount(0);
  await expect(bell).toBeFocused();
  await expect(bell).toHaveAccessibleName("Thông báo nhanh, 1 chưa đọc");
  await bell.click();
  await quickView
    .getByRole("button", { name: "Đọc tất cả", exact: true })
    .click();
  await expect(quickView).toContainText("Đã đọc");
  await page
    .getByRole("link", { name: "Xem tất cả thông báo", exact: true })
    .click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(quickView).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới! Lê Hoài An/ }),
  ).toContainText("Đã đọc");
  await page.reload();
  await expect(bell).toHaveAccessibleName("Thông báo nhanh, 0 chưa đọc");
  await bell.click();
  await quickView.getByRole("button", { name: /Lê Hoài An/ }).click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await expect(quickView).toHaveCount(0);
});

test("block cancellation, keyboard focus, filtering and exhausted discovery", async ({
  page,
}) => {
  await demo(page);
  const details = page.getByRole("button", {
    name: "Xem hồ sơ Trần Khánh Linh",
    exact: true,
  });
  async function openBlock() {
    await details.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Chặn hồ sơ", exact: true })
      .click();
  }
  await openBlock();
  await page.getByRole("button", { name: "Hủy, giữ hồ sơ" }).click();
  await expect(
    page.getByRole("heading", { name: /Trần Khánh Linh/ }),
  ).toBeVisible();
  await expect(details).toBeFocused();
  await openBlock();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(details).toBeFocused();
  await page.getByRole("button", { name: /^Bộ lọc/ }).click();
  await expect(
    page.getByRole("checkbox", {
      name: "Chỉ hiện hồ sơ đã xác minh MSSV",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Tuổi tối thiểu").fill("24");
  await page.getByLabel("Tuổi tối đa").fill("18");
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await expect(page.getByRole("alert")).toContainText("Tuổi tối thiểu");
  await page.getByLabel("Tuổi tối thiểu").fill("99");
  await page.getByLabel("Tuổi tối đa").fill("100");
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã xem hết hồ sơ phù hợp" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Điều chỉnh bộ lọc" }).click();
  await page.getByRole("button", { name: "Đặt mặc định" }).click();
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await openBlock();
  await page.getByRole("button", { name: "Xác nhận chặn" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
});

test("empty chats and notifications, and clearing read notifications", async ({
  page,
}) => {
  await demo(page);
  await nav(page, "Trò chuyện");
  await expect(
    page.getByRole("heading", { name: "Bạn chưa có cuộc trò chuyện" }),
  ).toBeVisible();
  await nav(page, "Thông báo");
  await expect(
    page.getByRole("heading", { name: "Chưa có thông báo" }),
  ).toBeVisible();
  await nav(page, "Khám phá");
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  await nav(page, "Thông báo");
  await page.getByRole("button", { name: "Đọc tất cả" }).click();
  await page.getByRole("button", { name: /^Chưa đọc/ }).click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã đọc hết thông báo" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Tất cả/ }).click();
  await page
    .getByRole("button", { name: "Ẩn thông báo từ Lê Hoài An" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chưa có thông báo" }),
  ).toBeVisible();
});

test("registration validation, email code, adult setup and password exclusion", async ({
  page,
}) => {
  await page.goto("/register");
  const create = page.getByRole("button", { name: "Tạo tài khoản" });
  const email = page.getByLabel("Email sinh viên (.edu.vn)");
  const password = page.getByLabel("Mật khẩu", { exact: true });
  await page.getByLabel("Họ và tên", { exact: true }).fill("Đỗ Thanh Hà");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("01/01/2020");
  await email.fill("ha@gmail.com");
  await password.fill("DemoOnly123!");
  await create.click();
  await expect(page.getByRole("alert")).toContainText(
    "Vui lòng dùng email sinh viên có đuôi .edu.vn",
  );
  await email.fill("24520002@gm.uit.edu.vn");
  await create.click();
  await expect(page.getByRole("alert")).toContainText(
    "Student Dating dành cho sinh viên từ 18 đến 100 tuổi.",
  );
  await page.getByLabel("Ngày sinh", { exact: true }).fill("29/02/2004");
  await create.click();
  await expect(page.getByRole("alert")).toContainText("đồng ý với điều khoản");
  await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
  await create.click();
  await expect(
    page.getByRole("heading", { name: "Xác minh email sinh viên" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Gửi lại mã sau \d+ giây$/ }),
  ).toBeDisabled();
  await expect(email).toHaveValue("24520002@gm.uit.edu.vn");
  const code = page.getByLabel("Mã xác minh");
  const verify = page.getByRole("button", { name: "Xác minh email" });
  await code.fill("000000");
  await verify.click();
  await expect(page.getByRole("alert")).toContainText(
    "Mã không đúng hoặc đã hết hạn.",
  );
  await audit(page);
  await page.getByRole("button", { name: "Quay lại" }).click();
  await expect(
    page.getByRole("heading", { name: "Tạo tài khoản" }),
  ).toBeVisible();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue(
    "Đỗ Thanh Hà",
  );
  await expect(password).toHaveValue("");
  await password.fill("DemoOnly123!");
  await create.click();
  await code.fill("123456");
  await verify.click();
  await expect(
    page.getByRole("heading", { name: "Thiết lập hồ sơ" }),
  ).toBeVisible();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue(
    "Đỗ Thanh Hà",
  );
  const persisted = await page.evaluate(() =>
    localStorage.getItem("student-dating:demo:v1"),
  );
  expect(persisted).not.toContain("DemoOnly123!");
  expect(persisted).not.toContain("password");
  await audit(page);
});

test("two matches route each notification to its own conversation", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  await page.getByRole("button", { name: "Bỏ qua Phạm Hải Nam" }).click();
  await page
    .getByRole("button", { name: "Thích Vũ Ngọc Mai", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  await page
    .getByRole("button", { name: /^Thông báo nhanh,/ })
    .filter({ visible: true })
    .click();
  await page
    .getByRole("dialog", { name: "Thông báo", exact: true })
    .getByRole("button", { name: /Bạn có một kết nối mới! Lê Hoài An/ })
    .click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await nav(page, "Thông báo");
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới! Vũ Ngọc Mai/ }),
  ).toContainText("Chưa đọc");
  await page
    .getByRole("button", { name: /Bạn có một kết nối mới! Vũ Ngọc Mai/ })
    .click();
  await expect(page).toHaveURL(/\/chat\/conversation-mai$/);
});

test("demo unmatch keeps read-only history and reconnect waits after reload or unblock", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Bắt đầu trò chuyện" }).click();
  await page.getByLabel("Tin nhắn của bạn").fill("Giữ lịch sử này");
  await page.getByRole("button", { name: "Gửi tin nhắn", exact: true }).click();
  await page.getByRole("button", { name: "Hủy kết nối", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận hủy kết nối" }).click();
  await expect(page.getByLabel("Tin nhắn của bạn")).toBeDisabled();
  await expect(page.getByRole("log")).toContainText("Giữ lịch sử này");
  await page.getByRole("button", { name: "Kết nối lại", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đang chờ kết nối lại" }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Đang chờ kết nối lại" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Tin nhắn của bạn")).toBeDisabled();
  await page.getByRole("button", { name: "Chặn", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận chặn" }).click();
  await expect(
    page.getByRole("button", { name: "Kết nối lại", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Bỏ chặn", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Kết nối lại", exact: true }),
  ).toBeEnabled();
  await expect(page.getByLabel("Tin nhắn của bạn")).toBeDisabled();
  await expect(page.getByRole("log")).toContainText("Giữ lịch sử này");
});

test("language toggle switches whole demo web between VI and EN and persists", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  const switcher = page.getByRole("group", { name: "Chọn ngôn ngữ" });
  await switcher.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: /Meet someone new\./ }),
  ).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(
    page.getByRole("heading", { name: "Discover", exact: true }),
  ).toBeVisible();
  await audit(page);

  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: /^Likes/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Likes", exact: true }),
  ).toBeVisible();
  await audit(page);

  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: /^Profile/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "My profile", exact: true }),
  ).toBeVisible();
  await audit(page);

  await page
    .getByRole("group", { name: "Select language" })
    .filter({ visible: true })
    .getByRole("button", { name: "Tiếng Việt" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(
    page.getByRole("heading", { name: "Hồ sơ của tôi", exact: true }),
  ).toBeVisible();
});
