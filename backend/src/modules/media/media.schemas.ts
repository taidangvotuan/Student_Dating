import { z } from 'zod';

/**
 * M17: mục đích tải lên quyết định bucket và thư mục.
 *  - ANH_HO_SO      → media-content/<student_id>/<uuid>.<ext>          (M5, SEQ-16)
 *  - THE_SINH_VIEN  → private-documents/<student_id>/the-sinh-vien/... (SEQ-13)
 *  - BANG_CHUNG     → private-documents/<student_id>/bang-chung/...    (SEQ-25)
 */
export const MEDIA_PURPOSES = ['ANH_HO_SO', 'THE_SINH_VIEN', 'BANG_CHUNG'] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

export const MediaUploadUrlSchema = z
  .object({
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    purpose: z.enum(MEDIA_PURPOSES).default('ANH_HO_SO'),
  })
  .strict();

export type MediaUploadUrlBody = z.input<typeof MediaUploadUrlSchema>;
