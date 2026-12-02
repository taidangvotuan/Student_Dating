import { test, expect, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function registerAndEnter(
  page: Page,
  email = "24520001@gm.uit.edu.vn",
  password = "StudentPass123!",
) {
  await page.goto("/register");
  await page.getByLabel("Họ và tên", { exact: true }).fill("Nguyễn Nhật Minh");
  await page.getByLabel("Email sinh viên").fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByLabel("Ngày sinh", { exact: true }).fill("2004-08-19");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Đăng ký tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: /Làm quen một chút nhé/ }),
  ).toBeVisible();
  await nav(page, "Khám phá");
  await expect(
    page.getByRole("heading", { name: /Gặp một người cùng nhịp/ }),
  ).toBeVisible();
}

async function nav(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("link", { name: new RegExp(`^${name}`) })
    .click();
}

async function openNotifications(page: Page) {
  await page.getByRole("link", { name: /^Thông báo nhanh/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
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
  });
}

test("full account auth, acceptance, accessibility and persistence", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/login");
  await expect(page.getByText("CampusDate")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Trải nghiệm demo" }),
  ).toHaveCount(0);
  await page.getByLabel("Email sinh viên").fill("unregistered@gm.uit.edu.vn");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("StudentPass123!");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("không chính xác");
  await expect(page).toHaveURL(/\/login$/);
  await audit(page);
  await shot(page, info, "login");

  const email = "24520001@gm.uit.edu.vn";
  const password = "StudentPass123!";
  await registerAndEnter(page, email, password);

  await expect(
    page.getByRole("button", { name: "Đặt lại demo" }),
  ).toHaveCount(0);
  await expect(page.getByText("Chế độ demo")).toHaveCount(0);

  if (info.project.name === "mobile") {
    const navLinks = page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("link");
    const navCount = await navLinks.count();
    expect(navCount).toBe(4);
    for (let i = 0; i < navCount; i++) {
      const box = await navLinks.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const bellBox = await page
      .getByRole("link", { name: /^Thông báo nhanh/ })
      .boundingBox();
    expect(bellBox).not.toBeNull();
    expect(bellBox!.width).toBeGreaterThanOrEqual(44);
    expect(bellBox!.height).toBeGreaterThanOrEqual(44);
  }

  await audit(page);
  await shot(page, info, "discovery");
  await expect(page.getByText("Dưới 5 km")).toBeVisible();
  if (info.project.name === "desktop") {
    await expect(
      page.getByText("← Bỏ qua · → Thích · Backspace Hoàn tác"),
    ).toBeVisible();
  }
  await expect(
    page.getByRole("button", { name: "Hoàn tác lượt bỏ qua" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Xem chi tiết Trần Khánh Linh", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Trần Khánh Linh");
  await expect(page.getByRole("dialog")).toContainText("Dưới 5 km");
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();

  await page.getByRole("button", { name: "Xem hồ sơ", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Trần Khánh Linh");
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();

  await page
    .getByRole("button", { name: "Bỏ qua Trần Khánh Linh", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
  await page
    .getByRole("button", { name: "Hoàn tác lượt bỏ qua", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Trần Khánh Linh/ }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Thích Trần Khánh Linh", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Tương hợp rồi!");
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
  await expect(page.locator(".message-row:not(.mine)")).not.toContainText(
    "Đã gửi",
  );
  await expect(page.locator(".message-row.mine")).toContainText("Đã gửi");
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
  await nav(page, "Lượt thích");
  await expect(page).toHaveURL(/\/likes$/);
  await expect(
    page.getByRole("heading", { name: /Lượt thích đã gửi/ }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Lượt thích đơn phương được bảo mật — đối phương không biết trừ khi hai bạn cùng thích nhau",
    ),
  ).toBeVisible();
  await expect(page.getByText(/Trần Khánh Linh/)).toBeVisible();
  await expect(page.getByText(/Lê Hoài An/)).toBeVisible();
  await expect(page.getByText(/Vũ Ngọc Mai/)).toHaveCount(0);
  await audit(page);
  await shot(page, info, "likes");

  await openNotifications(page);
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới!/ }),
  ).toContainText("Chưa đọc");
  await audit(page);
  await shot(page, info, "notifications");
  await page.getByRole("button", { name: /Bạn có một kết nối mới!/ }).click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await openNotifications(page);
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới!/ }),
  ).toContainText("Đã đọc");
  await expect(
    page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("link", { name: "Lượt thích", exact: true }),
  ).toBeVisible();
  await nav(page, "Hồ sơ");
  await expect(page).toHaveURL(/\/profile$/);
  if (info.project.name === "mobile") {
    const switches = page.getByRole("switch");
    await expect(switches.first()).toBeVisible();
    const switchCount = await switches.count();
    expect(switchCount).toBeGreaterThan(0);
    for (let i = 0; i < switchCount; i++) {
      const box = await switches.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  }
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

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email sinh viên").fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Gặp một người cùng nhịp/ }),
  ).toBeVisible();

  expect(errors).toEqual([]);
});

