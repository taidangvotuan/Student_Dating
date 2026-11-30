import { z } from 'zod';

/**
 * M15 / Constraint-06: cấu hình hiển thị từng trường của hồ sơ (profiles.cau_hinh_hien_thi).
 * Họ tên luôn hiển thị; số điện thoại và ngày sinh đầy đủ không bao giờ trả cho người khác.
 */
export const PRIVACY_FIELDS = [
  'tuoi',
  'gioiTinh',
  'khoa',
  'khoaHoc',
  'lop',
  'gioiThieu',
  'mucTieuKetNoi',
  'soThich',
  'khoangCach',
] as const;

export type PrivacyField = (typeof PRIVACY_FIELDS)[number];
export type PrivacySettings = Record<PrivacyField, boolean>;

/** Khớp default của cột trong migration 20261202010000. */
export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  tuoi: true,
  gioiTinh: true,
  khoa: true,
  khoaHoc: true,
  lop: false,
  gioiThieu: true,
  mucTieuKetNoi: true,
  soThich: true,
  khoangCach: true,
};

export const UpdatePrivacySchema = z
  .object(
    Object.fromEntries(PRIVACY_FIELDS.map((field) => [field, z.boolean().optional()])) as {
      [Field in PrivacyField]: z.ZodOptional<z.ZodBoolean>;
    }
  )
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'At least one privacy field must be provided.',
  });

export type UpdatePrivacyBody = z.infer<typeof UpdatePrivacySchema>;

/** Đọc cấu hình đã lưu; khóa thiếu hoặc sai kiểu được coi là ẩn (an toàn mặc định). */
export function parsePrivacySettings(raw: unknown): PrivacySettings {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    PRIVACY_FIELDS.map((field) => [field, record[field] === true])
  ) as PrivacySettings;
}

export interface PublicProfileSource {
  readonly studentId: string;
  readonly fullName: string;
  readonly age: number | null;
  readonly gender: string | null;
  readonly faculty: string | null;
  readonly cohort: string | null;
  readonly lop: string | null;
  readonly bio: string | null;
  readonly connectionGoal: string | null;
  readonly interests: readonly string[];
  readonly distanceKm: number | null;
  readonly avatarUrl: string | null;
}

export interface PublicProfile {
  readonly studentId: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
  readonly age?: number | null;
  readonly gender?: string | null;
  readonly faculty?: string | null;
  readonly cohort?: string | null;
  readonly lop?: string | null;
  readonly bio?: string | null;
  readonly connectionGoal?: string | null;
  readonly interests?: readonly string[];
  readonly distanceKm?: number | null;
}

/** Constraint-06: chỉ đưa ra các trường chủ hồ sơ đã bật; trường tắt bị bỏ hẳn khỏi JSON. */
export function toPublicProfile(
  source: PublicProfileSource,
  settings: PrivacySettings
): PublicProfile {
  return {
    studentId: source.studentId,
    fullName: source.fullName,
    avatarUrl: source.avatarUrl,
    ...(settings.tuoi && { age: source.age }),
    ...(settings.gioiTinh && { gender: source.gender }),
    ...(settings.khoa && { faculty: source.faculty }),
    ...(settings.khoaHoc && { cohort: source.cohort }),
    ...(settings.lop && { lop: source.lop }),
    ...(settings.gioiThieu && { bio: source.bio }),
    ...(settings.mucTieuKetNoi && { connectionGoal: source.connectionGoal }),
    ...(settings.soThich && { interests: source.interests }),
    ...(settings.khoangCach && { distanceKm: source.distanceKm }),
  };
}

export function ageFromBirthDate(birthDate: Date, today: Date = new Date()): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}
