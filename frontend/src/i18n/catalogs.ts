import type { Locale } from "./types";

const genderEn: Record<string, string> = {
  Nam: "Male",
  Nữ: "Female",
  Khác: "Other",
};

const interestEn: Record<string, string> = {
  // 40 seeded backend interests (backend/prisma/seeding/interests.ts)
  "Phát triển phần mềm": "Software Development",
  "Trí tuệ nhân tạo": "Artificial Intelligence",
  Gaming: "Gaming",
  "Thiết bị công nghệ": "Tech Gadgets",
  "Nhiếp ảnh": "Photography",
  "Âm nhạc": "Music",
  Phim: "Movies",
  "Anime & Manga": "Anime & Manga",
  "Văn học": "Literature",
  "Sáng tạo nội dung": "Content Creation",
  Podcast: "Podcasts",
  "Du lịch": "Travel",
  "Thể thao điện tử": "Esports",
  Gym: "Gym",
  "Yoga & Thiền": "Yoga & Meditation",
  "Chạy bộ": "Running",
  "Sức khỏe tinh thần": "Mental Wellness",
  "Đạp xe": "Cycling",
  "Nấu ăn": "Cooking",
  "Làm bánh": "Baking",
  "Du lịch bụi": "Backpacking",
  "Leo núi (Hiking)": "Hiking",
  "Cắm trại": "Camping",
  "Phượt xe máy/ô tô": "Road Trips",
  "Lặn biển": "Scuba Diving",
  "Khám phá đô thị": "Urban Exploration",
  "Thiết kế nội thất": "Interior Design",
  "Thời trang bền vững": "Sustainable Fashion",
  "Lối sống tối giản": "Minimalism",
  "Trồng cây/Làm vườn": "Gardening",
  "Chăm sóc da (Skincare)": "Skincare",
  "Đồ thủ công tự làm (DIY)": "DIY Crafts",
  "Bóng đá": "Football",
  "Bóng rổ": "Basketball",
  Tennis: "Tennis",
  "Đua xe F1": "Formula 1",
  "Võ thuật": "Martial Arts",
  Golf: "Golf",
  "Ngoại ngữ": "Foreign Languages",
  "Lịch sử": "History",
  // Additional demo interests (frontend/src/mocks/data.ts)
  "Cà phê": "Coffee",
  "Đọc sách": "Reading",
  "Điện ảnh": "Cinema",
  "Thiết kế": "Design",
  "Công nghệ": "Technology",
};

const facultyEn: Record<string, string> = {
  "Khoa học máy tính": "Computer Science",
  "Kinh tế": "Economics",
  "Truyền thông": "Communications",
  "Thiết kế": "Design",
  "Ngoại ngữ": "Foreign Languages",
  "Kỹ thuật phần mềm": "Software Engineering",
  "Hệ thống thông tin": "Information Systems",
  "Kỹ thuật máy tính": "Computer Engineering",
  "Mạng máy tính và Truyền thông": "Computer Networks & Communications",
  "Khoa học dữ liệu": "Data Science",
  "Công nghệ thông tin": "Information Technology",
  "An toàn thông tin": "Information Security",
  "Thương mại điện tử": "E-commerce",
  KHMT: "CS (KHMT)",
  KTPM: "SE (KTPM)",
  HTTT: "IS (HTTT)",
  KTMT: "CE (KTMT)",
  MMTT: "NC (MMTT)",
  KHDL: "DS (KHDL)",
  CNTT: "IT (CNTT)",
  ATTT: "InfoSec (ATTT)",
  TMĐT: "E-com (TMĐT)",
};

const goalEn: Record<string, string> = {
  "Mối quan hệ nghiêm túc": "Serious relationship",
  "Tìm hiểu nghiêm túc": "Serious dating",
  "Tìm hiểu": "Getting to know each other",
  "Kết bạn": "Making friends",
  "Bạn bè": "Friends",
  "Bạn cùng học": "Study buddy",
  "Trò chuyện": "Casual chat",
  "Chưa xác định": "Not sure yet",
};

const reportReasonVi: Record<string, string> = {
  QUAY_ROI: "Quấy rối",
  NOI_DUNG_KHONG_PHU_HOP: "Nội dung không phù hợp",
  LUA_DAO: "Lừa đảo",
  GIA_MAO: "Giả mạo",
  SPAM: "Tin rác",
  KHAC: "Lý do khác",
};

const reportReasonEn: Record<string, string> = {
  QUAY_ROI: "Harassment",
  NOI_DUNG_KHONG_PHU_HOP: "Inappropriate content",
  LUA_DAO: "Scam / Fraud",
  GIA_MAO: "Impersonation",
  SPAM: "Spam",
  KHAC: "Other reason",
};

const revisionStatusVi: Record<string, string> = {
  CHO_DUYET: "Đang chờ duyệt",
  PENDING: "Đang chờ duyệt",
  DA_DUYET: "Đã duyệt",
  APPROVED: "Đã duyệt",
  TU_CHOI: "Cần chỉnh sửa lại",
  REJECTED: "Cần chỉnh sửa lại",
};

const revisionStatusEn: Record<string, string> = {
  CHO_DUYET: "Pending review",
  PENDING: "Pending review",
  DA_DUYET: "Approved",
  APPROVED: "Approved",
  TU_CHOI: "Needs revision",
  REJECTED: "Needs revision",
};

const accountStatusVi: Record<string, string> = {
  HOAT_DONG: "Hoạt động",
  TAM_KHOA: "Tài khoản đang tạm khóa để xem xét.",
  BI_KHOA: "Tài khoản đã bị khóa quyền truy cập.",
  CAM_VINH_VIEN: "Tài khoản đã ngừng quyền truy cập.",
  VO_HIEU_HOA: "Tài khoản đang tạm ngừng hoạt động.",
};

const accountStatusEn: Record<string, string> = {
  HOAT_DONG: "Active",
  TAM_KHOA: "Your account is temporarily suspended for review.",
  BI_KHOA: "Your account access has been locked.",
  CAM_VINH_VIEN: "Your account has been permanently banned.",
  VO_HIEU_HOA: "Your account is currently deactivated.",
};

export function translateGender(value: string, locale: Locale): string {
  if (locale === "vi") return value;
  return genderEn[value] ?? value;
}

export function translateInterest(value: string, locale: Locale): string {
  if (locale === "vi") return value;
  return interestEn[value] ?? value;
}

export function matchesInterestQuery(
  name: string,
  query: string,
  locale: Locale,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (name.toLowerCase().includes(needle)) return true;
  const translated = translateInterest(name, locale).toLowerCase();
  return translated.includes(needle);
}

export function translateFaculty(value: string, locale: Locale): string {
  if (locale === "vi") return value;
  return facultyEn[value] ?? value;
}

export function translateConnectionGoal(value: string, locale: Locale): string {
  if (locale === "vi") return value;
  return goalEn[value] ?? value;
}

export function translateReportReason(code: string, locale: Locale): string {
  return locale === "en"
    ? (reportReasonEn[code] ?? reportReasonVi[code] ?? code)
    : (reportReasonVi[code] ?? code);
}

export function translateRevisionStatus(
  status: string,
  locale: Locale,
): string {
  return locale === "en"
    ? (revisionStatusEn[status] ?? revisionStatusVi[status] ?? status)
    : (revisionStatusVi[status] ?? status);
}

export function translateAccountStatus(status: string, locale: Locale): string {
  return locale === "en"
    ? (accountStatusEn[status] ?? accountStatusVi[status] ?? status)
    : (accountStatusVi[status] ?? status);
}

export const CATALOG_INTEREST_KEYS = Object.keys(interestEn);
