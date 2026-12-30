import { z } from 'zod';
import { UpdateDiscoveryCriteriaSchema } from '../discovery/discovery.schemas.js';

export const PrivacySchema = z
  .object({
    age: z.boolean(),
    gender: z.boolean(),
    school: z.boolean().default(false),
    faculty: z.boolean(),
    cohort: z.boolean(),
    interests: z.boolean(),
    connectionGoal: z.boolean(),
  })
  .strict();

export const UpdateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    privacy: PrivacySchema.optional(),
    avatarAssetId: z.string().uuid().nullable().optional(),
    gender: z.string().trim().max(50).optional(),
    faculty: z.string().trim().max(100).optional(),
    cohort: z.string().trim().max(50).optional(),
    bio: z
      .string()
      .trim()
      .max(2000, 'Bio cannot exceed 2000 characters.')
      .optional(),
    connectionGoal: z.string().trim().max(100).optional(),
    visibility: z
      .enum(['CON_HOAT_DONG', 'BI_AN'], {
        message: 'Visibility can only be updated to CON_HOAT_DONG or BI_AN.',
      })
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided for update.',
  });

export const UpdateInterestsSchema = z
  .object({
    interestIds: z
      .array(z.string().uuid('Each interest ID must be a valid UUID.'))
      .max(20, 'Cannot select more than 20 interests.'),
    hiddenInterestIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .strict()
  .refine(
    (data) =>
      (data.hiddenInterestIds ?? []).every((id) =>
        data.interestIds.includes(id)
      ),
    {
      message: 'Only selected interests can be hidden.',
    }
  );

export const UpdatePreferencesSchema = UpdateDiscoveryCriteriaSchema;

export type UpdateProfileBody = z.infer<typeof UpdateProfileSchema>;
export type UpdateInterestsBody = z.infer<typeof UpdateInterestsSchema>;
export type UpdatePreferencesBody = z.infer<typeof UpdatePreferencesSchema>;
