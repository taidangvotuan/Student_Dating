import { z } from "zod";
import { candidateSchema, payload } from "./api";

export const likedProfilesResponse = payload(
  z.object({
    items: z.array(candidateSchema),
    nextCursor: z.uuid().nullable(),
  }),
);
