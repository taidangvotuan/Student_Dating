import type {
  Candidate,
  DemoState,
  Preferences,
  Profile,
} from "../services/models";

export const interests = [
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
export const faculties = [
  "Khoa học máy tính",
  "Kinh tế",
  "Truyền thông",
  "Thiết kế",
  "Ngoại ngữ",
];
export const defaultPreferences: Preferences = {
  minAge: 18,
  maxAge: 26,
  preferredGender: "",
  preferredFaculty: "",
  preferredCohort: "",
  verifiedOnly: false,
};
export const avatars = [
  "/images/minh.jpg",
  "/images/linh.jpg",
  "/images/an.jpg",
  "/images/nam.jpg",
];
export const defaultProfile: Profile = {
  id: "demo-me",
  fullName: "Nguyễn Nhật Minh",
  email: "24520001@gm.uit.edu.vn",
  birthDate: "2004-08-19",
  gender: "Nam",
  faculty: "Khoa học máy tính",
  cohort: "2023",
  avatar: avatars[0],
  bio: "Hay ngồi thư viện khu A buổi chiều rồi ghé quán quen uống bạc xỉu. Thích chụp ảnh dạo quanh Làng Đại học sau giờ lab.",
  interests: ["Cà phê", "Âm nhạc", "Nhiếp ảnh"],
  connectionGoal: "Mối quan hệ nghiêm túc",
  preferences: defaultPreferences,
};
export const candidates: Candidate[] = [
  {
    ...defaultProfile,
    id: "linh",
    fullName: "Trần Khánh Linh",
    birthDate: "2005-03-12",
    gender: "Nữ",
    faculty: "Truyền thông",
    cohort: "2024",
    avatar: avatars[1],
    bio: "Đang tập chụp máy film cũ, cuối tuần hay bắt buýt vào trung tâm tìm quán cà phê nhỏ trong hẻm. Dễ bắt chuyện nếu nhắc tới ảnh hoặc nhạc Việt.",
    interests: ["Cà phê", "Nhiếp ảnh", "Du lịch"],
    connectionGoal: "Làm quen, hợp thì tiến xa",
    verified: true,
    likedMe: false,
  },
  {
    ...defaultProfile,
    id: "an",
    fullName: "Lê Hoài An",
    birthDate: "2004-06-21",
    gender: "Nữ",
    faculty: "Thiết kế",
    cohort: "2023",
    avatar: avatars[2],
    bio: "Học Thiết kế nên lúc nào trong balo cũng có sổ ký họa. Thích nghe indie trên chuyến buýt số 8 và đi xem triển lãm nhỏ mỗi đợt vơi đồ án.",
    interests: ["Thiết kế", "Âm nhạc", "Cà phê"],
    connectionGoal: "Mối quan hệ nghiêm túc",
    verified: true,
    likedMe: true,
  },
  {
    ...defaultProfile,
    id: "nam",
    fullName: "Phạm Hải Nam",
    birthDate: "2003-11-23",
    faculty: "Kinh tế",
    cohort: "2022",
    avatar: avatars[3],
    bio: "Sáng chạy vài vòng quanh hồ Đá trước ca học đầu, tối đọc truyện trinh thám. Biết nấu mấy món cơm nhà nhanh gọn sau giờ học nhóm.",
    interests: ["Chạy bộ", "Đọc sách", "Nhiếp ảnh"],
    connectionGoal: "Tìm người đồng hành lâu dài",
    verified: true,
    likedMe: false,
  },
  {
    ...defaultProfile,
    id: "mai",
    fullName: "Vũ Ngọc Mai",
    birthDate: "2005-10-09",
    gender: "Nữ",
    faculty: "Ngoại ngữ",
    cohort: "2024",
    avatar: "/images/mai.jpg",
    bio: "Mê phim điện ảnh châu Á thập niên 90 và hay tự nấu ăn ở ký túc xá dịp cuối tuần. Mong gặp bạn hợp gu đi xem suất chiếu muộn rồi bàn phim.",
    interests: ["Điện ảnh", "Nấu ăn", "Du lịch"],
    connectionGoal: "Bắt đầu từ những buổi trò chuyện tự nhiên",
    verified: false,
    likedMe: true,
  },
];
export const cohorts = [...new Set(candidates.map((person) => person.cohort))]
  .sort()
  .reverse();

export function createInitialState(): DemoState {
  return {
    version: 1,
    session: false,
    profile: structuredClone(defaultProfile),
    interactions: {},
    peerLikes: {},
    conversations: [],
    notifications: [],
  };
}
export function candidateById(id: string): Candidate | undefined {
  return candidates.find((item) => item.id === id);
}
