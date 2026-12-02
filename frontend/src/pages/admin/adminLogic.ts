import {
  ADMIN_TIME_RANGES,
  BASE_TIME_SERIES,
  ENFORCEMENT_STATUS_BASE,
  MATCH_RATE_BY_COHORT,
  MATCH_RATE_BY_FACULTY,
  MATCH_RATE_BY_INTEREST_GROUP,
  PROFILE_STATUS_BASE,
  REPORTED_ACCOUNTS_BASE,
  TOP_INTERESTS_BASE,
  VIOLATION_BREAKDOWN_BASE,
  type AdminAuditCategory,
  type AdminAuditEntry,
  type AdminTimeRangeId,
  type AdminUser,
  type AdminUserRole,
  type AdminUserStatus,
  type EnforcementStatusBucket,
  type MatchRateRow,
  type ProfileStatusBucket,
  type ReportedAccountItem,
  type TimeSeriesPoint,
  type TopInterestItem,
  type ViolationBreakdownItem,
} from "../../mocks/adminData";
import { maskEmail } from "../moderator/moderatorLogic";

export { maskEmail };

export const ROLE_LABELS: Record<AdminUserRole, string> = {
  student: "Sinh viên",
  moderator: "Kiểm duyệt viên",
  admin: "Quản trị viên",
};

export const USER_STATUS_LABELS: Record<
  AdminUserStatus,
  { label: string; badge: "active" | "pending" | "danger" | "muted" }
> = {
  active: { label: "Hoạt động", badge: "active" },
  warned: { label: "Cảnh cáo", badge: "pending" },
  temp_locked: { label: "Tạm khóa", badge: "danger" },
  perm_locked: { label: "Khóa vĩnh viễn", badge: "danger" },
  hidden: { label: "Tạm ẩn", badge: "muted" },
};

export const AUDIT_CATEGORY_LABELS: Record<AdminAuditCategory, string> = {
  role: "Phân quyền",
  status: "Trạng thái tài khoản",
  account: "Tạo tài khoản",
  config: "Cấu hình hệ thống",
  report: "Xuất báo cáo",
};

export type AdminDashboardFilters = {
  timeRange: AdminTimeRangeId;
  faculty: string;
  className: string;
  cohort: string;
  accountStatus: string;
};

export const DEFAULT_DASHBOARD_FILTERS: AdminDashboardFilters = {
  timeRange: "30d",
  faculty: "Tất cả khoa",
  className: "Tất cả lớp",
  cohort: "Tất cả khóa",
  accountStatus: "Tất cả trạng thái",
};

export type DashboardSnapshot = {
  rangeLabel: string;
  rangeSpan: string;
  kpis: {
    verifiedStudents: number;
    verifiedTrend: string;
    matchRate: number;
    matchTrend: string;
    activeChats: number;
    chatsTrend: string;
    newReports: number;
    reportsTrend: string;
  };
  series: TimeSeriesPoint[];
  totalRegistrations: number;
  totalVerified: number;
  verificationRatePercent: number;
  totalLikes: number;
  totalMatches: number;
  profileStatuses: Array<{
    label: ProfileStatusBucket;
    count: number;
    percent: number;
    tone: "active" | "muted" | "danger" | "pending";
  }>;
  enforcementStatuses: Array<{
    label: EnforcementStatusBucket;
    count: number;
    percent: number;
    tone: "pending" | "danger" | "muted";
  }>;
  matchByFaculty: MatchRateRow[];
  matchByCohort: MatchRateRow[];
  matchByInterestGroup: MatchRateRow[];
  violations: ViolationBreakdownItem[];
  totalViolations: number;
  resolvedViolations: number;
  reportedAccounts: ReportedAccountItem[];
  topInterests: TopInterestItem[];
};

const FACULTY_SHARE: Record<string, number> = {
  "Khoa học máy tính": 0.3,
  "Kinh tế": 0.22,
  "Truyền thông": 0.2,
  "Thiết kế": 0.16,
  "Ngoại ngữ": 0.12,
};

const COHORT_SHARE: Record<string, number> = {
  K2022: 0.18,
  K2023: 0.29,
  K2024: 0.33,
  K2025: 0.2,
};

const CLASS_SHARE: Record<string, number> = {
  "KHMT2024.1": 0.22,
  "KT2023.2": 0.19,
  "TT2024.1": 0.21,
  "TK2023.1": 0.18,
  "NN2025.1": 0.2,
};

const STATUS_SHARE: Record<string, number> = {
  "Đang hoạt động": 0.91,
  "Tạm ẩn": 0.06,
  "Bị khóa": 0.02,
  "Ngừng dùng": 0.01,
};

