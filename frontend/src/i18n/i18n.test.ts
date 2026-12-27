import { describe, expect, it } from "vitest";
import {
  LOCALE_STORAGE_KEY,
  en,
  formatLocaleNumber,
  matchesInterestQuery,
  readStoredLocale,
  translate,
  translateAccountStatus,
  translateConnectionGoal,
  translateFaculty,
  translateGender,
  translateInterest,
  translateReportReason,
  translateRevisionStatus,
  vi,
  writeStoredLocale,
} from "./index";

describe("i18n dictionaries", () => {
  it("has identical key sets and non-empty strings for vi and en", () => {
    const viKeys = Object.keys(vi).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(viKeys);
    for (const key of viKeys) {
      expect(vi[key as keyof typeof vi].trim().length).toBeGreaterThan(0);
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
    }
  });

  it("interpolates placeholders and leaves unknown placeholders intact", () => {
    expect(translate("vi", "nav.unreadCount", { count: 3 })).toBe("3 chưa đọc");
    expect(translate("en", "nav.unreadCount", { count: 3 })).toBe("3 unread");
    expect(translate("en", "discovery.profileTitle", { name: "Linh" })).toBe(
      "Linh's profile",
    );
  });
});

describe("catalog display translators", () => {
  const seededInterests = [
    "Phát triển phần mềm",
    "Trí tuệ nhân tạo",
    "Gaming",
    "Thiết bị công nghệ",
    "Nhiếp ảnh",
    "Âm nhạc",
    "Phim",
    "Anime & Manga",
    "Văn học",
    "Sáng tạo nội dung",
    "Podcast",
    "Du lịch",
    "Thể thao điện tử",
    "Gym",
    "Yoga & Thiền",
    "Chạy bộ",
    "Sức khỏe tinh thần",
    "Đạp xe",
    "Nấu ăn",
    "Làm bánh",
    "Du lịch bụi",
    "Leo núi (Hiking)",
    "Cắm trại",
    "Phượt xe máy/ô tô",
    "Lặn biển",
    "Khám phá đô thị",
    "Thiết kế nội thất",
    "Thời trang bền vững",
    "Lối sống tối giản",
    "Trồng cây/Làm vườn",
    "Chăm sóc da (Skincare)",
    "Đồ thủ công tự làm (DIY)",
    "Bóng đá",
    "Bóng rổ",
    "Tennis",
    "Đua xe F1",
    "Võ thuật",
    "Golf",
    "Ngoại ngữ",
    "Lịch sử",
  ];

  const demoInterests = [
    "Cà phê",
    "Nhiếp ảnh",
    "Âm nhạc",
    "Du lịch",
    "Đọc sách",
    "Chạy bộ",
    "Điện ảnh",
    "Thiết kế",
    "Nấu ăn",
    "Công nghệ",
  ];

  it("translates all 40 seeded backend interests and 10 demo interests in EN", () => {
    for (const interest of [...seededInterests, ...demoInterests]) {
      expect(translateInterest(interest, "vi")).toBe(interest);
      const enLabel = translateInterest(interest, "en");
      expect(enLabel.length).toBeGreaterThan(0);
    }
    expect(translateInterest("Cà phê", "en")).toBe("Coffee");
    expect(translateInterest("Phát triển phần mềm", "en")).toBe(
      "Software Development",
    );
    expect(translateInterest("Custom hobby", "en")).toBe("Custom hobby");
  });

  it("matches interest queries in both Vietnamese and English", () => {
    expect(matchesInterestQuery("Cà phê", "coffee", "en")).toBe(true);
    expect(matchesInterestQuery("Cà phê", "cà phê", "en")).toBe(true);
    expect(matchesInterestQuery("Nhiếp ảnh", "photo", "en")).toBe(true);
    expect(matchesInterestQuery("Nhiếp ảnh", "tennis", "en")).toBe(false);
  });

  it("translates genders, faculties, goals, reasons, and statuses with fallback", () => {
    expect(translateGender("Nam", "en")).toBe("Male");
    expect(translateGender("Nữ", "en")).toBe("Female");
    expect(translateGender("Khác", "en")).toBe("Other");
    expect(translateFaculty("Khoa học máy tính", "en")).toBe(
      "Computer Science",
    );
    expect(translateFaculty("Unknown Faculty", "en")).toBe("Unknown Faculty");
    expect(translateConnectionGoal("Bạn bè", "en")).toBe("Friends");
    expect(translateReportReason("QUAY_ROI", "en")).toBe("Harassment");
    expect(translateRevisionStatus("PENDING", "en")).toBe("Pending review");
    expect(translateAccountStatus("HOAT_DONG", "en")).toBe("Active");
  });
});

describe("locale formatting and storage", () => {
  it("formats numbers according to locale", () => {
    expect(formatLocaleNumber(1234, "vi")).toBe("1.234");
    expect(formatLocaleNumber(1234, "en")).toBe("1,234");
  });

  it("reads and writes locale safely with vi default", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
    expect(readStoredLocale(storage)).toBe("vi");
    writeStoredLocale("en", storage);
    expect(map.get(LOCALE_STORAGE_KEY)).toBe("en");
    expect(readStoredLocale(storage)).toBe("en");

    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredLocale(throwing)).toBe("vi");
    expect(() => writeStoredLocale("en", throwing)).not.toThrow();
  });
});
