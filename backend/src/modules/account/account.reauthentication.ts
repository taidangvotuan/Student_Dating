import { AppError } from '../../shared/errors/AppError.js';

/** Call only after Auth has verified the JWT; AMR binds reauthentication to this session. */
export function assertRecentPasswordSignIn(
  verifiedToken: string,
  now = Date.now()
): void {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(verifiedToken.split('.')[1], 'base64url').toString()
    );
    const claims = payload as {
      amr?: Array<{ method?: unknown; timestamp?: unknown }>;
    } | null;
    const recent =
      claims &&
      Array.isArray(claims.amr) &&
      claims.amr.some(
        (entry) =>
          entry?.method === 'password' &&
          typeof entry.timestamp === 'number' &&
          Number.isFinite(entry.timestamp) &&
          now - entry.timestamp * 1000 <= 5 * 60_000 &&
          entry.timestamp * 1000 <= now + 60_000
      );
    if (recent) return;
  } catch {
    // Malformed verified claims are treated exactly as an absent fresh password sign-in.
  }
  throw new AppError(
    401,
    'Sign in again before reactivating your account.',
    'REAUTH_REQUIRED'
  );
}