export function computeDashboardSnapshot(
  filters: AdminDashboardFilters,
): DashboardSnapshot {
  const timeMeta =
    ADMIN_TIME_RANGES.find((item) => item.id === filters.timeRange) ??
    ADMIN_TIME_RANGES[0];

  let factor = timeMeta.scale;
  if (filters.faculty !== "Tất cả khoa") {
    factor *= FACULTY_SHARE[filters.faculty] ?? 0.2;
  }
  if (filters.cohort !== "Tất cả khóa") {
    factor *= COHORT_SHARE[filters.cohort] ?? 0.25;
  }
  if (filters.className !== "Tất cả lớp") {
    factor *= CLASS_SHARE[filters.className] ?? 0.2;
  }
  if (filters.accountStatus !== "Tất cả trạng thái") {
    factor *= STATUS_SHARE[filters.accountStatus] ?? 0.25;
  }

  const isDefault =
    filters.timeRange === "30d" &&
    filters.faculty === "Tất cả khoa" &&
    filters.className === "Tất cả lớp" &&
    filters.cohort === "Tất cả khóa" &&
    filters.accountStatus === "Tất cả trạng thái";

  const scaleVal = (base: number, min = 1) =>
    isDefault ? base : Math.max(min, Math.round(base * factor));

  const series = BASE_TIME_SERIES.map((pt) => ({
    dateLabel: pt.dateLabel,
    registrations: scaleVal(pt.registrations, 2),
    verified: scaleVal(pt.verified, 1),
    likes: scaleVal(pt.likes, 12),
    matches: scaleVal(pt.matches, 4),
  }));

  const totalRegistrations = series.reduce((s, i) => s + i.registrations, 0);
  const totalVerified = series.reduce((s, i) => s + i.verified, 0);
  const totalLikes = series.reduce((s, i) => s + i.likes, 0);
  const totalMatches = series.reduce((s, i) => s + i.matches, 0);

  const verificationRatePercent =
    totalRegistrations > 0
      ? Number(((totalVerified / totalRegistrations) * 100).toFixed(1))
      : 0;

  const rawProfileCounts = PROFILE_STATUS_BASE.map((item) => {
    const matchesStatusFilter =
      filters.accountStatus === "Tất cả trạng thái" ||
      filters.accountStatus === item.label;
    return {
      ...item,
      count: matchesStatusFilter
        ? isDefault
          ? item.count
          : Math.max(1, Math.round(item.count * (factor / (filters.accountStatus !== "Tất cả trạng thái" ? STATUS_SHARE[filters.accountStatus] ?? 1 : 1))))
        : 0,
    };
  });
  const totalProfileCount = rawProfileCounts.reduce((s, i) => s + i.count, 0);
  const profileStatuses = rawProfileCounts.map((item) => ({
    ...item,
    percent:
      totalProfileCount > 0
        ? Math.round((item.count / totalProfileCount) * 100)
        : 0,
  }));

  const rawEnforce = ENFORCEMENT_STATUS_BASE.map((item) => ({
    ...item,
    count: scaleVal(item.count, 1),
  }));
  const totalEnforce = rawEnforce.reduce((s, i) => s + i.count, 0);
  const enforcementStatuses = rawEnforce.map((item) => ({
    ...item,
    percent:
      totalEnforce > 0 ? Math.round((item.count / totalEnforce) * 100) : 0,
  }));

  const scaleMatchRows = (rows: readonly MatchRateRow[]) =>
    rows.map((row) => {
      const likes = scaleVal(row.likes, 15);
      const matches = scaleVal(row.matches, 5);
      return {
        ...row,
        likes,
        matches,
        ratePercent: isDefault
          ? row.ratePercent
          : Number(((matches / Math.max(1, likes)) * 100).toFixed(1)),
      };
    });

  const matchByFaculty = scaleMatchRows(
    filters.faculty === "Tất cả khoa"
      ? MATCH_RATE_BY_FACULTY
      : MATCH_RATE_BY_FACULTY.filter((row) => row.name === filters.faculty),
  );
  const matchByCohort = scaleMatchRows(
    filters.cohort === "Tất cả khóa"
      ? MATCH_RATE_BY_COHORT
      : MATCH_RATE_BY_COHORT.filter((row) => row.name === filters.cohort),
  );
  const matchByInterestGroup = scaleMatchRows(MATCH_RATE_BY_INTEREST_GROUP);

  const violations = VIOLATION_BREAKDOWN_BASE.map((item) => {
    const total = isDefault
      ? item.total
      : Math.max(1, Math.round(item.total * factor));
    const resolved = isDefault
      ? item.resolved
      : Math.min(total, Math.max(0, Math.round(item.resolved * factor)));
    return {
      ...item,
      total,
      resolved,
    };
  });

  const totalViolations = violations.reduce((s, i) => s + i.total, 0);
  const resolvedViolations = violations.reduce((s, i) => s + i.resolved, 0);

  const reportedAccounts = REPORTED_ACCOUNTS_BASE.filter((acc) => {
    if (filters.faculty !== "Tất cả khoa" && acc.faculty !== filters.faculty) {
      return false;
    }
    if (filters.cohort !== "Tất cả khóa" && acc.cohort !== filters.cohort) {
      return false;
    }
    if (
      filters.className !== "Tất cả lớp" &&
      acc.className !== filters.className
    ) {
      return false;
    }
    if (
      filters.accountStatus !== "Tất cả trạng thái" &&
      acc.accountStatus !== filters.accountStatus
    ) {
      return false;
    }
    return true;
  });

  const topInterests = TOP_INTERESTS_BASE.map((item) => ({
    ...item,
    count: scaleVal(item.count, 18),
  }));

  const matchRate = isDefault
    ? 34.8
    : Number(
        Math.min(
          42.5,
          Math.max(26.4, 34.8 + (filters.faculty === "Truyền thông" ? 1.6 : 0)),
        ).toFixed(1),
      );

  return {
    rangeLabel: timeMeta.label,
    rangeSpan: timeMeta.rangeSpan,
    kpis: {
      verifiedStudents: scaleVal(4280, 48),
      verifiedTrend: "+12.4% so với kỳ trước",
      matchRate,
      matchTrend: "+4.2% so với kỳ trước",
      activeChats: scaleVal(1120, 14),
      chatsTrend: "+8.1% so với kỳ trước",
      newReports: isDefault ? 23 : totalViolations,
      reportsTrend: "-5.0% so với kỳ trước",
    },
    series,
    totalRegistrations,
    totalVerified,
    verificationRatePercent,
    totalLikes,
    totalMatches,
    profileStatuses,
    enforcementStatuses,
    matchByFaculty,
    matchByCohort,
    matchByInterestGroup,
    violations,
    totalViolations,
    resolvedViolations,
    reportedAccounts,
    topInterests,
  };
}

