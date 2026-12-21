/**
 * Taiyaki's Jam to Japan, in Eastern time (EST, UTC−5 in December). The
 * frontend's countdown (TIMELINE in JamInfo.svelte) uses the same instants; keep
 * them in step. See docs/game-jam.md.
 *
 * - Projects created from JAM_START until SUBMISSIONS_CLOSE can be entered.
 * - Entries can be made or withdrawn until SUBMISSIONS_CLOSE.
 * - Voting runs from SUBMISSIONS_CLOSE until VOTING_END, so every game is
 *   rated in its finished state.
 */
export const JAM_START = new Date('2026-12-13T12:00:00-05:00');
export const SUBMISSIONS_CLOSE = new Date('2026-12-20T12:00:00-05:00');
export const VOTING_END = new Date('2026-12-21T21:00:00-05:00');
export const CLOSING_CEREMONIES = new Date('2026-12-21T23:59:00-05:00');

export type JamPhase = 'before' | 'submissions' | 'voting' | 'closed';

const PHASES: JamPhase[] = ['before', 'submissions', 'voting', 'closed'];

/**
 * Local testing only: JAM_DEV_PHASE=submissions (or voting, closed, before)
 * pins the phase and lets any project be entered, whatever its creation
 * date. Ignored when NODE_ENV is production.
 */
export function jamDevPhase(): JamPhase | null {
  if (process.env.NODE_ENV === 'production') return null;
  const phase = process.env.JAM_DEV_PHASE as JamPhase;
  return PHASES.includes(phase) ? phase : null;
}

export function jamPhase(now = new Date()): JamPhase {
  const dev = jamDevPhase();
  if (dev) return dev;
  if (now < JAM_START) return 'before';
  if (now < SUBMISSIONS_CLOSE) return 'submissions';
  if (now < VOTING_END) return 'voting';
  return 'closed';
}

/** Whether a project's creation time falls inside the jam. */
export function createdDuringJam(createdAt: Date): boolean {
  if (jamDevPhase()) return true;
  return createdAt >= JAM_START && createdAt < SUBMISSIONS_CLOSE;
}
