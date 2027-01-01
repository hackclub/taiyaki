/**
 * Jam results, ranked by a Bayesian average so an entry with two 5-star votes
 * doesn't beat one with forty 4.6s. Each entry's mean is pulled towards the
 * mean of every vote (C) by m imaginary votes:
 *
 *   score = (v / (v + m)) · R + (m / (v + m)) · C
 *
 * where R is the entry's own mean and v its vote count. m is the median vote
 * count across entries (at least 1), so the pull scales with how much people
 * actually voted. See docs/game-jam.md.
 */

export const JAM_CATEGORIES = ['fun', 'art', 'theme'] as const;
export type JamCategory = (typeof JAM_CATEGORIES)[number];

export type JamVoteStars = Record<JamCategory, number>;

export type CategoryResult = {
  /** Plain mean of the votes; null with no votes. */
  average: number | null;
  /** Bayesian average; with no votes it's the overall mean C. */
  score: number;
};

export type EntryResult<T> = {
  entry: T;
  votes: number;
  overall: CategoryResult;
  fun: CategoryResult;
  art: CategoryResult;
  theme: CategoryResult;
  /** 1 is best, by overall score; ties share a rank. */
  rank: number;
};

/** A vote's overall rating: the mean of its three categories. */
export function overallStars(v: JamVoteStars): number {
  return (v.fun + v.art + v.theme) / 3;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Ranks entries by their overall Bayesian score (votes, then entry order,
 * break ties for display; equal scores share a rank).
 */
export function rankEntries<T>(
  entries: { entry: T; votes: JamVoteStars[] }[],
): { results: EntryResult<T>[]; priorWeight: number; globalMean: number } {
  const all = entries.flatMap((e) => e.votes);
  const m = Math.max(1, median(entries.map((e) => e.votes.length)));
  const pick = (v: JamVoteStars, c: JamCategory | 'overall') =>
    c === 'overall' ? overallStars(v) : v[c];
  // with no votes at all there's nothing to pull towards; 3 is the middle
  const globalMean = (c: JamCategory | 'overall') =>
    mean(all.map((v) => pick(v, c))) ?? 3;

  const C = {
    overall: globalMean('overall'),
    fun: globalMean('fun'),
    art: globalMean('art'),
    theme: globalMean('theme'),
  };

  const result = (votes: JamVoteStars[], c: JamCategory | 'overall') => {
    const R = mean(votes.map((v) => pick(v, c)));
    const n = votes.length;
    const score = R === null ? C[c] : (n / (n + m)) * R + (m / (n + m)) * C[c];
    return {
      average: R === null ? null : round(R),
      score: round(score),
    };
  };

  const unranked = entries.map((e, i) => ({
    order: i,
    entry: e.entry,
    votes: e.votes.length,
    overall: result(e.votes, 'overall'),
    fun: result(e.votes, 'fun'),
    art: result(e.votes, 'art'),
    theme: result(e.votes, 'theme'),
  }));
  unranked.sort(
    (a, b) =>
      b.overall.score - a.overall.score ||
      b.votes - a.votes ||
      a.order - b.order,
  );

  let rank = 0;
  let prev: number | null = null;
  const results = unranked.map((r, i): EntryResult<T> => {
    if (prev === null || r.overall.score !== prev) rank = i + 1;
    prev = r.overall.score;
    return {
      entry: r.entry,
      votes: r.votes,
      overall: r.overall,
      fun: r.fun,
      art: r.art,
      theme: r.theme,
      rank,
    };
  });

  return { results, priorWeight: m, globalMean: round(C.overall) };
}
