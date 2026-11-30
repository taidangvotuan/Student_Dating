import { z } from 'zod';

/** Khớp CHECK anh_ho_so.thu_tu between 0 and 5. */
export const MAX_PROFILE_PHOTOS = 6;

/**
 * M5 / M17 / SEQ-16: sau khi tải ảnh bằng signed upload URL (purpose ANH_HO_SO), client
 * đăng ký đường dẫn. Đường dẫn phải dạng "<student_id>/<file>" trong bucket media-content.
 */
export const AddPhotoSchema = z
  .object({
    path: z.string().trim().min(1).max(512),
    laAnhDaiDien: z.boolean().default(false),
  })
  .strict();

export const PhotoParamsSchema = z.object({
  photoId: z.string().uuid(),
});

export type AddPhotoBody = z.infer<typeof AddPhotoSchema>;
