import { rankEntries, overallStars } from './leaderboard';

const v = (fun: number, art: number, theme: number) => ({ fun, art, theme });

describe('jam leaderboard', () => {
  it('averages the three categories for a vote', () => {
    expect(overallStars(v(5, 4, 3))).toBe(4);
  });

  it('pulls entries with few votes towards the overall mean', () => {
    const { results } = rankEntries([
      { entry: 'two fives', votes: [v(5, 5, 5), v(5, 5, 5)] },
      {
        entry: 'many good votes',
        votes: Array.from({ length: 20 }, () => v(5, 5, 4)),
      },
      {
        entry: 'many low votes',
        votes: Array.from({ length: 20 }, () => v(2, 2, 2)),
      },
    ]);
    expect(results.map((r) => r.entry)).toEqual([
      'many good votes',
      'two fives',
      'many low votes',
    ]);
    expect(results[0].rank).toBe(1);
  });

  it('gives entries with no votes the overall mean and shares tied ranks', () => {
    const { results, globalMean } = rankEntries([
      { entry: 'a', votes: [] },
      { entry: 'b', votes: [] },
    ]);
    expect(globalMean).toBe(3);
    expect(results.map((r) => r.rank)).toEqual([1, 1]);
    expect(results[0].overall.average).toBeNull();
  });
});
