// Fills the local Supabase stack with synthetic, realistic-looking demo data:
// interest catalog, semesters, ~24 UIT students with avatars, likes, matches,
// chats, notifications, reports and moderation queues.
// Every person here is fictional. Run it after seed-live-pilot.mjs on a fresh local stack.
import { createHash, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
function fixtureUrl(value) {
  try {
    return new URL(value ?? '');
  } catch {
    throw new Error('A disposable service URL is missing or invalid.');
  }
}
if (env.PILOT_E2E_DISPOSABLE !== '1') {
  throw new Error('Demo seeding requires explicit disposable mode.');
}
const db = fixtureUrl(env.DATABASE_URL);
const auth = fixtureUrl(env.SUPABASE_URL);
if (
  db.hostname !== '127.0.0.1' ||
  db.port !== '54322' ||
  auth.hostname !== '127.0.0.1' ||
  auth.port !== '54321'
) {
  throw new Error('Demo seeding requires the disposable loopback Supabase stack.');
}

// Bind the validated URL; DIRECT_DATABASE_URL must never override this guard.
const prisma = new PrismaClient({ datasources: { db: { url: db.href } } });
const supabase = createClient(auth.origin, env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEMO_PASSWORD = 'Demo-UIT-2026';
const BUCKET = 'media-content';

// ---------------------------------------------------------------- catalog
const INTEREST_GROUPS = {
  'Công nghệ': ['Phát triển phần mềm', 'Trí tuệ nhân tạo', 'Gaming', 'Thiết bị công nghệ', 'Thể thao điện tử'],
  'Nghệ thuật và giải trí': ['Nhiếp ảnh', 'Âm nhạc', 'Phim', 'Anime & Manga', 'Văn học', 'Sáng tạo nội dung', 'Podcast'],
  'Thể thao và sức khỏe': ['Gym', 'Yoga & Thiền', 'Chạy bộ', 'Sức khỏe tinh thần', 'Đạp xe', 'Bóng đá', 'Bóng rổ', 'Tennis', 'Đua xe F1', 'Võ thuật', 'Golf'],
  'Du lịch và khám phá': ['Du lịch', 'Du lịch bụi', 'Leo núi (Hiking)', 'Cắm trại', 'Phượt xe máy/ô tô', 'Lặn biển', 'Khám phá đô thị'],
  'Phong cách sống': ['Nấu ăn', 'Làm bánh', 'Thiết kế nội thất', 'Thời trang bền vững', 'Lối sống tối giản', 'Trồng cây/Làm vườn', 'Chăm sóc da (Skincare)', 'Đồ thủ công tự làm (DIY)'],
  'Học thuật': ['Ngoại ngữ', 'Lịch sử'],
};
const SEMESTERS = [
  { name: 'HK1 2026-2027', startsOn: '2026-09-07', endsOn: '2027-01-17' },
  { name: 'HK2 2026-2027', startsOn: '2027-02-15', endsOn: '2027-06-27' },
];
const FACULTY = {
  KHMT: 'Khoa học Máy tính',
  KTMT: 'Kỹ thuật Máy tính',
  KTPM: 'Công nghệ Phần mềm',
  HTTT: 'Hệ thống Thông tin',
  MMTT: 'Mạng máy tính và Truyền thông',
  KHDL: 'Khoa học và Kỹ thuật Thông tin',
};

// ---------------------------------------------------------------- students
// state: published (default) | hidden | pending-new | pending-update | deactivated
const STUDENTS = [
  { key: 'ngocanh', name: 'Nguyễn Ngọc Anh', gender: 'Nữ', faculty: 'KTPM', cohort: '2022', birth: '2004-03-12', goal: 'Tìm hiểu nghiêm túc', bio: 'Dev frontend chăm chỉ, nghiện cà phê muối. Chiều nào rảnh cũng ra hồ đá ngắm hoàng hôn, đang tìm người đi cùng.', interests: ['Phát triển phần mềm', 'Nhiếp ảnh', 'Du lịch', 'Âm nhạc'] },
  { key: 'minhkhang', name: 'Trần Minh Khang', gender: 'Nam', faculty: 'KHMT', cohort: '2022', birth: '2004-07-21', goal: 'Bạn bè trước, rồi tính tiếp', bio: 'Mê thuật toán và bóng rổ. Thứ 7 hay ở sân KTX khu B. Rủ đi ăn bánh tráng trộn là đồng ý liền.', interests: ['Trí tuệ nhân tạo', 'Bóng rổ', 'Gaming', 'Phim'] },
  { key: 'thaovy', name: 'Lê Thảo Vy', gender: 'Nữ', faculty: 'HTTT', cohort: '2023', birth: '2005-01-09', goal: 'Bạn cùng học', bio: 'Thích đọc sách, làm bánh và nghe podcast. Đang ôn IELTS, cần một người đồng hành để không bỏ cuộc giữa chừng.', interests: ['Văn học', 'Làm bánh', 'Podcast', 'Ngoại ngữ'] },
  { key: 'quocbao', name: 'Phạm Quốc Bảo', gender: 'Nam', faculty: 'MMTT', cohort: '2021', birth: '2003-11-02', goal: 'Tìm hiểu nghiêm túc', bio: 'Năm cuối, đang thực tập mảng bảo mật mạng. Cuối tuần chạy bộ ở công viên ĐHQG, tối về chơi guitar.', interests: ['Chạy bộ', 'Âm nhạc', 'Thiết bị công nghệ', 'Cắm trại'] },
  { key: 'hoaithuong', name: 'Võ Hoài Thương', gender: 'Nữ', faculty: 'KHDL', cohort: '2024', birth: '2006-05-30', goal: 'Bạn bè', bio: 'Mê vẽ màu nước và phim Ghibli. Nói chuyện với mình về Totoro là hết buổi.', interests: ['Anime & Manga', 'Sáng tạo nội dung', 'Phim', 'Đồ thủ công tự làm (DIY)'] },
  { key: 'giahuy', name: 'Đặng Gia Huy', gender: 'Nam', faculty: 'KTMT', cohort: '2023', birth: '2005-08-14', goal: 'Chưa xác định', bio: 'Làm IoT, hay hàn mạch tới khuya. Thích leo núi, năm ngoái đã lên tới đỉnh Fansipan.', interests: ['Thiết bị công nghệ', 'Leo núi (Hiking)', 'Phượt xe máy/ô tô', 'Gym'], state: 'pending-update', newBio: 'Làm IoT, hay hàn mạch tới khuya. Vừa leo xong Bà Đen, mục tiêu tiếp theo là Tà Xùa. Ai đi cùng không?' },
  { key: 'khanhlinh', name: 'Bùi Khánh Linh', gender: 'Nữ', faculty: 'KTPM', cohort: '2023', birth: '2005-02-18', goal: 'Tìm hiểu nghiêm túc', bio: 'UI/UX designer tập sự. Thích mèo, trà sữa ít đường và playlist lo-fi.', interests: ['Sáng tạo nội dung', 'Âm nhạc', 'Lối sống tối giản', 'Chăm sóc da (Skincare)'] },
  { key: 'ducminh', name: 'Hoàng Đức Minh', gender: 'Nam', faculty: 'KHMT', cohort: '2024', birth: '2006-09-03', goal: 'Bạn bè', bio: 'Đang luyện lập trình thi đấu, mục tiêu ICPC. Ngoài code thì đá bóng mỗi chiều thứ 5.', interests: ['Phát triển phần mềm', 'Bóng đá', 'Thể thao điện tử', 'Gaming'] },
  { key: 'maiphuong', name: 'Huỳnh Mai Phương', gender: 'Nữ', faculty: 'HTTT', cohort: '2022', birth: '2004-12-25', goal: 'Tìm hiểu nghiêm túc', bio: 'Sinh đúng Giáng sinh nên rất mê không khí cuối năm. Thích nấu ăn, yoga buổi sáng và đi chợ hoa.', interests: ['Nấu ăn', 'Yoga & Thiền', 'Trồng cây/Làm vườn', 'Du lịch'] },
  { key: 'thanhdat', name: 'Ngô Thành Đạt', gender: 'Nam', faculty: 'MMTT', cohort: '2022', birth: '2004-04-07', goal: 'Chưa xác định', bio: 'Gymer, coder, và là người nấu cơm ngon nhất phòng. Đang tìm người chịu nghe mình kể chuyện F1.', interests: ['Gym', 'Đua xe F1', 'Nấu ăn', 'Thiết bị công nghệ'] },
  { key: 'baongan', name: 'Đỗ Bảo Ngân', gender: 'Nữ', faculty: 'KHDL', cohort: '2023', birth: '2005-06-11', goal: 'Bạn bè', bio: 'Hướng nội, nhưng thân rồi thì nói nhiều. Thích chụp máy film và ngồi các quán cà phê yên tĩnh.', interests: ['Nhiếp ảnh', 'Khám phá đô thị', 'Văn học', 'Lịch sử'] },
  { key: 'nhatnam', name: 'Trương Nhật Nam', gender: 'Nam', faculty: 'KTPM', cohort: '2021', birth: '2003-02-27', goal: 'Tìm hiểu nghiêm túc', bio: 'Backend developer part-time. Sáng sớm hay đạp xe một vòng làng đại học. Tìm người cùng sống chậm.', interests: ['Đạp xe', 'Phát triển phần mềm', 'Cắm trại', 'Lối sống tối giản'] },
  { key: 'thuha', name: 'Lý Thu Hà', gender: 'Nữ', faculty: 'KTMT', cohort: '2024', birth: '2006-10-19', goal: 'Bạn cùng học', bio: 'Năm 3 Kỹ thuật Máy tính, hơi sợ môn Vi xử lý. Thích K-pop và đi xem concert.', interests: ['Âm nhạc', 'Ngoại ngữ', 'Thời trang bền vững', 'Phim'], state: 'pending-update', newBio: 'Năm 3 Kỹ thuật Máy tính, đã qua môn Vi xử lý! Vẫn thích K-pop, đang tìm bạn đi concert tháng sau.' },
  { key: 'tuankiet', name: 'Phan Tuấn Kiệt', gender: 'Nam', faculty: 'HTTT', cohort: '2023', birth: '2005-03-05', goal: 'Bạn bè', bio: 'Thích cờ vua, sách lịch sử và tranh luận nhẹ nhàng. Có thể nói cả buổi về đế chế La Mã.', interests: ['Lịch sử', 'Văn học', 'Podcast', 'Võ thuật'] },
  { key: 'khanhvan', name: 'Mai Khánh Vân', gender: 'Nữ', faculty: 'KTPM', cohort: '2022', birth: '2004-08-08', goal: 'Tìm hiểu nghiêm túc', bio: 'Làm tester nhưng hứa không bắt lỗi ai. Mùa hè nào cũng đi lặn biển ở Côn Đảo.', interests: ['Lặn biển', 'Du lịch bụi', 'Sức khỏe tinh thần', 'Nhiếp ảnh'] },
  { key: 'minhtriet', name: 'Châu Minh Triết', gender: 'Nam', faculty: 'KHMT', cohort: '2023', birth: '2005-12-01', goal: 'Chưa xác định', bio: 'Nghiên cứu xử lý ngôn ngữ tiếng Việt ở phòng lab. Ngoài giờ đánh tennis và nấu phở cuối tuần.', interests: ['Trí tuệ nhân tạo', 'Tennis', 'Nấu ăn', 'Ngoại ngữ'] },
  { key: 'phuongthao', name: 'Tạ Phương Thảo', gender: 'Nữ', faculty: 'MMTT', cohort: '2024', birth: '2006-04-22', goal: 'Bạn bè', bio: 'Chạy bộ buổi tối, sưu tầm sticker và chơi game nông trại. Tìm bạn chạy 5 km mỗi tuần.', interests: ['Chạy bộ', 'Gaming', 'Đồ thủ công tự làm (DIY)', 'Anime & Manga'] },
  { key: 'ducthinh', name: 'Vương Đức Thịnh', gender: 'Nam', faculty: 'KTMT', cohort: '2022', birth: '2004-01-16', goal: 'Tìm hiểu nghiêm túc', bio: 'Làm robot, chơi guitar và hay phượt Đà Lạt. Tìm người đủ kiên nhẫn ngồi sau xe 300 km.', interests: ['Phượt xe máy/ô tô', 'Âm nhạc', 'Thiết bị công nghệ', 'Cắm trại'] },
  { key: 'ngoctram', name: 'Lâm Ngọc Trâm', gender: 'Nữ', faculty: 'HTTT', cohort: '2021', birth: '2003-07-07', goal: 'Tìm hiểu nghiêm túc', bio: 'Năm cuối, đang làm khóa luận về phân tích dữ liệu. Ít nói nhưng viết tin nhắn rất dài.', interests: ['Văn học', 'Yoga & Thiền', 'Làm bánh', 'Sức khỏe tinh thần'], hideAge: true },
  { key: 'anhtuan', name: 'Kiều Anh Tuấn', gender: 'Nam', faculty: 'KHDL', cohort: '2024', birth: '2006-02-09', goal: 'Bạn bè', bio: 'Mê thể thao điện tử, main Valorant. Đang tập gym để bớt ngồi máy.', interests: ['Thể thao điện tử', 'Gym', 'Gaming', 'Bóng đá'] },
  { key: 'haiyen', name: 'Dương Hải Yến', gender: 'Nữ', faculty: 'KTPM', cohort: '2024', birth: '2006-11-28', goal: 'Chưa xác định', bio: 'Mới từ Đà Nẵng vào, đang khám phá Sài Gòn. Thích biển, bánh mì và những cuộc trò chuyện thật lòng.', interests: ['Du lịch', 'Khám phá đô thị', 'Lặn biển', 'Nấu ăn'], state: 'pending-new' },
  { key: 'quangvinh', name: 'Tô Quang Vinh', gender: 'Nam', faculty: 'MMTT', cohort: '2023', birth: '2005-05-15', goal: 'Bạn cùng học', bio: 'Đang ôn chứng chỉ CCNA. Thích cà phê đen và những câu chuyện về vũ trụ.', interests: ['Golf', 'Thiết bị công nghệ', 'Podcast', 'Ngoại ngữ'], state: 'deactivated' },
  { key: 'minhchau', name: 'Hồ Minh Châu', gender: 'Khác', faculty: 'KHMT', cohort: '2023', birth: '2005-09-09', goal: 'Bạn bè', bio: 'Thích vẽ, viết truyện ngắn và làm game indie. Đang tìm bạn cùng tham gia game jam.', interests: ['Sáng tạo nội dung', 'Gaming', 'Văn học', 'Phát triển phần mềm'], state: 'hidden' },
  { key: 'huuphuc', name: 'Nguyễn Hữu Phúc', gender: 'Nam', faculty: 'KHMT', cohort: '2022', birth: '2004-10-10', goal: 'Tìm hiểu nghiêm túc', bio: 'Thích chạy bộ, đọc sách tài chính và nấu ăn healthy. Tìm người cùng đi chợ cuối tuần.', interests: ['Chạy bộ', 'Nấu ăn', 'Sức khỏe tinh thần', 'Văn học'], state: 'pending-new', noAvatar: true },
];
// Roster rows for students who have not signed up yet.
const UNREGISTERED = [
  { name: 'Phạm Thị Hồng Nhung', faculty: 'HTTT', cohort: '2025', birth: '2007-03-14' },
  { name: 'Lê Hoàng Long', faculty: 'KHMT', cohort: '2025', birth: '2007-06-02' },
  { name: 'Trần Bảo Châu', faculty: 'KTPM', cohort: '2024', birth: '2006-01-25' },
];
const FIXTURE_PROFILES = {
  A: { gender: 'Nam', goal: 'Tìm hiểu nghiêm túc', bio: 'Tài khoản demo A. Thích bóng rổ, cà phê và mấy buổi hội sách cuối tuần.', interests: ['Bóng rổ', 'Phát triển phần mềm', 'Văn học'] },
  B: { gender: 'Nữ', goal: 'Bạn bè', bio: 'Tài khoản demo B. Đang ôn IELTS, thích phượt và chụp ảnh phong cảnh.', interests: ['Ngoại ngữ', 'Phượt xe máy/ô tô', 'Nhiếp ảnh'] },
};

// ---------------------------------------------------------------- social graph
// Pairs use student keys; 'A'/'B' are the fixture students. Minutes are offsets from the match.
const MATCHES = [
  { pair: ['A', 'ngocanh'], daysAgo: 3, unreadLast: true, messages: [
    ['ngocanh', 'Hi, thấy bạn cũng hay ngồi thư viện tầng 3 nè 👋'],
    ['A', 'Đúng rồi, mình hay ôn bài ở đó. Bạn học khoa nào vậy?'],
    ['ngocanh', 'Mình KTPM 2022. Hôm trước thấy bạn đọc sách về clean code đó'],
    ['A', 'Haha bị bắt gặp rồi. Cuốn đó hay lắm'],
    ['ngocanh', 'Cuối tuần này bạn có đi hội sách ở Nhà văn hóa sinh viên không?'],
  ] },
  { pair: ['A', 'minhkhang'], daysAgo: 6, messages: [
    ['A', 'Chào Khang, thấy bạn cũng mê bóng rổ'],
    ['minhkhang', 'Yes! Chiều thứ 7 tụi mình hay đánh ở sân KTX khu B, bạn ghé không?'],
    ['A', 'Được đó, mấy giờ vậy?'],
    ['minhkhang', 'Tầm 4 giờ rưỡi nha, nhớ mang giày'],
    ['A', 'Ok, hẹn thứ 7 nha'],
  ] },
  { pair: ['A', 'maiphuong'], daysAgo: 0.2, messages: [] },
  { pair: ['B', 'thaovy'], daysAgo: 4, unreadLast: true, messages: [
    ['thaovy', 'Bạn cũng đang ôn IELTS hả? Mục tiêu bao nhiêu vậy?'],
    ['B', '6.5 nè, phần Speaking làm mình run quá'],
    ['thaovy', 'Hay mình lập nhóm luyện nói mỗi tối thứ 3 đi, mình biết một quán cà phê yên tĩnh gần trường'],
  ] },
  { pair: ['B', 'ducthinh'], daysAgo: 9, messages: [
    ['ducthinh', 'Ảnh đồi chè đẹp quá, bạn chụp ở Bảo Lộc hả?'],
    ['B', 'Đúng rồi, đi hồi tháng 10'],
    ['ducthinh', 'Mình tính Tết đi Đà Lạt bằng xe máy, bạn có kinh nghiệm đường đèo không?'],
    ['B', 'Đi đèo Bảo Lộc thì nhớ xuất phát sớm, chiều hay có sương mù lắm'],
  ] },
  { pair: ['khanhlinh', 'thanhdat'], daysAgo: 5, messages: [
    ['thanhdat', 'Chào Linh, cho mình xin số điện thoại nha'],
    ['khanhlinh', 'Mình muốn nói chuyện ở đây trước đã nha'],
    ['thanhdat', 'Nhắn Zalo cho nhanh. Mình có nhóm đầu tư lãi 30%/tháng, vào đi mình chỉ cho, đảm bảo không lỗ'],
    ['khanhlinh', 'Thôi mình không tham gia đâu'],
    ['thanhdat', 'Chuyển trước 500k giữ chỗ thôi mà, mai là hết suất rồi'],
  ] },
  { pair: ['ngocanh', 'nhatnam'], daysAgo: 12, messages: [
    ['nhatnam', 'Bạn cũng thích chụp hoàng hôn hả, hồ đá chiều qua đẹp ghê'],
    ['ngocanh', 'Đẹp thật, tiếc là mình quên mang máy'],
  ] },
  { pair: ['hoaithuong', 'anhtuan'], daysAgo: 7, messages: [
    ['hoaithuong', 'Bạn chơi Valorant rank gì vậy?'],
    ['anhtuan', 'Bạch kim 2, còn bạn?'],
    ['hoaithuong', 'Mình chỉ chơi game nông trại thôi 😅'],
  ] },
  { pair: ['maiphuong', 'minhtriet'], daysAgo: 10, messages: [
    ['minhtriet', 'Nghe nói bạn nấu ăn giỏi, mình đang tập nấu phở nè'],
    ['maiphuong', 'Bí quyết là nướng hành với gừng trước khi cho vào nồi đó'],
    ['minhtriet', 'Cuối tuần mình thử, thành công sẽ mời bạn một bát'],
  ] },
  { pair: ['baongan', 'ducminh'], daysAgo: 2, messages: [] },
  { pair: ['khanhvan', 'giahuy'], daysAgo: 15, messages: [
    ['giahuy', 'Côn Đảo lặn có thấy rùa biển không bạn?'],
    ['khanhvan', 'Có nè, mùa hè là mùa rùa lên đẻ trứng luôn'],
  ] },
];
// One-way likes (no match yet) and skips.
const LIKES = [
  ['quocbao', 'A'], ['nhatnam', 'A'], ['khanhvan', 'A'], ['A', 'khanhlinh'],
  ['baongan', 'B'], ['minhtriet', 'B'], ['B', 'tuankiet'],
  ['thuha', 'ducminh'], ['phuongthao', 'anhtuan'], ['tuankiet', 'thaovy'], ['giahuy', 'phuongthao'],
  ['ngoctram', 'quocbao'], ['anhtuan', 'thuha'], ['ducthinh', 'khanhvan'],
];
const SKIPS = [['A', 'tuankiet'], ['B', 'anhtuan'], ['thaovy', 'tuankiet'], ['khanhvan', 'thanhdat']];
const BLOCKS = [['quocbao', 'thanhdat']];
const REPORTS = [
  { reporter: 'khanhlinh', reported: 'thanhdat', category: 'LUA_DAO', note: 'Liên tục xin số điện thoại và mời tham gia nhóm đầu tư lãi 30%/tháng, đòi chuyển tiền giữ chỗ.', context: 'last-message', assignTo: 'MODERATOR', daysAgo: 4.5 },
  { reporter: 'phuongthao', reported: 'anhtuan', category: 'GIA_MAO', note: 'Ảnh đại diện hình như lấy từ trên mạng, không phải bạn ấy.', context: 'profile', daysAgo: 1 },
  { reporter: 'thaovy', reported: 'tuankiet', category: 'KHAC', note: 'Mình nghĩ tài khoản này dùng tên giả.', context: 'profile', daysAgo: 0.5 },
];
const IDENTITY_REQUESTS = [
  { student: 'hoaithuong', changes: { birthDate: '2006-05-03' }, reason: 'Ngày sinh trong danh sách bị nhầm thành 30/05, đúng là 03/05/2006.' },
  { student: 'ngoctram', changes: { className: 'HTTT2021.1' }, reason: 'Mình đã chuyển lớp sinh hoạt từ học kỳ trước.' },
];

// ---------------------------------------------------------------- helpers
const NOW = Date.now();
const daysAgo = (days) => new Date(NOW - days * 86_400_000);
const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * 60_000);
const orderedPair = (x, y) => [x.toLowerCase(), y.toLowerCase()].sort();
function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
const fingerprint = (context) => createHash('sha256').update(stableSerialize(context)).digest('hex');

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
const PALETTE = [
  [[255, 154, 139], [255, 106, 136]], [[120, 180, 255], [90, 110, 230]], [[129, 212, 180], [52, 150, 140]],
  [[255, 200, 120], [240, 130, 80]], [[190, 160, 255], [120, 90, 210]], [[255, 170, 200], [220, 100, 160]],
  [[150, 220, 230], [70, 150, 200]], [[240, 210, 140], [200, 150, 90]],
];
// A gradient portrait placeholder (head and shoulders silhouette), no real faces.
function avatarPng(index, size = 256) {
  const [from, to] = PALETTE[index % PALETTE.length];
  const coverage = (distance) => Math.min(1, Math.max(0, 0.5 - distance));
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x += 1) {
      const t = (x + y) / (2 * size);
      const head = Math.hypot(x - size / 2, y - size * 0.4) - size * 0.19;
      const sx = (x - size / 2) / (size * 0.38);
      const sy = (y - size * 1.02) / (size * 0.36);
      const shoulders = (Math.hypot(sx, sy) - 1) * size * 0.36;
      const alpha = 0.82 * Math.max(coverage(head), coverage(shoulders));
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      for (let c = 0; c < 3; c += 1) {
        const base = from[c] + (to[c] - from[c]) * t;
        raw[offset + c] = Math.round(base + (255 - base) * alpha);
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
async function uploadAvatar(tx, studentId, index, createdAt) {
  const id = randomUUID();
  const objectPath = `${studentId}/${id}.png`;
  const bytes = avatarPng(index);
  const { error } = await supabase.storage.from(BUCKET).upload(objectPath, bytes, { contentType: 'image/png' });
  if (error) throw new Error(`Avatar upload failed (${error.message}).`);
  await tx.$executeRaw`INSERT INTO student_private.media_assets(id,owner_id,object_path,content_type,size_bytes,finalized_at,created_at)
    VALUES(${id}::uuid,${studentId}::uuid,${objectPath},'image/png',${bytes.length},${createdAt},${createdAt})`;
  return id;
}
async function addRevision(tx, { studentId, version, bio, avatarId, status, reviewerId, createdAt }) {
  const reviewed = status === 'APPROVED';
  const [revision] = await tx.$queryRaw`
    INSERT INTO student_private.profile_revisions
      (student_id,bio,avatar_asset_id,version,status,reviewed_by,reviewed_at,ai_status,created_at)
    VALUES(${studentId}::uuid,${bio},${avatarId}::uuid,${version},${status},
      ${reviewed ? reviewerId : null}::uuid,${reviewed ? addMinutes(createdAt, 180) : null},
      ${reviewed ? 'SKIPPED' : 'PENDING'},${createdAt})
    RETURNING id`;
  if (reviewed) {
    await tx.$executeRaw`UPDATE student_private.profile_settings SET approved_revision_id=${revision.id}::uuid
      WHERE student_id=${studentId}::uuid`;
  }
  return revision.id;
}
async function setInterests(tx, studentId, names, interestIds) {
  await tx.profileInterest.createMany({
    data: names.map((name) => {
      const interestId = interestIds.get(name);
      if (!interestId) throw new Error(`Unknown interest: ${name}`);
      return { studentId, interestId };
    }),
    skipDuplicates: true,
  });
}

// ---------------------------------------------------------------- seeding
let signupsOpened = false;
try {
  const fixtures = new Map(
    (await prisma.$queryRaw`
      SELECT student_number, student_id::text FROM student_private.student_identities
      WHERE student_number IN ('FIXTURE_A','FIXTURE_B','FIXTURE_MODERATOR','FIXTURE_ADMIN')
    `).map((row) => [row.student_number.replace('FIXTURE_', ''), row.student_id])
  );
  if (fixtures.size !== 4) {
    throw new Error('Run seed-live-pilot.mjs first: the four local demo accounts are missing.');
  }
  const [{ existing }] = await prisma.$queryRaw`
    SELECT count(*)::int AS existing FROM student_private.student_roster WHERE student_number LIKE 'DEMO%'`;
  if (existing !== 0) {
    throw new Error('Demo data already exists. Run `npx supabase@3 db reset`, then both seed scripts again.');
  }
  const moderatorId = fixtures.get('MODERATOR');
  const adminId = fixtures.get('ADMIN');

  // Catalog, groups and semesters.
  const interestIds = new Map();
  await prisma.$transaction(async (tx) => {
    for (const [group, names] of Object.entries(INTEREST_GROUPS)) {
      await tx.$executeRaw`INSERT INTO student_private.interest_groups(name) VALUES(${group}) ON CONFLICT(name) DO NOTHING`;
      const [{ id: groupId }] = await tx.$queryRaw`SELECT id FROM student_private.interest_groups WHERE name=${group}`;
      await tx.interest.createMany({ data: names.map((name) => ({ name })), skipDuplicates: true });
      for (const interest of await tx.interest.findMany({ where: { name: { in: names } } })) {
        interestIds.set(interest.name, interest.id);
        await tx.$executeRaw`INSERT INTO student_private.interest_classifications(interest_id,group_id)
          VALUES(${interest.id}::uuid,${groupId}::uuid) ON CONFLICT(interest_id) DO NOTHING`;
      }
    }
    for (const semester of SEMESTERS) {
      await tx.$executeRaw`INSERT INTO student_private.semesters(name,starts_on,ends_on)
        VALUES(${semester.name},${semester.startsOn}::date,${semester.endsOn}::date) ON CONFLICT(name) DO NOTHING`;
    }
  });

  // Roster rows for every demo student, plus a few who have not signed up.
  const roster = [...STUDENTS, ...UNREGISTERED].map((student, index) => {
    const number = `DEMO${student.cohort.slice(2)}52${String(index + 1).padStart(4, '0')}`;
    return {
      ...student,
      studentNumber: number,
      email: student.key ? `demo.${student.key}@gm.uit.edu.vn` : `${number.toLowerCase()}@gm.uit.edu.vn`,
      className: `${student.faculty}${student.cohort}.${(index % 3) + 1}`,
    };
  });
  await prisma.$transaction(async (tx) => {
    for (const row of roster) {
      await tx.$executeRaw`INSERT INTO student_private.student_roster
        (student_number,email,full_name,birth_date,faculty,class_name,cohort)
        VALUES(${row.studentNumber},${row.email},${row.name},${row.birth}::date,${FACULTY[row.faculty]},${row.className},${row.cohort})`;
    }
    await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open = true WHERE singleton`;
  });
  signupsOpened = true;

  // Accounts and profiles.
  const ids = new Map([['A', fixtures.get('A')], ['B', fixtures.get('B')]]);
  const registered = roster.filter((row) => row.key);
  for (const [index, student] of registered.entries()) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: student.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: {
        fullname: student.name,
        birthday: student.birth,
        gender: student.gender,
        faculty: FACULTY[student.faculty],
        cohort: student.cohort,
      },
    });
    if (error || !data.user) {
      throw new Error(`Unable to create demo account ${student.key} (${error?.code ?? 'no-user'}).`);
    }
    const studentId = data.user.id;
    ids.set(student.key, studentId);
    const joined = daysAgo(30 - index);
    const state = student.state ?? 'published';
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO student_private.student_identities(student_id,student_number,verified_at)
        VALUES(${studentId}::uuid,${student.studentNumber},${joined})`;
      await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id,deactivated_at)
        VALUES(${studentId}::uuid,${state === 'deactivated' ? daysAgo(5) : null})`;
      const privacy = { age: !student.hideAge, gender: true, faculty: true, cohort: true, interests: true, connectionGoal: true };
      await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id,display_name,privacy)
        VALUES(${studentId}::uuid,${student.name.split(' ').slice(-2).join(' ')},${JSON.stringify(privacy)}::jsonb)`;
      await tx.$executeRaw`UPDATE public.profiles SET connection_goal=${student.goal},
        visibility=${state === 'hidden' ? 'BI_AN' : 'CON_HOAT_DONG'}::public."ProfileVisibility"
        WHERE student_id=${studentId}::uuid`;
      await setInterests(tx, studentId, student.interests, interestIds);
      const avatarId = student.noAvatar ? null : await uploadAvatar(tx, studentId, index, joined);
      await addRevision(tx, {
        studentId, version: 1, bio: student.bio, avatarId, reviewerId: moderatorId, createdAt: joined,
        status: state === 'pending-new' ? 'PENDING' : 'APPROVED',
      });
      if (state === 'pending-update') {
        const newAvatar = await uploadAvatar(tx, studentId, index + 3, daysAgo(1));
        await addRevision(tx, {
          studentId, version: 2, bio: student.newBio, avatarId: newAvatar, status: 'PENDING', createdAt: daysAgo(1),
        });
      }
    });
  }

  // Make the fixture students A and B look like real participants.
  for (const [key, profile] of Object.entries(FIXTURE_PROFILES)) {
    const studentId = ids.get(key);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE student_private.student_roster SET faculty=${FACULTY.KTPM},class_name='KTPM2022.1'
        WHERE student_number=${`FIXTURE_${key}`}`;
      await tx.$executeRaw`UPDATE public.profiles SET gender=${profile.gender},connection_goal=${profile.goal},
        faculty=${FACULTY.KTPM},visibility='CON_HOAT_DONG'::public."ProfileVisibility" WHERE student_id=${studentId}::uuid`;
      await setInterests(tx, studentId, profile.interests, interestIds);
      const [{ version }] = await tx.$queryRaw`SELECT coalesce(max(version),0)::int AS version
        FROM student_private.profile_revisions WHERE student_id=${studentId}::uuid`;
      const avatarId = await uploadAvatar(tx, studentId, key === 'A' ? 1 : 5, daysAgo(20));
      await addRevision(tx, {
        studentId, version: version + 1, bio: profile.bio, avatarId, status: 'APPROVED',
        reviewerId: moderatorId, createdAt: daysAgo(20),
      });
    });
  }
  await prisma.$executeRaw`UPDATE student_private.pilot_settings SET signups_open = false WHERE singleton`;
  signupsOpened = false;

  // Social graph, chats, notifications, reports and moderation work.
  const id = (key) => {
    const value = ids.get(key);
    if (!value) throw new Error(`Unknown demo student: ${key}`);
    return value;
  };
  await prisma.$transaction(async (tx) => {
    const lastMessage = new Map();
    for (const match of MATCHES) {
      const [x, y] = match.pair.map(id);
      const [studentAId, studentBId] = orderedPair(x, y);
      const matchedAt = daysAgo(match.daysAgo);
      await tx.interaction.createMany({
        data: [
          { actorId: x, targetId: y, kind: 'THICH', createdAt: addMinutes(matchedAt, -600) },
          { actorId: y, targetId: x, kind: 'THICH', createdAt: matchedAt },
        ],
      });
      const created = await tx.match.create({
        data: { studentAId, studentBId, createdAt: matchedAt, updatedAt: matchedAt },
      });
      let updatedAt = matchedAt;
      const conversation = await tx.conversation.create({ data: { matchId: created.id, createdAt: matchedAt, updatedAt } });
      const read = match.daysAgo > 1;
      await tx.notification.create({
        data: {
          type: 'GHEP_DOI', matchId: created.id, conversationId: conversation.id, createdAt: matchedAt,
          recipients: { create: [x, y].map((recipientId) => ({
            recipientId, createdAt: matchedAt, status: read ? 'DA_DOC' : 'CHUA_DOC', readAt: read ? addMinutes(matchedAt, 30) : null,
          })) },
        },
      });
      const sent = [];
      for (const [index, [sender, body]] of match.messages.entries()) {
        const sentAt = addMinutes(matchedAt, 45 + index * 17);
        sent.push(await tx.message.create({ data: { conversationId: conversation.id, senderId: id(sender), body, sentAt } }));
        updatedAt = sentAt;
      }
      if (sent.length) {
        await tx.conversation.update({ where: { id: conversation.id }, data: { updatedAt } });
        lastMessage.set(match.pair.join(':'), sent.at(-1));
        for (const reader of [x, y]) {
          const incoming = sent.filter((message) => message.senderId !== reader);
          const unread = match.unreadLast && sent.at(-1).senderId !== reader ? 1 : 0;
          const seen = incoming.slice(0, incoming.length - unread).at(-1);
          if (seen) {
            await tx.conversationRead.create({
              data: { conversationId: conversation.id, studentId: reader, lastReadMessageId: seen.id, lastReadAt: seen.sentAt },
            });
          }
        }
        if (match.unreadLast) {
          const last = sent.at(-1);
          await tx.notification.create({
            data: {
              type: 'TIN_NHAN_MOI', actorId: last.senderId, conversationId: conversation.id, createdAt: last.sentAt,
              recipients: { create: [{ recipientId: last.senderId === x ? y : x, createdAt: last.sentAt }] },
            },
          });
        }
      }
    }
    for (const [list, kind] of [[LIKES, 'THICH'], [SKIPS, 'BO_QUA']]) {
      await tx.interaction.createMany({
        data: list.map(([actor, target], index) => ({
          actorId: id(actor), targetId: id(target), kind, createdAt: daysAgo(1 + index * 0.4),
        })),
      });
    }
    // A first, unanswered like from a published profile notifies the liked student, as the app does.
    for (const [index, [actor, target]] of LIKES.entries()) {
      const [{ announce }] = await tx.$queryRaw`
        SELECT student_private.is_profile_published(${id(actor)}::uuid) AND NOT EXISTS (
          SELECT 1 FROM public.interactions WHERE actor_id=${id(target)}::uuid AND target_id=${id(actor)}::uuid
        ) AS announce`;
      if (!announce) continue;
      const createdAt = daysAgo(1 + index * 0.4);
      const read = 1 + index * 0.4 > 3;
      await tx.notification.create({
        data: {
          type: 'DUOC_THICH', actorId: id(actor), createdAt,
          recipients: { create: [{
            recipientId: id(target), createdAt, status: read ? 'DA_DOC' : 'CHUA_DOC', readAt: read ? addMinutes(createdAt, 20) : null,
          }] },
        },
      });
    }
    for (const [blocker, blocked] of BLOCKS) {
      await tx.block.create({ data: { blockerId: id(blocker), blockedId: id(blocked), createdAt: daysAgo(2) } });
    }

    for (const report of REPORTS) {
      const reporterId = id(report.reporter);
      const reportedStudentId = id(report.reported);
      let context = { type: 'PROFILE' };
      let snapshot;
      if (report.context === 'last-message') {
        const message = lastMessage.get([report.reporter, report.reported].join(':')) ??
          lastMessage.get([report.reported, report.reporter].join(':'));
        context = { type: 'MESSAGE', id: message.id };
        snapshot = { type: 'MESSAGE', message: {
          id: message.id, body: message.body, sentAt: message.sentAt, deletedAt: null, conversationId: message.conversationId,
        } };
      } else {
        const [profile] = await tx.$queryRaw`SELECT s.display_name AS "displayName",r.id AS "revisionId",r.bio,r.avatar_asset_id AS "avatarAssetId"
          FROM student_private.profile_settings s LEFT JOIN student_private.profile_revisions r ON r.id=s.approved_revision_id AND r.status='APPROVED'
          WHERE s.student_id=${reportedStudentId}::uuid`;
        snapshot = { type: 'PROFILE', profile: profile ?? null };
      }
      const createdAt = daysAgo(report.daysAgo);
      const created = await tx.report.create({
        data: {
          reporterId, reportedStudentId, reasonCategory: report.category, reasonNote: report.note,
          context, contextFingerprint: fingerprint(context), createdAt, updatedAt: createdAt,
        },
      });
      await tx.$executeRaw`INSERT INTO student_private.report_snapshots(report_id,content,created_at)
        VALUES(${created.id}::uuid,${JSON.stringify(snapshot)}::jsonb,${createdAt})`;
      await tx.notification.create({
        data: { type: 'BAO_CAO_TIEP_NHAN', createdAt, recipients: { create: [{ recipientId: reporterId, createdAt }] } },
      });
      if (report.assignTo) {
        const reviewerId = fixtures.get(report.assignTo);
        const reason = 'Phân công xử lý báo cáo lừa đảo';
        await tx.$executeRaw`INSERT INTO student_private.report_assignments(report_id,reviewer_id,assigned_by,assigned_at)
          VALUES(${created.id}::uuid,${reviewerId}::uuid,${adminId}::uuid,${addMinutes(createdAt, 60)})`;
        await tx.$executeRaw`INSERT INTO student_private.audit_events(actor_id,subject_id,action,details,created_at)
          VALUES(${adminId}::uuid,${reportedStudentId}::uuid,'REPORT_ASSIGNED',
            ${JSON.stringify({ id: created.id, reviewerId, reason })}::jsonb,${addMinutes(createdAt, 60)})`;
      }
    }

    // Assign one pending profile revision to the moderator.
    const giahuy = id('giahuy');
    const [pending] = await tx.$queryRaw`SELECT id FROM student_private.profile_revisions
      WHERE student_id=${giahuy}::uuid AND status='PENDING'`;
    await tx.$executeRaw`UPDATE student_private.profile_revisions SET assigned_to=${moderatorId}::uuid WHERE id=${pending.id}::uuid`;
    await tx.$executeRaw`INSERT INTO student_private.audit_events(actor_id,subject_id,action,details)
      VALUES(${adminId}::uuid,${giahuy}::uuid,'PROFILE_ASSIGNED',
        ${JSON.stringify({ id: pending.id, reviewerId: moderatorId, reason: 'Phân công duyệt hồ sơ cập nhật' })}::jsonb)`;

    for (const request of IDENTITY_REQUESTS) {
      await tx.$executeRaw`INSERT INTO student_private.identity_requests(student_id,changes,reason,created_at)
        VALUES(${id(request.student)}::uuid,${JSON.stringify(request.changes)}::jsonb,${request.reason},${daysAgo(2)})`;
    }
  }, { timeout: 60_000 });

  console.log(`Demo data ready: ${registered.length} students, ${MATCHES.length} matches, ${REPORTS.length} reports.`);
} finally {
  try {
    if (signupsOpened) {
      await prisma.$executeRaw`UPDATE student_private.pilot_settings SET signups_open = false WHERE singleton`;
    }
  } finally {
    await prisma.$disconnect();
  }
}
