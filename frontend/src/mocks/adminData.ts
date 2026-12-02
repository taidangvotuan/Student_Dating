import { VIOLATION_REASONS, type ViolationReason } from "../services/models";
import { COHORTS, INTEREST_FILTER_GROUPS, faculties } from "./data";

export const ADMIN_PROFILE = {
  name: "Nguyễn Minh Anh",
  role: "Quản trị viên hệ thống",
  email: "anh.nm@hust.edu.vn",
  syncedAt: "09:55",
} as const;

export type AdminTimeRangeId =
  | "30d"
  | "hk1-2026"
  | "hk2-2025"
  | "7d"
  | "90d";

export const ADMIN_TIME_RANGES: ReadonlyArray<{
  id: AdminTimeRangeId;
  label: string;
  rangeSpan: string;
  scale: number;
}> = [
  { id: "30d", label: "30 ngày qua", rangeSpan: "01–30/11/2026", scale: 1 },
  {
    id: "hk1-2026",
    label: "Học kỳ 1 - 2026/2027",
    rangeSpan: "01/09–30/11/2026",
    scale: 2.35,
  },
  {
    id: "hk2-2025",
    label: "Học kỳ 2 - 2025/2026",
    rangeSpan: "01/02–31/05/2026",
    scale: 2.1,
  },
  { id: "7d", label: "7 ngày qua", rangeSpan: "24–30/11/2026", scale: 0.34 },
  {
    id: "90d",
    label: "90 ngày qua",
    rangeSpan: "01/09–30/11/2026",
    scale: 2.65,
  },
];

export const ADMIN_FACULTIES = ["Tất cả khoa", ...faculties] as const;

export const ADMIN_CLASSES = [
  "Tất cả lớp",
  "KHMT2024.1",
  "KT2023.2",
  "TT2024.1",
  "TK2023.1",
  "NN2025.1",
] as const;

export const ADMIN_COHORTS = [
  "Tất cả khóa",
  ...COHORTS.map((c) => `K${c}`),
] as const;

export const ADMIN_ACCOUNT_STATUS_FILTERS = [
  "Tất cả trạng thái",
  "Đang hoạt động",
  "Tạm ẩn",
  "Bị khóa",
  "Ngừng dùng",
] as const;

export type ProfileStatusBucket =
  | "Đang hoạt động"
  | "Tạm ẩn"
  | "Bị khóa"
  | "Ngừng dùng";

export type EnforcementStatusBucket =
  | "Cảnh cáo"
  | "Tạm khóa"
  | "Khóa vĩnh viễn";

export type TimeSeriesPoint = {
  dateLabel: string;
  registrations: number;
  verified: number;
  likes: number;
  matches: number;
};

export const BASE_TIME_SERIES: readonly TimeSeriesPoint[] = [
  { dateLabel: "01/11", registrations: 145, verified: 122, likes: 1620, matches: 520 },
  { dateLabel: "06/11", registrations: 184, verified: 158, likes: 1890, matches: 640 },
  { dateLabel: "11/11", registrations: 228, verified: 196, likes: 2240, matches: 780 },
  { dateLabel: "16/11", registrations: 205, verified: 179, likes: 2110, matches: 735 },
  { dateLabel: "21/11", registrations: 264, verified: 231, likes: 2560, matches: 895 },
  { dateLabel: "26/11", registrations: 242, verified: 216, likes: 2480, matches: 860 },
  { dateLabel: "30/11", registrations: 288, verified: 254, likes: 2790, matches: 985 },
];

export const PROFILE_STATUS_BASE: ReadonlyArray<{
  label: ProfileStatusBucket;
  count: number;
  tone: "active" | "muted" | "danger" | "pending";
}> = [
  { label: "Đang hoạt động", count: 3890, tone: "active" },
  { label: "Tạm ẩn", count: 248, tone: "muted" },
  { label: "Bị khóa", count: 94, tone: "danger" },
  { label: "Ngừng dùng", count: 48, tone: "pending" },
];

export const ENFORCEMENT_STATUS_BASE: ReadonlyArray<{
  label: EnforcementStatusBucket;
  count: number;
  tone: "pending" | "danger" | "muted";
}> = [
  { label: "Cảnh cáo", count: 142, tone: "pending" },
  { label: "Tạm khóa", count: 68, tone: "danger" },
  { label: "Khóa vĩnh viễn", count: 26, tone: "muted" },
];

