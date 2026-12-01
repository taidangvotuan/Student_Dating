import { Faker, en, vi } from '@faker-js/faker';
import { AccountStatus, ProfileVisibility, UserRole, VerificationStatus, type Prisma } from '@prisma/client';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { z } from 'zod';
import { AppError } from '../../src/shared/errors/AppError.js';

export const DEMO_PASSWORD = 'UIT-Demo-2026!';

const DEMO_AUTH_MARKER = 'dot-3-v1';
const EMAIL_PATTERN = /^2452\d{4}@gm\.uit\.edu\.vn$/;
const ROLE_COUNT = 30;
const MINUTE_MS = 60_000;
const DAY_MINUTES = 1_440;
const AUTH_PAGE_SIZE = 100;

const faculties = [
  { name: 'Khoa học Máy tính', classCode: 'KHMT' },
  { name: 'Kỹ thuật Máy tính', classCode: 'KTMT' },
  { name: 'Công nghệ Phần mềm', classCode: 'KTPM' },
  { name: 'Hệ thống Thông tin', classCode: 'HTTT' },
  { name: 'Mạng máy tính và Truyền thông', classCode: 'MMTT' },
  { name: 'Khoa học và Kỹ thuật Thông tin', classCode: 'KHDL' },
];

const interestGroups = [
  { name: 'Công nghệ', interests: ['Phát triển phần mềm', 'Trí tuệ nhân tạo', 'Thiết bị công nghệ'] },
  { name: 'Văn hóa và Nghệ thuật', interests: ['Âm nhạc', 'Văn học', 'Nhiếp ảnh', 'Phim'] },
  { name: 'Thể thao', interests: ['Chạy bộ', 'Bóng rổ', 'Đạp xe', 'Cầu lông'] },
  { name: 'Đời sống và Khám phá', interests: ['Nấu ăn', 'Du lịch', 'Cắm trại', 'Ngoại ngữ'] },
];

const areas = [
  { name: 'Làng Đại học', latitude: 10.8705, longitude: 106.8031 },
  { name: 'Linh Trung', latitude: 10.8578, longitude: 106.7843 },
  { name: 'Bình Thạnh', latitude: 10.8105, longitude: 106.7091 },
  { name: 'Phú Nhuận', latitude: 10.7992, longitude: 106.6803 },
  { name: 'Quận 3', latitude: 10.7834, longitude: 106.6835 },
  { name: 'Quận 7', latitude: 10.7379, longitude: 106.7212 },
  { name: 'Tân Bình', latitude: 10.8007, longitude: 106.6516 },
  { name: 'Gò Vấp', latitude: 10.8387, longitude: 106.6687 },
];

const introductions = [
  'Mình hay ghé thư viện sau giờ học và thích kể chuyện về những dự án nhỏ đang làm.',
  'Cuối tuần mình thường đi cà phê, mượn sách hoặc khám phá một chỗ ăn mới.',
  'Mình đang rủ bạn bè tham gia các hoạt động câu lạc bộ và lên lịch đi chơi cuối tuần.',
  'Mình thích những cuộc trò chuyện thoải mái sau giờ học, nhất là về các món ngon quanh trường.',
  'Mình dành phần lớn thời gian rảnh để thử một sở thích mới hoặc học cùng bạn ở thư viện.',
  'Mình thích đi dạo, nghe nhạc và lưu lại những nơi có thể quay lại cùng bạn bè.',
];

