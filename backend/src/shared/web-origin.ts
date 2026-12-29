type OriginConfig = { NODE_ENV?: string; PILOT_WEB_ORIGIN?: string };

export function resolveWebOrigins(env: OriginConfig = process.env): string[] {
  const value = env.PILOT_WEB_ORIGIN?.trim();
  if (!value) {
    if (env.NODE_ENV === 'production') {
      throw new Error('PILOT_WEB_ORIGIN is required in production.');
    }
    return ['http://127.0.0.1:5173', 'http://localhost:5173'];
  }
  if (/^https?:\/\/[^/?#\s\\*@]+\/?$/i.test(value) && URL.canParse(value)) {
    return [new URL(value).origin];
  }
  throw new Error('PILOT_WEB_ORIGIN must be a single HTTP(S) origin without a path.');
}

export function permitsSocketOrigin(origin: string | undefined, allowed: string[]): boolean {
  // Native clients may omit Origin. All clients still need a verified access token.
  return origin === undefined || allowed.includes(origin);
}
