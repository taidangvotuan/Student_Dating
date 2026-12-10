import { z } from 'zod';

export const UserIdParamsSchema = z.object({
  userId: z.string().uuid(),
});
