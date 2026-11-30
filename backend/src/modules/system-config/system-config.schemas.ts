import { z } from 'zod';

/** M11 / SEQ-29: khóa cấu hình cố định, khớp CHECK của bảng cau_hinh_he_thong. */
export const SYSTEM_CONFIG_KEYS = [
  'mien_email_cho_phep',
  'tuoi_toi_thieu',
  'tu_khoa_cam',
  'ten_mien_cam',
  'trong_so_xep_hang',
] as const;

export type SystemConfigKey = (typeof SYSTEM_CONFIG_KEYS)[number];

const DomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/, {
    message: 'Each domain must be a valid host name.',
  });

const RankingWeightSchema = z.number().min(0).max(1);

export const SystemConfigValueSchemas = {
  mien_email_cho_phep: z.array(DomainSchema).min(1).max(50),
  // C8: không được thấp hơn 18 (khớp CHECK trong SQL).
  tuoi_toi_thieu: z.number().int().min(18).max(100),
  tu_khoa_cam: z.array(z.string().trim().min(1).max(100)).max(1000),
  ten_mien_cam: z.array(DomainSchema).max(1000),
  trong_so_xep_hang: z
    .object({
      interests: RankingWeightSchema,
      distance: RankingWeightSchema,
      faculty: RankingWeightSchema,
      age: RankingWeightSchema,
      gender: RankingWeightSchema,
      newUser: RankingWeightSchema,
    })
    .strict(),
} as const satisfies Record<SystemConfigKey, z.ZodType>;

export type SystemConfigValues = {
  [Key in SystemConfigKey]: z.infer<(typeof SystemConfigValueSchemas)[Key]>;
};

export const SystemConfigKeyParamsSchema = z.object({
  key: z.enum(SYSTEM_CONFIG_KEYS),
});

/** Giá trị được kiểm theo SystemConfigValueSchemas[key] ở service. */
export const UpdateSystemConfigSchema = z
  .object({
    value: z.unknown(),
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .strict()
  .refine((body) => body.value !== undefined, {
    message: 'A value is required.',
    path: ['value'],
  });

export type UpdateSystemConfigBody = z.infer<typeof UpdateSystemConfigSchema>;