export type MatchRateRow = {
  name: string;
  likes: number;
  matches: number;
  ratePercent: number;
};

export const MATCH_RATE_BY_FACULTY: readonly MatchRateRow[] = [
  { name: "Khoa học máy tính", likes: 4820, matches: 1740, ratePercent: 36.1 },
  { name: "Truyền thông", likes: 3640, matches: 1325, ratePercent: 36.4 },
  { name: "Thiết kế", likes: 2510, matches: 892, ratePercent: 35.5 },
  { name: "Kinh tế", likes: 3190, matches: 1058, ratePercent: 33.2 },
  { name: "Ngoại ngữ", likes: 1530, matches: 495, ratePercent: 32.4 },
];

export const MATCH_RATE_BY_COHORT: readonly MatchRateRow[] = [
  { name: "K2024", likes: 5210, matches: 1895, ratePercent: 36.4 },
  { name: "K2023", likes: 4680, matches: 1645, ratePercent: 35.1 },
  { name: "K2025", likes: 3420, matches: 1170, ratePercent: 34.2 },
  { name: "K2022", likes: 2380, matches: 790, ratePercent: 33.2 },
];

export const MATCH_RATE_BY_INTEREST_GROUP: readonly MatchRateRow[] = [
  { name: "Âm nhạc", likes: 3480, matches: 1310, ratePercent: 37.6 },
  { name: "Thể thao", likes: 2890, matches: 1045, ratePercent: 36.2 },
  { name: "Đọc sách", likes: 2240, matches: 796, ratePercent: 35.5 },
  { name: "Du lịch", likes: 2610, matches: 905, ratePercent: 34.7 },
  { name: "Học tập", likes: 1940, matches: 650, ratePercent: 33.5 },
  { name: "Phim ảnh", likes: 1580, matches: 518, ratePercent: 32.8 },
  { name: "Trò chơi", likes: 950, matches: 294, ratePercent: 30.9 },
];

export type ViolationBreakdownItem = {
  reason: ViolationReason;
  total: number;
  resolved: number;
  color: string;
};

export const VIOLATION_BREAKDOWN_BASE: readonly ViolationBreakdownItem[] = [
  { reason: VIOLATION_REASONS[0], total: 6, resolved: 5, color: "#7c3aed" },
  { reason: VIOLATION_REASONS[1], total: 4, resolved: 4, color: "#0ea5e9" },
  { reason: VIOLATION_REASONS[2], total: 5, resolved: 4, color: "#f59e0b" },
  { reason: VIOLATION_REASONS[3], total: 5, resolved: 4, color: "#ef4444" },
  { reason: VIOLATION_REASONS[4], total: 3, resolved: 3, color: "#10b981" },
];

export type ReportedAccountItem = {
  id: string;
  fullName: string;
  email: string;
  faculty: string;
  cohort: string;
  className: string;
  reportCount: number;
  mainReason: ViolationReason;
  enforcementStatus: "Cảnh cáo" | "Tạm khóa" | "Khóa vĩnh viễn" | "Đang xử lý";
  accountStatus: ProfileStatusBucket;
  updatedAt: string;
};

