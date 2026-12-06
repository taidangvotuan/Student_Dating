import { z } from 'zod';
export const EnrollSchema = z
  .object({
    studentNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{3,30}$/),
  })
  .strict();
export const IdentityRequestSchema = z
  .object({
    changes: z
      .object({
        fullName: z.string().trim().min(2).max(200).optional(),
        birthDate: z.iso.date().optional(),
        faculty: z.string().trim().min(1).max(100).optional(),
        className: z.string().trim().min(1).max(100).optional(),
        cohort: z.string().trim().min(1).max(50).optional(),
      })
      .strict()
      .refine(
        (value) => Object.keys(value).length > 0,
        'At least one correction is required.'
      ),
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();
