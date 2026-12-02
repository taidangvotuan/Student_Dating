import { describe, expect, it } from "vitest";
import { VIOLATION_REASONS } from "../../services/models";
import {
  CONTENT_STATUS_LABELS,
  REPORT_DECISIONS,
  SLA_LABELS,
  createHistoryEntry,
  formatConfidence,
  maskEmail,
} from "./moderatorLogic";

describe("moderatorLogic", () => {
  it("masks student email local part while keeping domain", () => {
    expect(maskEmail("24520123@gm.uit.edu.vn")).toBe("2452****@gm.uit.edu.vn");
    expect(maskEmail("abc@uit.edu.vn")).toBe("ab****@uit.edu.vn");
    expect(maskEmail("invalid")).toBe("invalid");
  });

  it("formats SLA labels and AI confidence percentages", () => {
    expect(SLA_LABELS.urgent).toBe("Khẩn cấp - 15p");
    expect(SLA_LABELS.normal).toBe("Thường - 24h");
    expect(formatConfidence(0.92)).toBe("92%");
    expect(formatConfidence(1.5)).toBe("100%");
    expect(formatConfidence(-0.2)).toBe("0%");
  });

  it("exposes 5 fixed violation reasons and 5 report decisions", () => {
    expect(VIOLATION_REASONS).toEqual([
      "Hồ sơ giả mạo",
      "Hình ảnh không phù hợp",
      "Tin nhắn xúc phạm",
      "Quấy rối",
      "Vi phạm quy định cộng đồng",
    ]);
    expect(REPORT_DECISIONS).toHaveLength(5);
    expect(CONTENT_STATUS_LABELS.flagged).toBe("Bị gắn cờ");
  });

  it("creates formatted history entries", () => {
    const entry = createHistoryEntry({
      ticketId: "VR-1024",
      target: "Nguyễn Hoàng Nam",
      action: "Phê duyệt",
      reason: "Khớp thông tin",
      now: new Date(2026, 11, 2, 9, 5),
    });
    expect(entry.time).toBe("09:05 · 02/12/2026");
    expect(entry.ticketId).toBe("VR-1024");
    expect(entry.action).toBe("Phê duyệt");
  });
});
