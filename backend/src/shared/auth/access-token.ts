import { z } from 'zod';
import { supabaseAdmin } from '../../supabase/supabase.js';

/** Trả về user id (sub) nếu token Supabase hợp lệ, ngược lại null. */
export type AccessTokenVerifier = (token: string) => Promise<string | null>;

const SubjectSchema = z.string().uuid();

export async function verifySupabaseAccessToken(token: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.getClaims(token);
  if (error || typeof data?.claims?.sub !== 'string') {
    return null;
  }
  const subject = SubjectSchema.safeParse(data.claims.sub);
  return subject.success ? subject.data : null;
}
