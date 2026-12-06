import { z } from 'zod';

export const MatchTargetParamsSchema = z.object({
  targetId: z.string().uuid(),
});
