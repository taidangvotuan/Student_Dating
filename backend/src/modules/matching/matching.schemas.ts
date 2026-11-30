import { z } from 'zod';

export const MatchParamsSchema = z.object({
  matchId: z.string().uuid(),
});