test("block cancellation, keyboard focus, filtering and exhausted discovery", async ({
  page,
}, info) => {
  await registerAndEnter(page);
  const block = page.getByRole("button", {
    name: "Chặn Trần Khánh Linh",
    exact: true,
  });
  await block.click();
  await page.getByRole("button", { name: "Hủy, giữ hồ sơ" }).click();
  await expect(
    page.getByRole("heading", { name: /Trần Khánh Linh/ }),
  ).toBeVisible();
  await expect(block).toBeFocused();
  await block.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(block).toBeFocused();
  await page.getByRole("button", { name: /^Bộ lọc/ }).click();
  await expect(page.getByText("Chỉ hồ sơ đã xác thực")).toHaveCount(0);
  await expect(page.getByLabel("Khóa học")).toBeVisible();
  await expect(page.getByLabel("Bán kính GPS")).toBeVisible();
  for (const interest of [
    "Âm nhạc",
    "Thể thao",
    "Học tập",
    "Phim ảnh",
    "Đọc sách",
    "Du lịch",
    "Trò chơi",
  ]) {
    await expect(
      page.getByRole("button", { name: interest, exact: true }),
    ).toBeVisible();
  }
  const sliderBox = await page.getByLabel("Bán kính GPS").boundingBox();
  expect(sliderBox).not.toBeNull();
  expect(sliderBox!.height).toBeGreaterThanOrEqual(44);
  if (info.project.name === "mobile") {
    expect(sliderBox!.width).toBeGreaterThanOrEqual(44);
  }
  const genderGroup = page.getByRole("radiogroup", {
    name: "Giới tính muốn gặp",
  });
  await expect(genderGroup).toBeVisible();
  for (const label of ["Nam", "Nữ", "Tất cả"]) {
    const radio = genderGroup.getByRole("radio", { name: label, exact: true });
    await expect(radio).toBeVisible();
    const radioBox = await radio.boundingBox();
    expect(radioBox).not.toBeNull();
    expect(radioBox!.width).toBeGreaterThanOrEqual(44);
    expect(radioBox!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Dưới 5 km", exact: true }).click();
  await page.getByRole("button", { name: "Dưới 20 km", exact: true }).click();
  await page.getByLabel("Tuổi tối thiểu").fill("24");
  await page.getByLabel("Tuổi tối đa").fill("18");
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await expect(page.getByRole("alert")).toContainText("Tuổi tối thiểu");
  await page.getByLabel("Tuổi tối thiểu").fill("99");
  await page.getByLabel("Tuổi tối đa").fill("100");
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã gặp hết gợi ý hôm nay" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Điều chỉnh bộ lọc" }).click();
  await page.getByRole("button", { name: "Đặt mặc định" }).click();
  await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
  await block.click();
  await page.getByRole("button", { name: "Xác nhận chặn" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Lê Hoài An/ })).toBeVisible();
});

test("empty chats and notifications, and clearing read notifications", async ({
  page,
}) => {
  await registerAndEnter(page);
  await nav(page, "Tin nhắn");
  await expect(
    page.getByRole("heading", { name: "Câu chuyện đầu tiên đang chờ bạn" }),
  ).toBeVisible();
  await openNotifications(page);
  await expect(
    page.getByRole("heading", { name: "Một chút yên tĩnh cũng thật dễ chịu" }),
  ).toBeVisible();
  await nav(page, "Khám phá");
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  await openNotifications(page);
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
    page.getByRole("heading", { name: "Một chút yên tĩnh cũng thật dễ chịu" }),
  ).toBeVisible();
});

