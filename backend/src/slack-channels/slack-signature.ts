import { RawBodyRequest, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Checks Slack's request signature (v0 HMAC of the raw body with
 * SLACK_SIGNING_SECRET) and rejects anything older than five minutes. Throws
 * 401 on any mismatch. Shared by the interactivity and events endpoints.
 */
export function verifySlackSignature(req: RawBodyRequest<Request>): void {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    throw new UnauthorizedException('Slack signing secret not configured');
  }

  const timestamp = req.header('x-slack-request-timestamp');
  const signature = req.header('x-slack-signature');
  const rawBody = req.rawBody?.toString('utf8');

  if (!timestamp || !signature || !rawBody) {
    throw new UnauthorizedException('Missing Slack signature headers');
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 60 * 5) {
    throw new UnauthorizedException('Slack request timestamp out of range');
  }

  const base = `v0:${timestamp}:${rawBody}`;
  const expected =
    'v0=' + createHmac('sha256', signingSecret).update(base).digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new UnauthorizedException('Invalid Slack signature');
  }
}