export const REPORTED_ACCOUNTS_BASE: readonly ReportedAccountItem[] = [
  {
    id: "RA-01",
    fullName: "Ngô Minh Tuấn",
    email: "tuan.nm23520771@gm.uit.edu.vn",
    faculty: "Khoa học máy tính",
    cohort: "K2023",
    className: "KHMT2024.1",
    reportCount: 6,
    mainReason: VIOLATION_REASONS[3],
    enforcementStatus: "Tạm khóa",
    accountStatus: "Bị khóa",
    updatedAt: "30/11 · 09:12",
  },
  {
    id: "RA-02",
    fullName: "Đặng Hữu Phước",
    email: "phuoc.dh24529918@gm.uit.edu.vn",
    faculty: "Kinh tế",
    cohort: "K2024",
    className: "KT2023.2",
    reportCount: 5,
    mainReason: VIOLATION_REASONS[0],
    enforcementStatus: "Đang xử lý",
    accountStatus: "Tạm ẩn",
    updatedAt: "30/11 · 08:40",
  },
  {
    id: "RA-03",
    fullName: "Trần Quốc Bảo",
    email: "bao.tq24520123@gm.uit.edu.vn",
    faculty: "Truyền thông",
    cohort: "K2024",
    className: "TT2024.1",
    reportCount: 4,
    mainReason: VIOLATION_REASONS[2],
    enforcementStatus: "Cảnh cáo",
    accountStatus: "Đang hoạt động",
    updatedAt: "29/11 · 21:15",
  },
  {
    id: "RA-04",
    fullName: "Phan Văn Đạt",
    email: "dat.pv22520499@gm.uit.edu.vn",
    faculty: "Thiết kế",
    cohort: "K2022",
    className: "TK2023.1",
    reportCount: 4,
    mainReason: VIOLATION_REASONS[4],
    enforcementStatus: "Khóa vĩnh viễn",
    accountStatus: "Bị khóa",
    updatedAt: "29/11 · 18:05",
  },
  {
    id: "RA-05",
    fullName: "Lý Gia Bảo",
    email: "bao.lg23520554@gm.uit.edu.vn",
    faculty: "Ngoại ngữ",
    cohort: "K2025",
    className: "NN2025.1",
    reportCount: 3,
    mainReason: VIOLATION_REASONS[1],
    enforcementStatus: "Đang xử lý",
    accountStatus: "Đang hoạt động",
    updatedAt: "28/11 · 16:40",
  },
  {
    id: "RA-06",
    fullName: "Đỗ Đức Anh",
    email: "anh.dd22520311@hust.edu.vn",
    faculty: "Kinh tế",
    cohort: "K2022",
    className: "KT2023.2",
    reportCount: 2,
    mainReason: VIOLATION_REASONS[2],
    enforcementStatus: "Cảnh cáo",
    accountStatus: "Ngừng dùng",
    updatedAt: "27/11 · 14:18",
  },
];

export type TopInterestItem = {
  rank: string;
  name: string;
  group: string;
  count: number;
};

export const TOP_INTERESTS_BASE: readonly TopInterestItem[] = [
  { rank: "01", name: "Indie", group: "Âm nhạc", count: 1284 },
  { rank: "02", name: "Cầu lông", group: "Thể thao", count: 1096 },
  { rank: "03", name: "Cà phê", group: "Đọc sách", count: 982 },
  { rank: "04", name: "Đọc sách", group: "Đọc sách", count: 846 },
  { rank: "05", name: "Lập trình", group: "Học tập", count: 728 },
  { rank: "06", name: "Du lịch", group: "Du lịch", count: 640 },
];

/* ==========================================================================
   Users & RBAC (Màn 2)
   ========================================================================== */
export type AdminUserRole = "student" | "moderator" | "admin";
export type AdminUserStatus =
  | "active"
  | "warned"
  | "temp_locked"
  | "perm_locked"
  | "hidden";

export type AdminUser = {
  id: string;
  fullName: string;
  email: string;
  studentId?: string;
  faculty?: string;
  department?: string;
  role: AdminUserRole;
  verified: boolean | null;
  status: AdminUserStatus;
  lastLoginDate: string;
  lastLoginTime: string;
};