const demoAccountSchema = z.object({
  slot: z.number().int().min(1).max(ROLE_COUNT),
  email: z.string().regex(EMAIL_PATTERN),
  studentNumber: z.string().regex(/^2452\d{4}$/),
  role: z.enum(UserRole),
  accountStatus: z.enum(AccountStatus),
  verificationStatus: z.enum(VerificationStatus).nullable(),
  visibility: z.enum(ProfileVisibility),
  fullName: z.string().min(1).max(200),
  birthDate: z.date(),
  gender: z.enum(['Nam', 'Nữ']),
  faculty: z.string().min(1).max(100),
  cohort: z.string().regex(/^\d{4}$/),
  className: z.string().min(1).max(50),
  bio: z.string().min(1).max(2000),
  connectionGoal: z.string().min(1).max(100),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  interests: z.array(z.string().min(1)).min(3).max(20),
  createdAt: z.date(),
  submittedAt: z.date().nullable(),
  reviewedAt: z.date().nullable(),
  rejectionReason: z.string().min(1).nullable(),
}).superRefine((account, context) => {
  const { slot, studentNumber, role, verificationStatus, createdAt, submittedAt, reviewedAt, rejectionReason } = account;
  const requiresSubmission = verificationStatus !== null && verificationStatus !== VerificationStatus.CHUA_XAC_THUC;
  const requiresReview = verificationStatus === VerificationStatus.DA_XAC_THUC || verificationStatus === VerificationStatus.TU_CHOI;

  if (studentNumber !== String(24529000 + slot)) {
    context.addIssue({ code: 'custom', path: ['studentNumber'], message: 'MSSV không khớp định danh demo.' });
  }
  if ((role === UserRole.USER) !== (verificationStatus !== null)) {
    context.addIssue({ code: 'custom', path: ['verificationStatus'], message: 'Trạng thái xác thực phải khớp vai trò.' });
  }
  if (requiresSubmission !== (submittedAt !== null) || (submittedAt && submittedAt < createdAt)) {
    context.addIssue({ code: 'custom', path: ['submittedAt'], message: 'Ngày nộp phải khớp trạng thái và sau khi tạo.' });
  }
  if (requiresReview !== (reviewedAt !== null) || (reviewedAt && submittedAt && reviewedAt < submittedAt)) {
    context.addIssue({ code: 'custom', path: ['reviewedAt'], message: 'Ngày duyệt phải khớp trạng thái và sau khi nộp.' });
  }
  if ((verificationStatus === VerificationStatus.TU_CHOI) !== (rejectionReason !== null)) {
    context.addIssue({ code: 'custom', path: ['rejectionReason'], message: 'Hồ sơ bị từ chối phải có lý do.' });
  }
});

const demoAccountsSchema = z.array(demoAccountSchema).min(1).max(ROLE_COUNT).refine((accounts) =>
  new Set(accounts.map(({ email }) => email)).size === accounts.length &&
  new Set(accounts.map(({ slot }) => slot)).size === accounts.length &&
  accounts.every(({ email, studentNumber }) => email === `${studentNumber}@gm.uit.edu.vn`)
);
const semesterDatesSchema = z.tuple([z.date(), z.date()]).refine(([older, recent]) => older < recent);
const authIdSchema = z.uuid();
const demoPasswordSchema = z.string().min(8).max(72);

export type DemoAccount = z.infer<typeof demoAccountSchema>;
export type SeededDemoAccount = DemoAccount & { id: string; reviewerId: string | null };

function parseSeedValue<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join('.');
    throw new AppError(422, `Dữ liệu demo không hợp lệ (${label}${field ? `: ${field}` : ''}).`, 'DEMO_ACCOUNT_INVALID');
  }
  return result.data;
}

function shiftMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE_MS);
}

