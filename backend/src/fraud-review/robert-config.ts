/**
 * Robert is Telescreen's YSWS review desk (the successor to Joe). Fraud review
 * is on when an event API key is set. The key belongs to one event, so no
 * event id is needed. Plain functions rather than a provider so
 * SubmissionApprovalService can read them without a circular injection.
 */
export const ROBERT_DEFAULT_BASE_URL = 'https://telescreen.hackclub.com';

/**
 * The API behaviour we ask for, sent as `Robert-Version` on every request.
 * It becomes the default on December 29, 2026 (the header is ignored after
 * that), so sending it keeps us on one format before and after the switch.
 */
export const ROBERT_API_VERSION = '2026-12-29';

export function robertApiKey(): string {
  return process.env.ROBERT_API_KEY?.trim() ?? '';
}

export function robertBaseUrl(): string {
  const configured = process.env.ROBERT_API_BASE_URL?.trim();
  return (configured || ROBERT_DEFAULT_BASE_URL).replace(/\/+$/, '');
}

export function isFraudReviewConfigured(): boolean {
  return robertApiKey() !== '';
}
