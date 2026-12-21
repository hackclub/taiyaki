import { dailyPostText } from '../question-of-the-day/daily-post';
import { escapeMrkdwn } from './mrkdwn';

describe('escapeMrkdwn', () => {
  it('turns pings and links into plain text', () => {
    expect(escapeMrkdwn('<!channel> & <https://evil.example|hi>')).toBe(
      '&lt;!channel&gt; &amp; &lt;https://evil.example|hi&gt;',
    );
  });

  it("still covers the daily post's song", () => {
    const text = dailyPostText({
      friends: null,
      song: { title: 'A|B <3', artist: 'Q & A', link: 'https://s.example/1' },
      question: null,
    });
    expect(text).toContain('<https://s.example/1|A¦B &lt;3>');
    expect(text).toContain('*Q &amp; A*');
  });
});