// M15/C5/SEQ-16/State-HoSoHenHo: hồ sơ ổn định, ngày tạo thuộc hai học kỳ.
export function buildDemoAccounts(semesterDates: readonly [Date, Date]): DemoAccount[] {
  const [older, recent] = parseSeedValue(semesterDatesSchema, semesterDates, 'học kỳ');
  const faker = new Faker({ locale: [vi, en] });
  faker.seed(245290);

  const accounts = Array.from({ length: ROLE_COUNT }, (_, index) => {
    const slot = index + 1;
    const studentNumber = String(24529000 + slot);
    const role = slot <= 24 ? UserRole.USER : slot <= 28 ? UserRole.MODERATOR : UserRole.ADMIN;
    const verificationStatus = slot <= 18 ? VerificationStatus.DA_XAC_THUC
      : slot <= 21 ? VerificationStatus.CHO_DUYET
      : slot <= 23 ? VerificationStatus.CHUA_XAC_THUC
      : slot === 24 ? VerificationStatus.TU_CHOI : null;
    const wasSubmitted = verificationStatus !== null && verificationStatus !== VerificationStatus.CHUA_XAC_THUC;
    const wasReviewed = verificationStatus === VerificationStatus.DA_XAC_THUC || verificationStatus === VerificationStatus.TU_CHOI;
    const accountStatus = slot === 17 ? AccountStatus.TAM_KHOA
      : slot === 18 ? AccountStatus.KHOA_VINH_VIEN : AccountStatus.HOAT_DONG;
    const visibility = slot === 18 ? ProfileVisibility.BI_KHOA
      : slot <= 16 ? ProfileVisibility.CON_HOAT_DONG : ProfileVisibility.BI_AN;
    const inRecentSemester = (slot >= 9 && slot <= 16) || (slot >= 17 && slot % 2 === 0);
    const accountOffset = slot > 24 ? index - 24 : 10 + (index % 8) * 2 * DAY_MINUTES;
    const createdAt = shiftMinutes(inRecentSemester ? recent : older, accountOffset);
    const sex = faker.helpers.arrayElement(['male', 'female'] as const);
    const faculty = faker.helpers.arrayElement(faculties);
    const area = areas[index % areas.length]!;
    const interests = interestGroups.map((group) => faker.helpers.arrayElement(group.interests));
    const className = `${faculty.classCode}2024.${faker.number.int({ min: 1, max: 2 })}`;

    return {
      slot,
      email: `${studentNumber}@gm.uit.edu.vn`,
      studentNumber,
      role,
      accountStatus,
      verificationStatus,
      visibility,
      fullName: `${faker.person.lastName()} ${faker.person.firstName(sex)}`,
      birthDate: faker.date.birthdate({
        min: role === UserRole.USER ? 19 : 24,
        max: role === UserRole.USER ? 23 : 32,
        mode: 'age',
        refDate: '2026-01-01T00:00:00Z',
      }),
      gender: sex === 'male' ? 'Nam' : 'Nữ',
      faculty: faculty.name,
      cohort: '2024',
      className,
      bio: `${faker.helpers.arrayElement(introductions)} Mình thường sinh hoạt quanh ${area.name} và thích ${faker.helpers.arrayElement(interests).toLocaleLowerCase('vi-VN')}.`,
      connectionGoal: faker.helpers.arrayElement(['Kết bạn', 'Tìm bạn học', 'Hẹn hò']),
      location: {
        latitude: area.latitude + faker.number.int({ min: -25, max: 25 }) / 10_000,
        longitude: area.longitude + faker.number.int({ min: -25, max: 25 }) / 10_000,
      },
      interests,
      createdAt,
      submittedAt: wasSubmitted ? shiftMinutes(createdAt, 15) : null,
      reviewedAt: wasReviewed ? shiftMinutes(createdAt, 60) : null,
      rejectionReason: verificationStatus === VerificationStatus.TU_CHOI
        ? 'Ảnh thẻ sinh viên bị lóa, vui lòng chụp lại để thấy rõ mã sinh viên.' : null,
    };
  });

  return parseSeedValue(demoAccountsSchema, accounts, 'tài khoản');
}

function getOwnedAuthId(email: string, user: User): string {
  if (user.app_metadata?.student_dating_demo_seed !== DEMO_AUTH_MARKER) {
    throw new AppError(409, `Email ${email} đã thuộc về tài khoản ngoài bộ demo.`, 'DEMO_AUTH_EMAIL_COLLISION');
  }
  if (user.email?.toLowerCase() !== email || !authIdSchema.safeParse(user.id).success) {
    throw new AppError(502, `Supabase Auth trả về tài khoản không khớp với ${email}.`, 'DEMO_AUTH_RESPONSE_INVALID');
  }
  return user.id;
}

