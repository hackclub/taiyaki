import { normalizeLink, sameGame } from './links';

describe('normalizeLink', () => {
  it('ignores scheme, www, case, trailing slash, query, hash and .git', () => {
    const forms = [
      'https://github.com/hana/mochi-dash',
      'http://www.GitHub.com/Hana/Mochi-Dash/',
      'github.com/hana/mochi-dash.git',
      'https://github.com/hana/mochi-dash?tab=readme#top',
    ];
    expect(new Set(forms.map(normalizeLink))).toEqual(
      new Set(['github.com/hana/mochi-dash']),
    );
  });

  it('keeps different paths and hosts apart', () => {
    expect(normalizeLink('https://hana.itch.io/mochi-dash')).not.toBe(
      normalizeLink('https://leo.itch.io/mochi-dash'),
    );
  });

  it('returns null for blank links', () => {
    expect(normalizeLink('')).toBeNull();
    expect(normalizeLink(null)).toBeNull();
    expect(normalizeLink('   ')).toBeNull();
  });
});

describe('sameGame', () => {
  const game = {
    repoUrl: 'https://github.com/hana/mochi-dash',
    playableUrl: 'https://hana.itch.io/mochi-dash',
  };

  it('needs both links to match', () => {
    expect(
      sameGame(game, {
        repoUrl: 'github.com/hana/mochi-dash.git',
        playableUrl: 'HANA.itch.io/mochi-dash/',
      }),
    ).toBe(true);
    expect(
      sameGame(game, { ...game, playableUrl: 'https://hana.itch.io/other' }),
    ).toBe(false);
    expect(
      sameGame(game, { ...game, repoUrl: 'https://github.com/leo/mochi-dash' }),
    ).toBe(false);
  });

  it('never matches when a link is missing', () => {
    expect(
      sameGame({ ...game, repoUrl: null }, { ...game, repoUrl: null }),
    ).toBe(false);
  });
});
