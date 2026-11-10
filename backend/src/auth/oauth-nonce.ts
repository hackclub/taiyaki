import { randomBytes, timingSafeEqual } from 'crypto';
import type { Request, Response } from 'express';

// Ties an OAuth flow to the browser that started it. The nonce goes into the
// signed state *and* a short-lived httpOnly cookie; the callback only accepts
// the state if the same browser presents the matching cookie. Without this, a
// valid state is replayable from any browser (login CSRF, or linking someone
// else's Hackatime onto your account).
//
// SameSite=Lax (not Strict) because the callback is a top-level redirect from
// the OAuth provider, which can be cross-site (staging HCA, localhost).

const NONCE_TTL_MS = 10 * 60 * 1000;

export const HCA_NONCE_COOKIE = 'hca_oauth_nonce';
export const HCA_CALLBACK_PATH = '/api/user/auth/callback';
export const HACKATIME_NONCE_COOKIE = 'hackatime_oauth_nonce';
export const HACKATIME_CALLBACK_PATH = '/api/hackatime/callback';

export function newOAuthNonce(): string {
  return randomBytes(32).toString('base64url');
}

// Same domain rule as the session cookie (AuthController.cookieDomain), so
// the nonce reaches the callback in every setup where login already works.
function nonceCookieDomain(): string | undefined {
  return (
    process.env.COOKIE_DOMAIN ||
    (process.env.NODE_ENV === 'production' ? undefined : 'localhost')
  );
}

export function setOAuthNonceCookie(
  res: Response,
  name: string,
  path: string,
  nonce: string,
) {
  res.cookie(name, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path,
    domain: nonceCookieDomain(),
    maxAge: NONCE_TTL_MS,
  });
}

/** Reads the nonce cookie and clears it so it can't be reused. */
export function takeOAuthNonceCookie(
  req: Request,
  res: Response,
  name: string,
  path: string,
): string | undefined {
  const value: unknown = req.cookies?.[name];
  res.clearCookie(name, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path,
    domain: nonceCookieDomain(),
  });
  return typeof value === 'string' ? value : undefined;
}

/** Constant-time string compare; false on any length or type mismatch. */
export function safeEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