async function findDemoAuthIds(supabaseAdmin: SupabaseClient, emails: ReadonlySet<string>): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (let page = 1; ids.size < emails.size; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: AUTH_PAGE_SIZE });
    if (error) {
      throw new AppError(502, 'Không thể tra cứu tài khoản demo trên Supabase Auth.', 'DEMO_AUTH_LIST_FAILED');
    }
    for (const user of data.users) {
      const email = user.email?.toLowerCase();
      if (email && emails.has(email)) ids.set(email, getOwnedAuthId(email, user));
    }
    if (data.users.length < AUTH_PAGE_SIZE && (data.nextPage ?? 0) <= page) break;
  }
  return ids;
}

// C8/M16/SEQ-12/State-TaiKhoan: Supabase sở hữu danh tính; app_metadata phân biệt bộ seed.
export async function ensureDemoAuthUsers(
  accounts: readonly DemoAccount[],
  supabaseAdmin: SupabaseClient,
  password = DEMO_PASSWORD
): Promise<Map<string, string>> {
  const fixtures = parseSeedValue(demoAccountsSchema, accounts, 'tài khoản Auth');
  const fixturePassword = parseSeedValue(demoPasswordSchema, password, 'mật khẩu demo');

  try {
    const ids = await findDemoAuthIds(supabaseAdmin, new Set(fixtures.map(({ email }) => email)));
    for (const account of fixtures) {
      if (ids.has(account.email)) continue;

      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: account.email,
        password: fixturePassword,
        email_confirm: true,
        app_metadata: { student_dating_demo_seed: DEMO_AUTH_MARKER },
        user_metadata: {
          fullname: account.fullName,
          birthdate: account.birthDate.toISOString().slice(0, 10),
          gender: account.gender,
          faculty: account.faculty,
          cohort: account.cohort,
          lop: account.className,
        },
      });

      if (!error && data.user) {
        ids.set(account.email, getOwnedAuthId(account.email, data.user));
        continue;
      }

      if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
        const existing = (await findDemoAuthIds(supabaseAdmin, new Set([account.email]))).get(account.email);
        if (existing) {
          ids.set(account.email, existing);
          continue;
        }
      }
      throw new AppError(502, `Không thể tạo tài khoản demo ${account.email}.`, 'DEMO_AUTH_CREATE_FAILED');
    }
    return ids;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, 'Không thể kết nối đến Supabase Auth cho bộ demo.', 'DEMO_AUTH_REQUEST_FAILED');
  }
}

