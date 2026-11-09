import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * The backend sits behind Cloudflare → ingress → gateway, so `req.ip` is the
 * gateway pod for every request and the default tracker would put the whole
 * site in one bucket. Track signed-in users by account (AuthGuard runs first
 * and sets `req.user`), everyone else by the client IP Cloudflare reports.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const request = req as Request;
    const userId = request.user?.userId;
    return Promise.resolve(
      userId ? `user:${userId}` : `ip:${clientIp(request)}`,
    );
  }
}

export function clientIp(req: Request): string {
  // Cloudflare overwrites this header, so clients can't forge it on the
  // proxied hostname.
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf) return cf;
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff) return xff.split(',')[0].trim();
  return req.ip ?? 'unknown';
}
