import { z } from 'zod';

// M11: trọng số xếp hạng đã chuyển sang cau_hinh_he_thong.trong_so_xep_hang (Admin chỉnh được).
// Ở đây chỉ còn các hằng số kỹ thuật của công thức xếp hạng.
const DiscoveryConfigSchema = z.object({
  distanceScoreScaleKm: z.number().positive(),
  newUserBoostDays: z.number().int().positive(),
});

export const discoveryConfig = DiscoveryConfigSchema.parse({
  distanceScoreScaleKm: 50,
  newUserBoostDays: 14,
});