export function filterAdminUsers(
  users: readonly AdminUser[],
  query: string,
  roleFilter: "all" | AdminUserRole,
  statusFilter: "all" | AdminUserStatus,
): AdminUser[] {
  const normalized = query.trim().toLowerCase();
  return users.filter((user) => {
    if (roleFilter !== "all" && user.role !== roleFilter) return false;
    if (statusFilter !== "all" && user.status !== statusFilter) return false;
    if (!normalized) return true;
    const haystack = [
      user.fullName,
      user.email,
      user.studentId ?? "",
      user.faculty ?? "",
      user.department ?? "",
      ROLE_LABELS[user.role],
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
} {
  const safeSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page: safePage,
    totalPages,
    totalItems,
  };
}

export function formatAuditTimestamp(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mo}/${yyyy} · ${hh}:${mm}`;
}

export function formatConfigDate(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mo}/${yyyy}, ${hh}:${mm}`;
}

export function createAuditEntry(params: {
  actor: string;
  category: AdminAuditCategory;
  target: string;
  summary: string;
  now?: Date;
}): AdminAuditEntry {
  const now = params.now ?? new Date();
  return {
    id: `AUD-${now.getTime().toString().slice(-5)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    actor: params.actor,
    time: formatAuditTimestamp(now),
    category: params.category,
    target: params.target,
    summary: params.summary,
  };
}

export function isValidBusinessEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function buildDashboardCsv(
  snapshot: DashboardSnapshot,
  filters: AdminDashboardFilters,
): string {
  const lines: string[] = [
    "Bao cao thong ke CampusDate Admin",
    `Khoang thoi gian,${snapshot.rangeLabel}`,
    `Khoa,${filters.faculty}`,
    `Lop,${filters.className}`,
    `Khoa hoc,${filters.cohort}`,
    `Trang thai tai khoan,${filters.accountStatus}`,
    "",
    "Chi so KPI,Gia tri,Bien dong",
    `Tong sinh vien xac thuc,${snapshot.kpis.verifiedStudents},${snapshot.kpis.verifiedTrend}`,
    `Ty le ghep doi thanh cong,${snapshot.kpis.matchRate}%,${snapshot.kpis.matchTrend}`,
    `Phong chat dang hoat dong,${snapshot.kpis.activeChats},${snapshot.kpis.chatsTrend}`,
    `Bao cao vi pham moi,${snapshot.kpis.newReports},${snapshot.kpis.reportsTrend}`,
    "",
    "Phan loai vi pham,Tong bao cao,Da xu ly",
    ...snapshot.violations.map(
      (item) => `"${item.reason}",${item.total},${item.resolved}`,
    ),
  ];
  return `\uFEFF${lines.join("\n")}`;
}