export const INITIAL_ADMIN_USERS: AdminUser[] = [
  {
    id: "U-1001",
    fullName: "Nguyễn Hoàng Nam",
    email: "nam.nh@hust.edu.vn",
    studentId: "24520123",
    faculty: "Khoa học máy tính",
    role: "student",
    verified: true,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "09:42",
  },
  {
    id: "U-1002",
    fullName: "Trần Thùy Linh",
    email: "linh.tt@hust.edu.vn",
    studentId: "24520418",
    faculty: "Truyền thông",
    role: "student",
    verified: true,
    status: "warned",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "08:15",
  },
  {
    id: "U-1003",
    fullName: "Lê Minh Quân",
    email: "quan.lm@hust.edu.vn",
    department: "Phòng Công tác Sinh viên",
    role: "moderator",
    verified: null,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "09:30",
  },
  {
    id: "U-1004",
    fullName: "Phạm Ngọc Hà",
    email: "ha.pn@hust.edu.vn",
    studentId: "23520719",
    faculty: "Thiết kế",
    role: "student",
    verified: true,
    status: "temp_locked",
    lastLoginDate: "28/11/2026",
    lastLoginTime: "21:06",
  },
  {
    id: "U-1005",
    fullName: "Đỗ Đức Anh",
    email: "anh.dd@hust.edu.vn",
    studentId: "22520311",
    faculty: "Kinh tế",
    role: "student",
    verified: true,
    status: "perm_locked",
    lastLoginDate: "25/11/2026",
    lastLoginTime: "17:24",
  },
  {
    id: "U-1006",
    fullName: "Nguyễn Minh Anh",
    email: "anh.nm@hust.edu.vn",
    department: "Ban Quản trị Hệ thống",
    role: "admin",
    verified: null,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "09:55",
  },
  {
    id: "U-1007",
    fullName: "Võ Gia Huy",
    email: "huy.vg@gm.uit.edu.vn",
    studentId: "23510772",
    faculty: "Khoa học máy tính",
    role: "student",
    verified: true,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "07:50",
  },
  {
    id: "U-1008",
    fullName: "Trần Thảo My",
    email: "my.tt@st.ueh.edu.vn",
    studentId: "23520884",
    faculty: "Kinh tế",
    role: "student",
    verified: false,
    status: "active",
    lastLoginDate: "29/11/2026",
    lastLoginTime: "22:18",
  },
  {
    id: "U-1009",
    fullName: "Huỳnh Bảo Trâm",
    email: "tram.hb@hust.edu.vn",
    department: "Tổ Kiểm duyệt An toàn",
    role: "moderator",
    verified: null,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "09:10",
  },
  {
    id: "U-1010",
    fullName: "Ngô Minh Tuấn",
    email: "tuan.nm23520771@gm.uit.edu.vn",
    studentId: "23520771",
    faculty: "Khoa học máy tính",
    role: "student",
    verified: true,
    status: "temp_locked",
    lastLoginDate: "29/11/2026",
    lastLoginTime: "19:40",
  },
  {
    id: "U-1011",
    fullName: "Bùi Phương Thảo",
    email: "thao.bp@hust.edu.vn",
    studentId: "24520905",
    faculty: "Ngoại ngữ",
    role: "student",
    verified: true,
    status: "hidden",
    lastLoginDate: "26/11/2026",
    lastLoginTime: "14:22",
  },
  {
    id: "U-1012",
    fullName: "Lê Hoài An",
    email: "an.lh@gm.uit.edu.vn",
    studentId: "23520019",
    faculty: "Thiết kế",
    role: "student",
    verified: true,
    status: "active",
    lastLoginDate: "30/11/2026",
    lastLoginTime: "08:58",
  },
  {
    id: "U-1013",
    fullName: "Trương Quốc Khánh",
    email: "khanh.tq@hust.edu.vn",
    department: "Phòng Hạ tầng Số",
    role: "admin",
    verified: null,
    status: "active",
    lastLoginDate: "29/11/2026",
    lastLoginTime: "16:05",
  },
  {
    id: "U-1014",
    fullName: "Phan Văn Đạt",
    email: "dat.pv22520499@gm.uit.edu.vn",
    studentId: "22520499",
    faculty: "Thiết kế",
    role: "student",
    verified: true,
    status: "perm_locked",
    lastLoginDate: "24/11/2026",
    lastLoginTime: "11:32",
  },
];

/* ==========================================================================
   Audit Log (Lịch sử kiểm toán)
   ========================================================================== */
export type AdminAuditCategory =
  | "role"
  | "status"
  | "account"
  | "config"
  | "report";

export type AdminAuditEntry = {
  id: string;
  actor: string;
  time: string;
  category: AdminAuditCategory;
  target: string;
  summary: string;
};

