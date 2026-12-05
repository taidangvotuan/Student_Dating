import { z } from 'zod';

export const InteractionTargetParamsSchema = z.object({
  targetId: z.string().uuid().transform((value) => value.toLowerCase()),
});

export const LikedProfilesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().uuid().transform((value) => value.toLowerCase()).optional(),
});
