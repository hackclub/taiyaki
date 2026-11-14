import { parseSongLink, pickSong, todayInNewYork } from './song-link';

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

describe('pickSong', () => {
  const song = (date: string, createdTime = '2026-01-01T00:00:00Z') => ({
    date,
    createdTime,
  });

  it("picks today's song", () => {
    const songs = [song('2026-11-12'), song('2026-11-13'), song('2026-11-14')];
    expect(pickSong(songs, '2026-11-13')).toBe(songs[1]);
  });

  it('falls back to the most recent earlier song', () => {
    const songs = [song('2026-11-01'), song('2026-11-10'), song('2026-11-20')];
    expect(pickSong(songs, '2026-11-13')).toBe(songs[1]);
  });

  it('never shows a future song', () => {
    expect(pickSong([song('2026-11-14')], '2026-11-13')).toBeNull();
  });

  it('takes the newest row when two share a date', () => {
    const older = song('2026-11-13', '2026-11-01T00:00:00Z');
    const newer = song('2026-11-13', '2026-11-02T00:00:00Z');
    expect(pickSong([newer, older], '2026-11-13')).toBe(newer);
    expect(pickSong([older, newer], '2026-11-13')).toBe(newer);
  });
});