export const INITIAL_AUDIT_LOGS: AdminAuditEntry[] = [
  {
    id: "AUD-5006",
    actor: "Nguyễn Minh Anh",
    time: "30/11/2026 · 09:20",
    category: "config",
    target: "URL độc hại",
    summary: "Thêm URL campus-reward.example vào danh sách chặn tự động",
  },
  {
    id: "AUD-5005",
    actor: "Nguyễn Minh Anh",
    time: "30/11/2026 · 09:10",
    category: "role",
    target: "Lê Minh Quân",
    summary: "Lê Minh Quân: Sinh viên → Kiểm duyệt viên",
  },
  {
    id: "AUD-5004",
    actor: "Nguyễn Minh Anh",
    time: "29/11/2026 · 16:45",
    category: "config",
    target: "Từ khóa cấm",
    summary: 'Thêm từ khóa “mua bán tài khoản” và bật áp dụng',
  },
  {
    id: "AUD-5003",
    actor: "Trương Quốc Khánh",
    time: "29/11/2026 · 14:35",
    category: "status",
    target: "Phạm Ngọc Hà",
    summary: "Tạm khóa tài khoản 7 ngày do gửi liên kết quảng cáo lặp lại",
  },
  {
    id: "AUD-5002",
    actor: "Nguyễn Minh Anh",
    time: "28/11/2026 · 10:15",
    category: "account",
    target: "Huỳnh Bảo Trâm",
    summary: "Tạo mới tài khoản nghiệp vụ vai trò Kiểm duyệt viên",
  },
  {
    id: "AUD-5001",
    actor: "Trương Quốc Khánh",
    time: "27/11/2026 · 17:05",
    category: "status",
    target: "Đỗ Đức Anh",
    summary: "Khóa vĩnh viễn tài khoản sau 3 lần vi phạm quy định cộng đồng",
  },
];

/* ==========================================================================
   Config & Interests (Màn 3) — Synchronized 7 groups with INTEREST_FILTER_GROUPS
   ========================================================================== */
export type AdminInterestTag = {
  id: string;
  code: string;
  name: string;
  description: string;
  studentCount: number;
  visible: boolean;
};

export type AdminInterestCategory = {
  id: string;
  name: string;
  visible: boolean;
  tags: AdminInterestTag[];
};

const TAG_DETAILS: Record<string, { description: string; count: number }> = {
  "Âm nhạc": { description: "Nghe nhạc đa thể loại và chia sẻ playlist", count: 1120 },
  Indie: { description: "Âm nhạc độc lập, giàu cá tính", count: 1284 },
  "Nhạc Việt": { description: "V-Pop, ballad và nhạc trẻ Việt Nam", count: 968 },
  Guitar: { description: "Chơi đàn acoustic, đệm hát giao lưu", count: 642 },
  "K-pop": { description: "Âm nhạc và văn hóa thần tượng Hàn Quốc", count: 856 },
  "Cầu lông": { description: "Đánh cầu lông giao lưu sau giờ học", count: 1096 },
  "Chạy bộ": { description: "Chạy bộ công viên, rèn luyện sức bền", count: 784 },
  "Bơi lội": { description: "Bơi thư giãn và vận động cuối tuần", count: 468 },
  "Bóng rổ": { description: "Giao hữu bóng rổ sân trường", count: 590 },
  "Lập trình": { description: "Phát triển phần mềm, hackathon và AI", count: 728 },
  "Ngoại ngữ": { description: "Trao đổi tiếng Anh, Nhật, Hàn, Trung", count: 695 },
  "Nghiên cứu": { description: "Nghiên cứu khoa học và học thuật", count: 412 },
  "Công nghệ": { description: "Xu hướng công nghệ và sản phẩm số", count: 814 },
  "Thiết kế": { description: "UI/UX, đồ họa và sáng tạo thị giác", count: 622 },
  "Điện ảnh": { description: "Xem phim rạp và thảo luận điện ảnh", count: 745 },
  Anime: { description: "Phim hoạt hình và văn hóa Nhật Bản", count: 688 },
  "Phim Hàn": { description: "Phim truyền hình và điện ảnh Hàn Quốc", count: 615 },
  "Tài liệu": { description: "Phim tài liệu khoa học và lịch sử", count: 318 },
  "Đọc sách": { description: "Đọc sách và trao đổi góc nhìn", count: 846 },
  "Tiểu thuyết": { description: "Văn học hiện đại và tiểu thuyết", count: 574 },
  "Sách kỹ năng": { description: "Phát triển bản thân và tư duy", count: 492 },
  "Cà phê": { description: "Khám phá quán cà phê học bài yên tĩnh", count: 982 },
  "Du lịch": { description: "Khám phá địa điểm mới cùng bạn bè", count: 640 },
  "Khám phá": { description: "Trải nghiệm văn hóa, ẩm thực địa phương", count: 588 },
  "Cắm trại": { description: "Dã ngoại ngoài trời cuối tuần", count: 454 },
  "Nhiếp ảnh": { description: "Chụp ảnh đường phố, film và chân dung", count: 716 },
  "Board game": { description: "Chơi board game cùng nhóm bạn", count: 530 },
  "Trò chơi điện tử": { description: "Esports, co-op và giải trí nhẹ nhàng", count: 678 },
  "Nấu ăn": { description: "Tự nấu ăn và chia sẻ công thức", count: 612 },
};

