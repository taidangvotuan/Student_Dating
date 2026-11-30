import {
  Prisma,
  ReportStatus,
  type AccountStatus,
  type PrismaClient,
  type UserRole,
  type VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import type { ListAuditLogsQuery, ListUsersQuery } from './admin.schemas.js';

/**
 * M10 / Constraint-08: chỉ các trường phục vụ quản trị. Không có tin nhắn, ảnh thẻ SV,
 * số điện thoại, ngày sinh hay vị trí.
 */
export interface AdminUserRow {
  readonly id: string;
  readonly email: string | null;
  readonly fullName: string | null;
  readonly studentNumber: string | null;
  readonly faculty: string | null;
  readonly cohort: string | null;
  readonly lop: string | null;
  readonly accountStatus: AccountStatus;
  readonly khoaDen: Date | null;
  readonly role: UserRole;
  readonly verificationStatus: VerificationStatus | null;
  readonly profileVisibility: string | null;
  readonly reportCount: number;
  readonly createdAt: Date;
}

export interface AdminUserDetail extends AdminUserRow {
  readonly openReportCount: number;
  readonly reportsFiledCount: number;
  readonly activeMatchCount: number;
  readonly sanctions: ReadonlyArray<{
    id: string;
    bienPhap: string;
    khoaDen: Date | null;
    lyDo: string;
    reportId: string | null;
    nguoiThucHienId: string;
    createdAt: Date;
  }>;
  readonly history: ReadonlyArray<{
    id: string;
    hanhDong: string;
    loaiDoiTuong: string;
    nguoiThucHienId: string | null;
    giaTriCu: Prisma.JsonValue;
    giaTriMoi: Prisma.JsonValue;
    lyDo: string | null;
    thoiDiem: Date;
  }>;
}

export interface AdminRepository {
  listUsers(query: ListUsersQuery): Promise<{ items: AdminUserRow[]; total: number }>;
  getUser(userId: string): Promise<AdminUserDetail | null>;
  listAuditLogs(query: ListAuditLogsQuery): Promise<{
    items: ReadonlyArray<AdminUserDetail['history'][number] & {
      doiTuongId: string;
      sinhVienLienQuanId: string | null;
    }>;
    nextCursor: string | null;
  }>;
}

/** Thoát ký tự đặc biệt của ILIKE để chuỗi tìm kiếm được hiểu nguyên văn. */
function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
}

function userFilters(query: ListUsersQuery): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];
  if (query.q) {
    const pattern = likePattern(query.q);
    conditions.push(Prisma.sql`(
      profile.full_name ILIKE ${pattern} OR auth_user.email ILIKE ${pattern}
      OR verification.student_number ILIKE ${pattern}
    )`);
  }
  if (query.accountStatus) {
    conditions.push(Prisma.sql`student.account_status = ${query.accountStatus}::"AccountStatus"`);
  }
  if (query.role) {
    conditions.push(Prisma.sql`COALESCE(user_role.role, 'USER'::"UserRole") = ${query.role}::"UserRole"`);
  }
  if (query.verificationStatus) {
    conditions.push(
      Prisma.sql`verification.status = ${query.verificationStatus}::"VerificationStatus"`
    );
  }
  if (query.faculty) conditions.push(Prisma.sql`profile.faculty = ${query.faculty}`);
  if (query.cohort) conditions.push(Prisma.sql`profile.cohort = ${query.cohort}`);
  if (query.lop) conditions.push(Prisma.sql`profile.lop = ${query.lop}`);
  return conditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
    : Prisma.empty;
}

const userSelectSql = Prisma.sql`
  SELECT
    student.id::text AS "id",
    auth_user.email AS "email",
    profile.full_name AS "fullName",
    verification.student_number AS "studentNumber",
    profile.faculty AS "faculty",
    profile.cohort AS "cohort",
    profile.lop AS "lop",
    student.account_status::text AS "accountStatus",
    student.khoa_den AS "khoaDen",
    COALESCE(user_role.role, 'USER'::"UserRole")::text AS "role",
    verification.status::text AS "verificationStatus",
    profile.visibility::text AS "profileVisibility",
    (SELECT COUNT(*)::integer FROM public.reports AS report
      WHERE report.reported_student_id = student.id) AS "reportCount",
    student.created_at AS "createdAt"
  FROM public.students AS student
  LEFT JOIN auth.users AS auth_user ON auth_user.id = student.id
  LEFT JOIN public.profiles AS profile ON profile.student_id = student.id
  LEFT JOIN public.verifications AS verification ON verification.student_id = student.id
  LEFT JOIN public.user_roles AS user_role ON user_role.user_id = student.id
`;

