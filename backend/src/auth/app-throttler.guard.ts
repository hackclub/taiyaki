import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * The backend sits behind Cloudflare → ingress → gateway, so `req.ip` is the
 * gateway pod for every request and the default tracker would put the whole
 * site in one bucket. Track signed-in users by account (AuthGuard runs first
 * and sets `req.user`), everyone else by the client IP the gateway resolved.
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

/**
 * The gateway is the only hop that reliably knows the public hostname, so it
 * decides which address to believe (CF-Connecting-IP on the Cloudflare-fronted
 * apex, last X-Forwarded-For hop elsewhere — see gateway/src/client-ip.ts)
 * and forwards it as X-Client-IP, overwriting anything the client sent.
 *
 * Without the gateway in front (a direct hit on the backend's own
 * *.k.hackclub.dev host, or local dev against :3002) that header is
 * client-supplied, so the backend host has to stay behind Orchard's
 * protection. We deliberately don't fall back to CF-Connecting-IP or
 * X-Forwarded-For here: both are forgeable in that position.
 */
export function clientIp(req: Request): string {
  const fromGateway = req.headers['x-client-ip'];
  if (typeof fromGateway === 'string' && fromGateway.trim()) {
    return fromGateway.trim();
  }
  return req.ip ?? 'unknown';
}
