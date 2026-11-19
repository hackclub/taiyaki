import { parseSongLink, todayInNewYork } from './song-link';

describe('parseSongLink', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['  https://youtu.be/dQw4w9WgXcQ  ', 'dQw4w9WgXcQ'],
  ])('reads YouTube link %s', (link, id) => {
    expect(parseSongLink(link)).toEqual({ provider: 'youtube', id });
  });

  it.each([
    'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=123abc',
    'https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT',
  ])('reads Spotify link %s', (link) => {
    expect(parseSongLink(link)).toEqual({
      provider: 'spotify',
      id: '4cOdK2wGLETKBW3PvgPWqT',
    });
  });

  it.each([
    'not a url',
    'https://open.spotify.com/album/4cOdK2wGLETKBW3PvgPWqT',
    'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?v=short',
    'https://evil.example.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
  ])('rejects %s', (link) => {
    expect(parseSongLink(link)).toBeNull();
  });
});

describe('todayInNewYork', () => {
  it('uses the New York date, not UTC', () => {
    // 03:00 UTC on Nov 14 is still Nov 13 in New York.
    expect(todayInNewYork(new Date('2026-11-14T03:00:00Z'))).toBe('2026-11-13');
    expect(todayInNewYork(new Date('2026-11-14T06:00:00Z'))).toBe('2026-11-14');
  });
});
