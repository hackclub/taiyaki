import { parsePlaylistId, tracksFromEmbedHtml } from './spotify-playlist';

const ID = '37i9dQZF1DXcBWIGoYBM5M';

describe('parsePlaylistId', () => {
  it.each([
    ID,
    `spotify:playlist:${ID}`,
    `https://open.spotify.com/playlist/${ID}`,
    `https://open.spotify.com/playlist/${ID}?si=abc123`,
    `https://open.spotify.com/intl-ja/playlist/${ID}`,
    `  https://open.spotify.com/playlist/${ID}  `,
  ])('reads %s', (raw) => {
    expect(parsePlaylistId(raw)).toBe(ID);
  });

  it.each([
    undefined,
    '',
    'https://open.spotify.com/album/4cOdK2wGLETKBW3PvgPWqT',
    `https://evil.example/playlist/${ID}`,
    'https://open.spotify.com/playlist/short',
  ])('rejects %s', (raw) => {
    expect(parsePlaylistId(raw)).toBeNull();
  });
});

function embedPage(trackList: unknown) {
  const data = {
    props: { pageProps: { state: { data: { entity: { trackList } } } } },
  };
  return `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
}

describe('tracksFromEmbedHtml', () => {
  it('reads tracks in order and skips episodes and junk', () => {
    const html = embedPage([
      {
        uri: 'spotify:track:3h5T5JypYU7huFiVYhv1dr',
        title: 'BbY WOW',
        subtitle: 'KAROL G, Judeline',
      },
      {
        uri: 'spotify:episode:3h5T5JypYU7huFiVYhv1dr',
        title: 'A podcast',
        subtitle: 'Someone',
      },
      {
        uri: 'spotify:track:2sFepQNyl1WjpROruP8bJ0',
        title: 'Housewife',
        subtitle: '',
      },
      { uri: 'spotify:track:bad', title: 'Broken' },
      null,
    ]);
    expect(tracksFromEmbedHtml(html)).toEqual([
      {
        id: '3h5T5JypYU7huFiVYhv1dr',
        title: 'BbY WOW',
        artist: 'KAROL G, Judeline',
      },
      { id: '2sFepQNyl1WjpROruP8bJ0', title: 'Housewife', artist: null },
    ]);
  });

  it('returns nothing for a page without the data', () => {
    expect(tracksFromEmbedHtml('<html>nope</html>')).toEqual([]);
    expect(
      tracksFromEmbedHtml('<script id="__NEXT_DATA__">{not json</script>'),
    ).toEqual([]);
    expect(tracksFromEmbedHtml(embedPage('nope'))).toEqual([]);
  });
});
