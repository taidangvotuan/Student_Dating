import { describe, expect, it } from "vitest";
import { INTEREST_FILTER_GROUPS } from "../../mocks/data";
import {
  INITIAL_ADMIN_USERS,
  INITIAL_INTEREST_CATEGORIES,
} from "../../mocks/adminData";
import { VIOLATION_REASONS } from "../../services/models";
import {
  DEFAULT_DASHBOARD_FILTERS,
  ROLE_LABELS,
  USER_STATUS_LABELS,
  buildDashboardCsv,
  computeDashboardSnapshot,
  createAuditEntry,
  filterAdminUsers,
  maskEmail,
  paginateItems,
} from "./adminLogic";

describe("adminLogic", () => {
  it("maps roles and statuses to clean Vietnamese labels without raw enums", () => {
    expect(ROLE_LABELS).toEqual({
      student: "Sinh viên",
      moderator: "Kiểm duyệt viên",
      admin: "Quản trị viên",
    });
    expect(Object.values(ROLE_LABELS).join(" ")).not.toMatch(
      /SINH_VIEN|KIEM_DUYET_VIEN|QUAN_TRI_VIEN/,
    );
    expect(USER_STATUS_LABELS.active.label).toBe("Hoạt động");
    expect(USER_STATUS_LABELS.temp_locked.label).toBe("Tạm khóa");
    expect(USER_STATUS_LABELS.perm_locked.label).toBe("Khóa vĩnh viễn");
  });

  it("computes default dashboard snapshot matching baseline KPIs and 5 fixed violation reasons", () => {
    const snap = computeDashboardSnapshot(DEFAULT_DASHBOARD_FILTERS);
    expect(snap.kpis.verifiedStudents).toBe(4280);
    expect(snap.kpis.matchRate).toBe(34.8);
    expect(snap.kpis.activeChats).toBe(1120);
    expect(snap.kpis.newReports).toBe(23);
    expect(snap.kpis.reportsTrend).toBe("-5.0% so với kỳ trước");
    expect(snap.violations.map((v) => v.reason)).toEqual([...VIOLATION_REASONS]);
    expect(snap.totalViolations).toBe(23);
    expect(snap.profileStatuses.map((p) => p.label)).toEqual([
      "Đang hoạt động",
      "Tạm ẩn",
      "Bị khóa",
      "Ngừng dùng",
    ]);
    expect(snap.enforcementStatuses.map((e) => e.label)).toEqual([
      "Cảnh cáo",
      "Tạm khóa",
      "Khóa vĩnh viễn",
    ]);
  });

  it("recalculates dashboard snapshot when filters change", () => {
    const filtered = computeDashboardSnapshot({
      ...DEFAULT_DASHBOARD_FILTERS,
      timeRange: "hk1-2026",
      faculty: "Khoa học máy tính",
    });
    expect(filtered.rangeLabel).toBe("Học kỳ 1 - 2026/2027");
    expect(filtered.kpis.verifiedStudents).toBeLessThan(4280);
    expect(filtered.matchByFaculty).toHaveLength(1);
    expect(filtered.reportedAccounts.every((a) => a.faculty === "Khoa học máy tính")).toBe(
      true,
    );
  });

  it("synchronizes all 7 interest categories with INTEREST_FILTER_GROUPS", () => {
    expect(INITIAL_INTEREST_CATEGORIES).toHaveLength(7);
    expect(INITIAL_INTEREST_CATEGORIES.map((c) => c.name)).toEqual(
      INTEREST_FILTER_GROUPS.map((g) => g.label),
    );
  });

  it("masks emails while preserving domain", () => {
    expect(maskEmail("tuan.nm23520771@gm.uit.edu.vn")).toBe(
      "tuan****@gm.uit.edu.vn",
    );
  });

  it("filters and paginates admin users cleanly", () => {
    const mods = filterAdminUsers(INITIAL_ADMIN_USERS, "", "moderator", "all");
    expect(mods.length).toBeGreaterThanOrEqual(2);
    expect(mods.every((u) => u.role === "moderator")).toBe(true);

    const page1 = paginateItems(INITIAL_ADMIN_USERS, 1, 6);
    expect(page1.items).toHaveLength(6);
    expect(page1.totalPages).toBe(3);

    const clamped = paginateItems(INITIAL_ADMIN_USERS, 99, 6);
    expect(clamped.page).toBe(3);
  });

  it("creates formatted audit entries and CSV export content", () => {
    const entry = createAuditEntry({
      actor: "Nguyễn Minh Anh",
      category: "role",
      target: "Lê Minh Quân",
      summary: "Lê Minh Quân: Kiểm duyệt viên → Quản trị viên",
      now: new Date(2026, 11, 2, 10, 5),
    });
    expect(entry.time).toBe("02/12/2026 · 10:05");
    expect(entry.category).toBe("role");

    const snap = computeDashboardSnapshot(DEFAULT_DASHBOARD_FILTERS);
    const csv = buildDashboardCsv(snap, DEFAULT_DASHBOARD_FILTERS);
    expect(csv).toContain("Bao cao thong ke CampusDate Admin");
    expect(csv).toContain("4280");
    expect(csv).toContain("Hồ sơ giả mạo");
  });
});