export function createAdminRepository(client: PrismaClient = prisma): AdminRepository {
  return {
    async listUsers(query) {
      const filters = userFilters(query);
      const [items, totals] = await Promise.all([
        client.$queryRaw<AdminUserRow[]>`
          ${userSelectSql}
          ${filters}
          ORDER BY student.created_at DESC, student.id DESC
          LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}
        `,
        client.$queryRaw<Array<{ total: number }>>`
          SELECT COUNT(*)::integer AS total
          FROM public.students AS student
          LEFT JOIN auth.users AS auth_user ON auth_user.id = student.id
          LEFT JOIN public.profiles AS profile ON profile.student_id = student.id
          LEFT JOIN public.verifications AS verification ON verification.student_id = student.id
          LEFT JOIN public.user_roles AS user_role ON user_role.user_id = student.id
          ${filters}
        `,
      ]);
      return { items, total: totals[0]?.total ?? 0 };
    },

    async getUser(userId) {
      const [rows, openReportCount, reportsFiledCount, activeMatchCount, sanctions, history] =
        await Promise.all([
          client.$queryRaw<AdminUserRow[]>`
            ${userSelectSql}
            WHERE student.id = ${userId}::uuid
          `,
          client.report.count({
            where: {
              reportedStudentId: userId,
              status: { in: [ReportStatus.CHO_DUYET, ReportStatus.DANG_XU_LY] },
            },
          }),
          client.report.count({ where: { reporterId: userId } }),
          client.match.count({
            where: {
              status: { not: 'DA_HUY' },
              OR: [{ studentAId: userId }, { studentBId: userId }],
            },
          }),
          client.bienPhapApDung.findMany({
            where: { studentId: userId },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              id: true,
              bienPhap: true,
              khoaDen: true,
              lyDo: true,
              reportId: true,
              nguoiThucHienId: true,
              createdAt: true,
            },
          }),
          client.lichSuXuLy.findMany({
            where: { sinhVienLienQuanId: userId },
            orderBy: { thoiDiem: 'desc' },
            take: 20,
            select: {
              id: true,
              hanhDong: true,
              loaiDoiTuong: true,
              nguoiThucHienId: true,
              giaTriCu: true,
              giaTriMoi: true,
              lyDo: true,
              thoiDiem: true,
            },
          }),
        ]);
      const row = rows[0];
      if (!row) return null;
      return {
        ...row,
        openReportCount,
        reportsFiledCount,
        activeMatchCount,
        sanctions,
        history,
      };
    },

    async listAuditLogs(query) {
      const records = await client.lichSuXuLy.findMany({
        where: {
          ...(query.studentId && { sinhVienLienQuanId: query.studentId }),
          ...(query.actorId && { nguoiThucHienId: query.actorId }),
          ...(query.hanhDong && { hanhDong: query.hanhDong }),
          ...(query.loaiDoiTuong && { loaiDoiTuong: query.loaiDoiTuong }),
          ...((query.from || query.to) && {
            thoiDiem: {
              ...(query.from && { gte: query.from }),
              ...(query.to && { lte: query.to }),
            },
          }),
        },
        orderBy: [{ thoiDiem: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
        select: {
          id: true,
          hanhDong: true,
          loaiDoiTuong: true,
          doiTuongId: true,
          sinhVienLienQuanId: true,
          nguoiThucHienId: true,
          giaTriCu: true,
          giaTriMoi: true,
          lyDo: true,
          thoiDiem: true,
        },
      });
      const hasMore = records.length > query.limit;
      const items = hasMore ? records.slice(0, query.limit) : records;
      return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
    },
  };
}

export const adminRepository = createAdminRepository();
