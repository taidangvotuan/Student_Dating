import { z } from 'zod';

export const DiscoveryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

/**
 * M13 / SEQ-18: tiêu chí tìm kiếm duy nhất, dùng chung cho PUT /api/discovery/criteria và
 * PUT /api/profile/preferences. null xóa tiêu chí; [] xóa danh sách sở thích.
 */
export const UpdateDiscoveryCriteriaSchema = z
  .object({
    minAge: z.number().int().min(18).max(100).optional(),
    maxAge: z.number().int().min(18).max(100).optional(),
    preferredGender: z.string().trim().min(1).max(50).nullable().optional(),
    preferredFaculty: z.string().trim().min(1).max(100).nullable().optional(),
    preferredCohort: z.string().trim().min(1).max(50).nullable().optional(),
    preferredLop: z.string().trim().min(1).max(50).nullable().optional(),
    interestIds: z.array(z.string().uuid()).max(10, 'Cannot filter by more than 10 interests.').optional(),
    maxDistanceKm: z.number().int().min(1).max(1000).nullable().optional(),
    verifiedOnly: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one search criterion must be provided for update.',
  })
  .refine(
    (data) =>
      data.minAge === undefined ||
      data.maxAge === undefined ||
      data.minAge <= data.maxAge,
    {
      message: 'minAge cannot be greater than maxAge.',
    }
  );

export type DiscoveryQuery = z.infer<typeof DiscoveryQuerySchema>;
export type UpdateDiscoveryCriteria = z.infer<typeof UpdateDiscoveryCriteriaSchema>;
