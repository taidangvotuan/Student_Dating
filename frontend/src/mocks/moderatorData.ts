import { VIOLATION_REASONS, type ViolationReason } from "../services/models";

export type VerificationStatus = "pending" | "approved" | "rejected";
export type VerificationDocType = "Thẻ sinh viên" | "CCCD";

export type ModVerificationRequest = {
  id: string;
  fullName: string;
  studentId: string;
  university: string;
  faculty: string;
  className: string;
  course: string;
  email: string;
  dob: string;
  submittedAt: string;
  docType: VerificationDocType;
  docImage: string;
  secondaryDocImage: string;
  avatar: string;
  priority: "Ưu tiên" | "Thường";
  note: string;
  status: VerificationStatus;
  rejectReason?: string;
};

export type ModSla = "urgent" | "normal";
export type ModReportAssignee = "me" | null | "other";
export type ModReportStatus = "open" | "resolved";
export type ModReportDecision =
  | "Bác bỏ"
  | "Cảnh cáo"
  | "Tạm khóa"
  | "Khóa vĩnh viễn"
  | "Chuyển Quản trị viên";

export type ModReportMessage = {
  id: string;
  sender: "reporter" | "reported";
  senderLabel: string;
  body: string;
  time: string;
};

export type ModReportEvidence = {
  src: string;
  caption: string;
};

export type ModReport = {
  id: string;
  reporterName: string;
  reporterEmail: string;
  reportedName: string;
  reportedEmail: string;
  reason: ViolationReason;
  sla: ModSla;
  createdAt: string;
  assignee: ModReportAssignee;
  summary: string;
  messages: ModReportMessage[];
  evidence: ModReportEvidence[];
  status: ModReportStatus;
  decision?: ModReportDecision;
  decisionNote?: string;
};

export type ModFlaggedStatus = "flagged" | "approved" | "hidden";

export type ModFlaggedContent = {
  id: string;
  kind: "profile" | "photo";
  ownerName: string;
  ownerEmail: string;
  university: string;
  image: string;
  bioSnippet?: string;
  aiLabel: string;
  aiConfidence: number;
  flaggedAt: string;
  sensitive: boolean;
  status: ModFlaggedStatus;
};

export type ModHistoryEntry = {
  id: string;
  time: string;
  ticketId: string;
  target: string;
  action: string;
  reason: string;
};

export const MODERATOR_PROFILE = {
  name: "Nguyễn Minh Anh",
  role: "Kiểm duyệt viên",
  shift: "Ca sáng",
  syncedAt: "09:42",
} as const;