function demoCardUrl(studentNumber: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220"><rect width="420" height="220" rx="16" fill="#eaf4f6"/><g fill="#173647" font-family="sans-serif" text-anchor="middle"><text x="210" y="72" font-size="21" font-weight="bold">Thẻ sinh viên demo</text><text x="210" y="117" font-size="25">${studentNumber}</text><text x="210" y="170" font-size="15">Không có giá trị xác minh</text></g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// C3/C4/SEQ-13/SEQ-28/Constraint-07: caller ghi lịch sử trong cùng transaction.
export async function upsertDemoAccounts(
  tx: Prisma.TransactionClient,
  accounts: readonly DemoAccount[],
  authIds: ReadonlyMap<string, string>
): Promise<SeededDemoAccount[]> {
  const fixtures = parseSeedValue(demoAccountsSchema, accounts, 'tài khoản nghiệp vụ');
  const ids = new Map(fixtures.map(({ email }) => [email, parseSeedValue(authIdSchema, authIds.get(email), `Auth ${email}`)]));
  if (new Set(ids.values()).size !== fixtures.length) {
    throw new AppError(422, 'Các tài khoản demo phải có ID Auth riêng.', 'DEMO_ACCOUNT_INVALID');
  }

  const reviewers = fixtures.filter(({ role }) => role === UserRole.MODERATOR);
  const seededAccounts = fixtures.map((account) => {
    const accountId = ids.get(account.email)!;
    const { reviewedAt } = account;
    if (!reviewedAt) return { ...account, id: accountId, reviewerId: null };

    const eligibleReviewers = reviewers.filter(({ createdAt }) => createdAt <= reviewedAt);
    const reviewer = eligibleReviewers[(account.slot - 1) % eligibleReviewers.length];
    if (!reviewer) {
      throw new AppError(422, 'Bộ demo thiếu người kiểm duyệt xác thực.', 'DEMO_ACCOUNT_INVALID');
    }
    return { ...account, id: accountId, reviewerId: ids.get(reviewer.email)! };
  });

  // M11/SEQ-16: phân nhóm theo danh mục hiện có, giữ nhóm đã được gán cho sở thích dùng chung.
  const interestIds = new Map<string, string>();
  const catalogDate = new Date(Math.min(...fixtures.map(({ createdAt }) => createdAt.getTime())));
  for (const group of interestGroups) {
    const [existingGroup] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.nhom_so_thich WHERE lower(btrim(ten)) = lower(${group.name})
    `;
    const { id: groupId } = existingGroup ?? await tx.nhomSoThich.upsert({
      where: { ten: group.name },
      create: { ten: group.name, createdAt: catalogDate },
      update: {},
      select: { id: true },
    });
    for (const name of group.interests) {
      const { id, nhomSoThichId } = await tx.interest.upsert({
        where: { name },
        create: { name, nhomSoThichId: groupId, createdAt: catalogDate },
        update: {},
        select: { id: true, nhomSoThichId: true },
      });
      if (nhomSoThichId === null) {
        await tx.interest.updateMany({ where: { id, nhomSoThichId: null }, data: { nhomSoThichId: groupId } });
      }
      interestIds.set(name, id);
    }
  }

  const administratorCreatedAt = seededAccounts.find(({ slot }) => slot === 29)?.createdAt;
  for (const account of seededAccounts) {
    const { id, role, accountStatus, createdAt, visibility, fullName, birthDate, gender, faculty, cohort, className, bio, connectionGoal } = account;
    const profile = {
      fullName, birthDate, gender, faculty, cohort, lop: className, bio, connectionGoal, visibility, createdAt,
      updatedAt: createdAt,
    } satisfies Prisma.ProfileUncheckedUpdateInput;
    const student = { accountStatus, createdAt, updatedAt: createdAt };
    const assignedAt = role !== UserRole.USER && administratorCreatedAt && administratorCreatedAt > createdAt
      ? administratorCreatedAt : createdAt;
    const assignment = { role, createdAt, updatedAt: assignedAt };
    await tx.student.upsert({ where: { id }, create: { id, ...student }, update: student });
    await tx.userRoleAssignment.upsert({ where: { userId: id }, create: { userId: id, ...assignment }, update: assignment });
    await tx.profile.upsert({ where: { studentId: id }, create: { studentId: id, ...profile }, update: profile });
    await tx.profileLocation.upsert({
      where: { studentId: id },
      create: { studentId: id, ...account.location, updatedAt: createdAt },
      update: { ...account.location, updatedAt: createdAt },
    });

    const selection = account.interests.map((interest) => interestIds.get(interest)!);
    await tx.profileInterest.deleteMany({ where: { studentId: id, interestId: { notIn: selection } } });
    await tx.profileInterest.createMany({
      data: selection.map((interestId) => ({ studentId: id, interestId, createdAt })),
      skipDuplicates: true,
    });
    await tx.profileInterest.updateMany({ where: { studentId: id }, data: { isVisible: true, createdAt } });

    if (account.verificationStatus === null) {
      await tx.verification.deleteMany({ where: { studentId: id } });
      continue;
    }

    const verification = {
      studentNumber: account.studentNumber,
      universityName: 'UIT',
      cardStoragePath: account.submittedAt ? demoCardUrl(account.studentNumber) : null,
      status: account.verificationStatus,
      reviewerId: account.reviewerId,
      rejectionReason: account.rejectionReason,
      submittedAt: account.submittedAt,
      reviewedAt: account.reviewedAt,
      createdAt,
      updatedAt: account.reviewedAt ?? account.submittedAt ?? createdAt,
    };
    await tx.verification.upsert({
      where: { studentId: id },
      create: { studentId: id, ...verification },
      update: verification,
    });
  }

  return seededAccounts;
}