let tagCounter = 1;
export const INITIAL_INTEREST_CATEGORIES: AdminInterestCategory[] =
  INTEREST_FILTER_GROUPS.map((group, groupIndex) => ({
    id: `CAT-${groupIndex + 1}`,
    name: group.label,
    visible: true,
    tags: group.tags.map((tagName) => {
      const meta = TAG_DETAILS[tagName] ?? {
        description: `Sở thích thuộc nhóm ${group.label}`,
        count: 320,
      };
      const code = `ST${String(tagCounter++).padStart(3, "0")}`;
      return {
        id: code,
        code,
        name: tagName,
        description: meta.description,
        studentCount: meta.count,
        visible: true,
      };
    }),
  }));

export type BannedFilterType = "keyword" | "url";

export type BannedFilterItem = {
  id: string;
  pattern: string;
  type: BannedFilterType;
  active: boolean;
  addedBy: string;
  addedAt: string;
};

export const INITIAL_BANNED_FILTERS: BannedFilterItem[] = [
  {
    id: "BF-01",
    pattern: "lừa đảo đầu tư",
    type: "keyword",
    active: true,
    addedBy: "Nguyễn Minh Anh",
    addedAt: "25/11/2026",
  },
  {
    id: "BF-02",
    pattern: "mua bán tài khoản",
    type: "keyword",
    active: true,
    addedBy: "Lê Minh Quân",
    addedAt: "29/11/2026",
  },
  {
    id: "BF-03",
    pattern: "nhận quà miễn phí",
    type: "keyword",
    active: true,
    addedBy: "Nguyễn Minh Anh",
    addedAt: "27/11/2026",
  },
  {
    id: "BF-04",
    pattern: "campus-reward.example",
    type: "url",
    active: true,
    addedBy: "Nguyễn Minh Anh",
    addedAt: "30/11/2026",
  },
  {
    id: "BF-05",
    pattern: "làm bài thuê trọn gói",
    type: "keyword",
    active: true,
    addedBy: "Huỳnh Bảo Trâm",
    addedAt: "24/11/2026",
  },
  {
    id: "BF-06",
    pattern: "tang-qua-sinh-vien.invalid",
    type: "url",
    active: false,
    addedBy: "Trương Quốc Khánh",
    addedAt: "20/11/2026",
  },
];

export const INITIAL_COMMUNITY_GUIDELINES = `1. Xác thực danh tính trung thực
- Chỉ sử dụng email sinh viên (.edu.vn) và thẻ sinh viên hợp lệ của chính bạn.
- Không mạo danh sinh viên khác, giảng viên hoặc tổ chức nhà trường.

2. Tôn trọng và an toàn trong giao tiếp
- Không gửi tin nhắn quấy rối, công kích, phân biệt đối xử hoặc đe dọa.
- Tôn trọng quyết định từ chối, hủy ghép đôi hoặc chặn từ người khác.

3. Nội dung hồ sơ lành mạnh
- Không tải lên hình ảnh phản cảm, bạo lực hoặc chứa thông tin cá nhân nhạy cảm (CCCD, số điện thoại công khai).
- Nghiêm cấm quảng cáo, lôi kéo đầu tư, mua bán tài khoản hoặc chia sẻ liên kết độc hại.

4. Cơ chế xử lý vi phạm
- Mọi báo cáo được đội ngũ Kiểm duyệt viên xem xét theo SLA. Tùy mức độ vi phạm, hệ thống áp dụng: Cảnh cáo, Tạm khóa hoặc Khóa vĩnh viễn.`;

export const INITIAL_MAINTENANCE_MESSAGE =
  "Hệ thống CampusDate đang bảo trì định kỳ để nâng cấp hiệu năng và đồng bộ dữ liệu xác thực sinh viên. Vui lòng quay lại sau ít phút.";