function buildCardSvg(
  kind: "STUDENT_CARD" | "CCCD",
  name: string,
  code: string,
  university: string,
  faculty: string,
  accent: string,
): string {
  const title =
    kind === "STUDENT_CARD" ? "THẺ SINH VIÊN" : "CĂN CƯỚC CÔNG DÂN";
  const sub = kind === "STUDENT_CARD" ? university : "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM";
  const labelCode = kind === "STUDENT_CARD" ? "MSSV" : "Số định danh";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <rect width="640" height="400" rx="24" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
    <rect width="640" height="84" rx="24" fill="${accent}"/>
    <rect y="56" width="640" height="28" fill="${accent}"/>
    <text x="32" y="38" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="700">${title}</text>
    <text x="32" y="66" fill="#f1f5f9" font-family="sans-serif" font-size="14">${sub}</text>
    <rect x="32" y="114" width="144" height="184" rx="12" fill="#e2e8f0" stroke="#94a3b8"/>
    <circle cx="104" cy="176" r="32" fill="#94a3b8"/>
    <path d="M56 268c6-30 26-44 48-44s42 14 48 44" fill="#94a3b8"/>
    <text x="204" y="144" fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600">HỌ VÀ TÊN</text>
    <text x="204" y="174" fill="#0f172a" font-family="sans-serif" font-size="24" font-weight="700">${name}</text>
    <text x="204" y="216" fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600">${labelCode}</text>
    <text x="204" y="244" fill="#0f172a" font-family="sans-serif" font-size="20" font-weight="700">${code}</text>
    <text x="204" y="286" fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600">ĐƠN VỊ / KHOA</text>
    <text x="204" y="314" fill="#334155" font-family="sans-serif" font-size="18" font-weight="600">${faculty}</text>
    <rect x="32" y="334" width="576" height="34" rx="8" fill="#f1f5f9"/>
    <text x="48" y="356" fill="#475569" font-family="monospace" font-size="14">ID-VERIFY · ${code} · CAMPUSDATE DEMO</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const INITIAL_VERIFICATIONS: ModVerificationRequest[] = [
  {
    id: "VR-1024",
    fullName: "Nguyễn Hoàng Nam",
    studentId: "24520123",
    university: "ĐH Công nghệ Thông tin - ĐHQG TP.HCM",
    faculty: "Khoa học Máy tính",
    className: "KHMT2024.1",
    course: "K2024 (2024 - 2028)",
    email: "24520123@gm.uit.edu.vn",
    dob: "14/05/2006",
    submittedAt: "09:15 · Hôm nay",
    docType: "Thẻ sinh viên",
    docImage: buildCardSvg(
      "STUDENT_CARD",
      "NGUYỄN HOÀNG NAM",
      "24520123",
      "ĐH Công nghệ Thông tin (UIT)",
      "Khoa học Máy tính · KHMT2024.1",
      "#6d28d9",
    ),
    secondaryDocImage: buildCardSvg(
      "CCCD",
      "NGUYỄN HOÀNG NAM",
      "079206014821",
      "Cục Cảnh sát QLHC về TTXH",
      "Thường trú: TP. Thủ Đức, TP.HCM",
      "#0369a1",
    ),
    avatar: "/images/nam.jpg",
    priority: "Ưu tiên",
    note: "Ảnh thẻ chụp rõ nét, email .edu.vn khớp MSSV",
    status: "pending",
  },
  {
    id: "VR-1025",
    fullName: "Trần Thảo My",
    studentId: "23520884",
    university: "ĐH Kinh tế TP.HCM (UEH)",
    faculty: "Marketing & Truyền thông",
    className: "MAR2023.2",
    course: "K2023 (2023 - 2027)",
    email: "mytran.23520884@st.ueh.edu.vn",
    dob: "22/09/2005",
    submittedAt: "09:08 · Hôm nay",
    docType: "Thẻ sinh viên",
    docImage: buildCardSvg(
      "STUDENT_CARD",
      "TRẦN THẢO MY",
      "23520884",
      "ĐH Kinh tế TP.HCM (UEH)",
      "Marketing · MAR2023.2",
      "#be123c",
    ),
    secondaryDocImage: buildCardSvg(
      "CCCD",
      "TRẦN THẢO MY",
      "079305029140",
      "Cục Cảnh sát QLHC về TTXH",
      "Thường trú: Quận 3, TP.HCM",
      "#0369a1",
    ),
    avatar: "/images/linh.jpg",
    priority: "Ưu tiên",
    note: "Đăng ký lần 2 sau khi cập nhật ảnh sáng hơn",
    status: "pending",
  },
  {
    id: "VR-1026",
    fullName: "Lê Minh Khang",
    studentId: "22110412",
    university: "ĐH Bách khoa - ĐHQG TP.HCM",
    faculty: "Kỹ thuật Phần mềm",
    className: "MT22KTPM",
    course: "K2022 (2022 - 2026)",
    email: "khang.le22110412@hcmut.edu.vn",
    dob: "03/11/2004",
    submittedAt: "08:50 · Hôm nay",
    docType: "CCCD",
    docImage: buildCardSvg(
      "CCCD",
      "LÊ MINH KHANG",
      "079204008312",
      "Cục Cảnh sát QLHC về TTXH",
      "Thường trú: Quận 10, TP.HCM",
      "#0369a1",
    ),
    secondaryDocImage: buildCardSvg(
      "STUDENT_CARD",
      "LÊ MINH KHANG",
      "22110412",
      "ĐH Bách khoa TP.HCM (HCMUT)",
      "Kỹ thuật Phần mềm · MT22KTPM",
      "#047857",
    ),
    avatar: "/images/minh.jpg",
    priority: "Thường",
    note: "Đối chiếu ngày sinh và họ tên giữa CCCD và thẻ SV",
    status: "pending",
  },
  {
    id: "VR-1027",
    fullName: "Phạm Ngọc Anh",
    studentId: "24730195",
    university: "ĐH Khoa học Tự nhiên - ĐHQG TP.HCM",
    faculty: "Thiết kế & Đa phương tiện",
    className: "24DPT1",
    course: "K2024 (2024 - 2028)",
    email: "pnanh.24730195@student.hcmus.edu.vn",
    dob: "18/01/2006",
    submittedAt: "08:32 · Hôm nay",
    docType: "Thẻ sinh viên",
    docImage: buildCardSvg(
      "STUDENT_CARD",
      "PHẠM NGỌC ANH",
      "24730195",
      "ĐH Khoa học Tự nhiên (HCMUS)",
      "Đa phương tiện · 24DPT1",
      "#6d28d9",
    ),
    secondaryDocImage: buildCardSvg(
      "CCCD",
      "PHẠM NGỌC ANH",
      "079306011294",
      "Cục Cảnh sát QLHC về TTXH",
      "Thường trú: Bình Thạnh, TP.HCM",
      "#0369a1",
    ),
    avatar: "/images/an.jpg",
    priority: "Thường",
    note: "Chờ kiểm tra tên lớp trên thẻ vật lý",
    status: "pending",
  },
  {
    id: "VR-1028",
    fullName: "Võ Gia Huy",
    studentId: "23510772",
    university: "ĐH Công nghệ Thông tin - ĐHQG TP.HCM",
    faculty: "An toàn Thông tin",
    className: "ATTT2023.1",
    course: "K2023 (2023 - 2027)",
    email: "23510772@gm.uit.edu.vn",
    dob: "29/07/2005",
    submittedAt: "08:05 · Hôm nay",
    docType: "Thẻ sinh viên",
    docImage: buildCardSvg(
      "STUDENT_CARD",
      "VÕ GIA HUY",
      "23510772",
      "ĐH Công nghệ Thông tin (UIT)",
      "An toàn Thông tin · ATTT2023.1",
      "#6d28d9",
    ),
    secondaryDocImage: buildCardSvg(
      "CCCD",
      "VÕ GIA HUY",
      "079205009188",
      "Cục Cảnh sát QLHC về TTXH",
      "Thường trú: Tân Bình, TP.HCM",
      "#0369a1",
    ),
    avatar: "/images/mai.jpg",
    priority: "Thường",
    note: "Hồ sơ đầy đủ thông tin",
    status: "pending",
  },
];

export const INITIAL_REPORTS: ModReport[] = [
  {
    id: "RP-2051",
    reporterName: "Mai Phương",
    reporterEmail: "23520411@gm.uit.edu.vn",
    reportedName: "Trần Quốc Bảo",
    reportedEmail: "24520123@gm.uit.edu.vn",
    reason: VIOLATION_REASONS[2], // "Tin nhắn xúc phạm"
    sla: "urgent",
    createdAt: "09:30 · Hôm nay",
    assignee: "me",
    summary:
      "Người dùng gửi tin nhắn công kích, dùng từ ngữ xúc phạm sau khi bị từ chối lời mời hẹn.",
    messages: [
      {
        id: "m1",
        sender: "reporter",
        senderLabel: "Người báo cáo",
        body: "Chào bạn, mình thấy tụi mình chưa hợp lắm nên xin phép dừng trò chuyện nhé.",
        time: "09:18",
      },
      {
        id: "m2",
        sender: "reported",
        senderLabel: "Người bị báo cáo",
        body: "Tưởng mình cao giá lắm hả? Lên app làm màu chứ có gì đâu mà chảnh.",
        time: "09:20",
      },
      {
        id: "m3",
        sender: "reported",
        senderLabel: "Người bị báo cáo",
        body: "Đồ thiếu tôn trọng, đừng để gặp lại trong trường.",
        time: "09:21",
      },
    ],
    evidence: [
      {
        src: "/images/nam.jpg",
        caption: "Ảnh hồ sơ đính kèm khi đối chiếu danh tính tài khoản bị báo cáo",
      },
    ],
    status: "open",
  },
  {
    id: "RP-2052",
    reporterName: "Lan Anh",
    reporterEmail: "22520901@gm.uit.edu.vn",
    reportedName: "Ngô Minh Tuấn",
    reportedEmail: "23520771@gm.uit.edu.vn",
    reason: VIOLATION_REASONS[3], // "Quấy rối"
    sla: "urgent",
    createdAt: "09:12 · Hôm nay",
    assignee: null,
    summary:
      "Liên tục nhắn tin làm phiền, gửi thông điệp bám đuôi và đòi hỏi gặp riêng dù đã từ chối nhiều lần.",
    messages: [
      {
        id: "m4",
        sender: "reported",
        senderLabel: "Người bị báo cáo",
        body: "Chiều nay 5h anh đứng chờ ở cổng B nhé, em không ra anh nhắn tiếp tới tối.",
        time: "08:55",
      },
      {
        id: "m5",
        sender: "reporter",
        senderLabel: "Người báo cáo",
        body: "Bạn đừng làm phiền mình nữa, mình sẽ báo cáo nếu bạn còn nhắn.",
        time: "08:59",
      },
    ],
    evidence: [
      {
        src: "/images/minh.jpg",
        caption: "Ảnh đại diện tài khoản bị báo cáo quấy rối",
      },
    ],
    status: "open",
  },
  {
    id: "RP-2053",
    reporterName: "Hoàng Yến",
    reporterEmail: "24520344@gm.uit.edu.vn",
    reportedName: "Đặng Hữu Phước",
    reportedEmail: "24529918@gm.uit.edu.vn",
    reason: VIOLATION_REASONS[0], // "Hồ sơ giả mạo"
    sla: "normal",
    createdAt: "08:40 · Hôm nay",
    assignee: "me",
    summary:
      "Sử dụng ảnh người nổi tiếng/ảnh mạng làm ảnh đại diện và khai thông tin khoa không tồn tại.",
    messages: [
      {
        id: "m6",
        sender: "reporter",
        senderLabel: "Người báo cáo",
        body: "Mình thấy tài khoản này lấy ảnh từ mạng và tự nhận là sinh viên năm 3 khoa khác.",
        time: "08:38",
      },
    ],
    evidence: [
      {
        src: "/images/an.jpg",
        caption: "Ảnh đại diện bị nghi vấn lấy từ nguồn bên ngoài",
      },
    ],
    status: "open",
  },
  {
    id: "RP-2054",
    reporterName: "Minh Thư",
    reporterEmail: "23520190@gm.uit.edu.vn",
    reportedName: "Lý Gia Bảo",
    reportedEmail: "23520554@gm.uit.edu.vn",
    reason: VIOLATION_REASONS[1], // "Hình ảnh không phù hợp"
    sla: "urgent",
    createdAt: "08:25 · Hôm nay",
    assignee: null,
    summary:
      "Ảnh tải lên trong thư viện hồ sơ có nội dung phản cảm, không phù hợp môi trường học đường.",
    messages: [
      {
        id: "m7",
        sender: "reporter",
        senderLabel: "Người báo cáo",
        body: "Ảnh thứ 2 trong hồ sơ bạn này có cử chỉ phản cảm và trang phục không phù hợp.",
        time: "08:23",
      },
    ],
    evidence: [
      {
        src: "/images/mai.jpg",
        caption: "Ảnh trích xuất từ bộ sưu tập hồ sơ bị báo cáo",
      },
    ],
    status: "open",
  },
  {
    id: "RP-2055",
    reporterName: "Gia Hân",
    reporterEmail: "22520618@gm.uit.edu.vn",
    reportedName: "Phan Văn Đạt",
    reportedEmail: "22520499@gm.uit.edu.vn",
    reason: VIOLATION_REASONS[4], // "Vi phạm quy định cộng đồng"
    sla: "normal",
    createdAt: "Hôm qua · 21:10",
    assignee: null,
    summary:
      "Tài khoản quảng cáo bán khóa học, gửi link tiếp thị hàng loạt trong khung trò chuyện.",
    messages: [
      {
        id: "m8",
        sender: "reported",
        senderLabel: "Người bị báo cáo",
        body: "Nhận kèo làm bài hộ + bán tài khoản giá sinh viên, inbox zalo mình nhé!",
        time: "21:05",
      },
    ],
    evidence: [
      {
        src: "/images/linh.jpg",
        caption: "Ảnh hồ sơ kèm nội dung rao bán dịch vụ trái quy định",
      },
    ],
    status: "open",
  },
];

export const INITIAL_FLAGGED_CONTENT: ModFlaggedContent[] = [
  {
    id: "FC-3012",
    kind: "photo",
    ownerName: "Nguyễn Tuấn Kiệt",
    ownerEmail: "24520712@gm.uit.edu.vn",
    university: "ĐH Công nghệ Thông tin - ĐHQG TP.HCM",
    image: "/images/nam.jpg",
    aiLabel: "Nghi vấn hình ảnh nhạy cảm / trang phục không phù hợp",
    aiConfidence: 0.92,
    flaggedAt: "09:35 · Hôm nay",
    sensitive: true,
    status: "flagged",
  },
  {
    id: "FC-3013",
    kind: "profile",
    ownerName: "Trương Bảo Ngọc",
    ownerEmail: "23520815@gm.uit.edu.vn",
    university: "ĐH Kinh tế TP.HCM (UEH)",
    image: "/images/linh.jpg",
    bioSnippet:
      "Nhận PR sự kiện và gửi link nhóm Telegram bên ngoài để nhận quà tặng sinh viên...",
    aiLabel: "Phát hiện liên kết ngoài / dấu hiệu spam quảng cáo",
    aiConfidence: 0.87,
    flaggedAt: "09:10 · Hôm nay",
    sensitive: false,
    status: "flagged",
  },
  {
    id: "FC-3014",
    kind: "photo",
    ownerName: "Lê Quốc Thịnh",
    ownerEmail: "22110920@hcmut.edu.vn",
    university: "ĐH Bách khoa - ĐHQG TP.HCM",
    image: "/images/minh.jpg",
    aiLabel: "Ảnh chứa văn bản QR / số điện thoại cá nhân công khai",
    aiConfidence: 0.79,
    flaggedAt: "08:48 · Hôm nay",
    sensitive: true,
    status: "flagged",
  },
  {
    id: "FC-3015",
    kind: "profile",
    ownerName: "Đinh Hải Yến",
    ownerEmail: "24730288@student.hcmus.edu.vn",
    university: "ĐH Khoa học Tự nhiên - ĐHQG TP.HCM",
    image: "/images/mai.jpg",
    bioSnippet:
      "Thích đi cà phê học bài cuối tuần, tìm bạn cùng trường trao đổi tiếng Anh.",
    aiLabel: "Cảnh báo nhầm tiềm năng — ảnh mờ ở góc phòng tối",
    aiConfidence: 0.64,
    flaggedAt: "08:20 · Hôm nay",
    sensitive: true,
    status: "flagged",
  },
];

export const INITIAL_HISTORY: ModHistoryEntry[] = [
  {
    id: "HIS-9001",
    time: "08:45 · Hôm nay",
    ticketId: "VR-1021",
    target: "Đoàn Thanh Tùng (24520089)",
    action: "Phê duyệt thẻ sinh viên",
    reason: "Thông tin họ tên, MSSV và email .edu.vn trùng khớp hoàn toàn",
  },
  {
    id: "HIS-9002",
    time: "08:12 · Hôm nay",
    ticketId: "RP-2048",
    target: "Phạm Anh Quân (2352****@gm.uit.edu.vn)",
    action: "Cảnh cáo",
    reason: "Nhắc nhở hành vi gửi tin nhắn lặp lại gây phiền toái cho người khác",
  },
];
