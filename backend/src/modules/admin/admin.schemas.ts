import { z } from 'zod';
import { AiModerationConfigSchema } from '../ai-moderation/ai-moderation.types.js';

const text = z.string().trim().min(1).max(200);
export const IdSchema = z.object({
  id: z
    .string()
    .uuid()
    .transform((id) => id.toLowerCase()),
});
export const PageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
export const RoleSchema = z
  .object({
    role: z.enum(['USER', 'MODERATOR', 'ADMIN']),
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();
export const AssignmentSchema = z
  .object({ reviewerId: z.string().uuid(), reason: z.string().trim().min(1).max(2000) })
  .strict();
export const ReasonSchema = z.object({ reason: z.string().trim().min(1).max(2000) }).strict();
export const RosterImportSchema = z
  .object({ csv: z.string().min(1).max(2_000_000), dryRun: z.boolean().default(true) })
  .strict();
export const RosterRowSchema = z.object({
  studentNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{3,30}$/),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .refine(
      (value) => /^[^@]+@(?:[a-z0-9-]+\.)*uit\.edu\.vn$/.test(value),
      'Email must belong to UIT.'
    ),
  fullName: text,
  birthDate: z.iso.date(),
  faculty: text,
  className: text,
  cohort: text.max(50),
});
export const GroupSchema = z.object({ name: text, isActive: z.boolean().optional() }).strict();
export const GroupPatchSchema = GroupSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required.'
);
export const InterestSchema = z
  .object({
    name: text,
    groupId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const InterestPatchSchema = InterestSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required.'
);
export const SettingsSchema = z
  .object({
    version: z.number().int().min(1),
    signupsOpen: z.boolean(),
    emailDomains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^(?:[a-z0-9-]+\.)*uit\.edu\.vn$/)
      )
      .min(1)
      .max(10),
    communityRules: z.string().trim().min(1).max(20000),
    aiModerationConfig: AiModerationConfigSchema.optional(),
  })
  .strict();
export const SemesterSchema = z
  .object({ name: text, startsOn: z.iso.date(), endsOn: z.iso.date() })
  .strict()
  .refine((value) => value.startsOn < value.endsOn, 'Semester end must follow start.');
export const RevisionQuerySchema = PageSchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'),
  scope: z.enum(['mine', 'unassigned']).default('unassigned'),
});
export const RevisionReviewSchema = z
  .object({
    version: z.number().int().positive(),
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();
export const IdentityReviewSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();
export const AnalyticsQuerySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    faculty: text.optional(),
    className: text.optional(),
    cohort: text.optional(),
    accountStatus: z.enum(['HOAT_DONG', 'TAM_KHOA', 'KHOA_VINH_VIEN', 'NGUNG_SU_DUNG']).optional(),
    semesterId: z.string().uuid().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, 'Invalid date range.');
export type RosterRow = z.infer<typeof RosterRowSchema>;
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;
export type Page = z.infer<typeof PageSchema>;