test("registration validation, adult setup and password exclusion", async ({
  page,
}) => {
  await page.goto("/register");
  const stepper = page.getByRole("navigation", { name: "Tiến trình đăng ký" });
  await expect(stepper).toBeVisible();
  await expect(stepper).toContainText("1/3");
  await expect(stepper).toContainText("2/3");
  await expect(stepper).toContainText("3/3");
  await expect(stepper).toContainText("Tạo tài khoản");
  await expect(stepper).toContainText("Xác thực email");
  await expect(stepper).toContainText("Xác thực SV & Hồ sơ");
  await page.getByRole("button", { name: "Đăng ký tài khoản" }).click();
  await expect(
    page.getByText("Sử dụng email sinh viên có đuôi .edu.vn."),
  ).toBeVisible();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Đỗ Thanh Hà");
  await page.getByLabel("Email sinh viên").fill("24520002@gm.uit.edu.vn");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("StudentOnly123!");
  await page.getByLabel("Ngày sinh", { exact: true }).fill("2020-01-01");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Đăng ký tài khoản" }).click();
  await expect(
    page.getByText("Student Dating dành cho sinh viên từ 18 đến 100 tuổi."),
  ).toBeVisible();
  await page.getByLabel("Ngày sinh", { exact: true }).fill("2004-02-29");
  await page.getByRole("button", { name: "Đăng ký tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: /Làm quen một chút nhé/ }),
  ).toBeVisible();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue(
    "Đỗ Thanh Hà",
  );
  const persistedState = await page.evaluate(() =>
    localStorage.getItem("student-dating:demo:v1"),
  );
  const persistedAccounts = await page.evaluate(() =>
    localStorage.getItem("student-dating:accounts:v1"),
  );
  expect(persistedState).not.toContain("StudentOnly123!");
  expect(persistedState).not.toContain("password");
  expect(persistedAccounts).not.toContain("StudentOnly123!");
  expect(persistedAccounts).not.toContain('"password"');
  await audit(page);
});

test("two matches route each notification to its own conversation", async ({
  page,
}) => {
  await registerAndEnter(page);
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
  await openNotifications(page);
  await page
    .getByRole("button", { name: /Bạn có một kết nối mới! Lê Hoài An/ })
    .click();
  await expect(page).toHaveURL(/\/chat\/conversation-an$/);
  await openNotifications(page);
  await expect(
    page.getByRole("button", { name: /Bạn có một kết nối mới! Vũ Ngọc Mai/ }),
  ).toContainText("Chưa đọc");
  await page
    .getByRole("button", { name: /Bạn có một kết nối mới! Vũ Ngọc Mai/ })
    .click();
  await expect(page).toHaveURL(/\/chat\/conversation-mai$/);
});

test("chat safety menu, 44x44px modal controls, and disabled chat bars", async ({
  page,
}) => {
  await registerAndEnter(page);
  await page.getByRole("button", { name: "Bỏ qua Trần Khánh Linh" }).click();
  await page
    .getByRole("button", { name: "Thích Lê Hoài An", exact: true })
    .click();
  await page.getByRole("button", { name: "Tiếp tục khám phá" }).click();
  await page.getByRole("button", { name: "Bỏ qua Phạm Hải Nam" }).click();
  await page
    .getByRole("button", { name: "Thích Vũ Ngọc Mai", exact: true })
    .click();
  await page.getByRole("button", { name: "Bắt đầu trò chuyện" }).click();
  await expect(page).toHaveURL(/\/chat\/conversation-mai$/);

  const menuTrigger = page.getByRole("button", {
    name: "Tùy chọn cuộc trò chuyện",
  });
  await menuTrigger.click();
  for (const item of [
    "Hủy ghép đôi",
    "Xóa cuộc trò chuyện",
    "Chặn người dùng",
    "Báo cáo vi phạm",
  ]) {
    await expect(page.getByRole("menuitem", { name: item })).toBeVisible();
  }

  await page.getByRole("menuitem", { name: "Báo cáo vi phạm" }).click();
  const reportDialog = page.getByRole("dialog");
  await expect(reportDialog).toContainText("Báo cáo vi phạm");
  const closeBox = await reportDialog
    .getByRole("button", { name: "Đóng hộp thoại" })
    .boundingBox();
  expect(closeBox).not.toBeNull();
  expect(closeBox!.width).toBeGreaterThanOrEqual(44);
  expect(closeBox!.height).toBeGreaterThanOrEqual(44);
  await expect(
    reportDialog.getByRole("button", { name: "Hủy", exact: true }),
  ).toBeVisible();

  for (const reason of [
    "Hồ sơ giả mạo",
    "Hình ảnh không phù hợp",
    "Tin nhắn xúc phạm",
    "Quấy rối",
    "Vi phạm quy định cộng đồng",
  ]) {
    const radio = reportDialog.getByRole("radio", { name: reason });
    await expect(radio).toBeVisible();
    const box = await radio.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  const blockCheckbox = reportDialog.getByRole("checkbox", {
    name: "Đồng thời chặn người dùng này",
  });
  const checkboxBox = await blockCheckbox.boundingBox();
  expect(checkboxBox).not.toBeNull();
  expect(checkboxBox!.width).toBeGreaterThanOrEqual(44);
  expect(checkboxBox!.height).toBeGreaterThanOrEqual(44);

  await audit(page);
  await blockCheckbox.check();
  await reportDialog.getByRole("button", { name: "Gửi báo cáo" }).click();
  await expect(
    page.getByText("Bạn không thể nhắn tin vì người dùng này đã bị chặn"),
  ).toBeVisible();

  await page.goto("/chat/conversation-an");
  await page.getByRole("button", { name: "Tùy chọn cuộc trò chuyện" }).click();
  await page.getByRole("menuitem", { name: "Hủy ghép đôi" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Hủy ghép đôi" })
    .click();
  await expect(
    page.getByText(
      "Cuộc trò chuyện đã kết thúc do kết nối đã bị hủy hoặc đối phương không còn khả dụng",
    ),
  ).toBeVisible();
});
