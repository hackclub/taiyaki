/**
 * Name of this program on Manifest (YSWS_NAME, default "taiyaki"). Manifest
 * submissions under this name are our own records (we draft one per project),
 * so cross-YSWS checks ignore them.
 */
export function ownYswsName(): string {
  return (process.env.YSWS_NAME || 'taiyaki').trim().toLowerCase();
}

/** True if a Manifest submission's yswsName is this program. */
export function isOwnYsws(name?: string | null): boolean {
  return (name ?? '').trim().toLowerCase() === ownYswsName();
}
