import { z } from 'zod';

const Name = z.string().trim().min(1, 'Name cannot be empty.').max(100);
const Description = z.string().trim().max(500);

/** M11 / SEQ-29: nhóm sở thích. */
export const CreateInterestGroupSchema = z
  .object({
    ten: Name,
    moTa: Description.optional(),
  })
  .strict();

export const UpdateInterestGroupSchema = z
  .object({
    ten: Name.optional(),
    moTa: Description.nullable().optional(),
    dangHoatDong: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update.' });

/** M11 / SEQ-29: sở thích trong danh mục. */
export const CreateInterestSchema = z
  .object({
    name: Name,
    nhomSoThichId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const UpdateInterestSchema = z
  .object({
    name: Name.optional(),
    nhomSoThichId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update.' });

export const CatalogIdParamsSchema = z.object({ id: z.string().uuid() });

export const CatalogReasonSchema = z
  .object({ reason: z.string().trim().min(1).max(1000).optional() })
  .strict();

export type CreateInterestGroupBody = z.infer<typeof CreateInterestGroupSchema>;
export type UpdateInterestGroupBody = z.infer<typeof UpdateInterestGroupSchema>;
export type CreateInterestBody = z.infer<typeof CreateInterestSchema>;
export type UpdateInterestBody = z.infer<typeof UpdateInterestSchema>;
