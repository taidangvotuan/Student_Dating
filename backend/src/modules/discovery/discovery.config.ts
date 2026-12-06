import { z } from 'zod';

const DiscoveryConfigSchema = z.object({
  weights: z.object({
    interests: z.number().nonnegative(),
    faculty: z.number().nonnegative(),
    age: z.number().nonnegative(),
    newUser: z.number().nonnegative(),
  }),
  newUserBoostDays: z.number().int().positive(),
});

export const discoveryConfig = DiscoveryConfigSchema.parse({
  weights: {
    interests: 0.3,
    faculty: 0.15,
    age: 0.15,
    newUser: 0.1,
  },
  newUserBoostDays: 14,
});
