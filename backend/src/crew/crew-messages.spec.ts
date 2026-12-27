import { tierByKey } from './crew-rules';
import { welcomeText } from './crew-messages';

const hard = tierByKey('hard');

describe('crew messages', () => {
  // People choose crew names and their own names, and the Fih is a real user:
  // a raw one could ping a channel or hide a link behind other words.
  it.each([
    ['<!channel>', '&lt;!channel&gt;'],
    ['<https://evil.example|Win>', '&lt;https://evil.example|Win&gt;'],
    ['<@U9> & co', '&lt;@U9&gt; &amp; co'],
    ['a* _b_ ~c~ `d`', 'a∗ ˍbˍ ∼c∼ ˋdˋ'],
  ])('posts the name %s as plain text everywhere', (raw, shown) => {
    const base = { crewName: raw, tier: hard };
    const texts = [
      welcomeText({ ...base, slackIds: ['U1', 'U2'] }),
      welcomeText({
        ...base,
        slackIds: ['U1', 'U2', 'U3'],
        joinedSlackId: 'U3',
      }),
    ];
    for (const text of texts) {
      expect(text).not.toContain(raw);
      expect(text).toContain(`*${shown}*`);
    }
    // real mentions still work
    expect(texts[0]).toContain('<@U1>, <@U2>');
    expect(texts[1]).toContain('<@U3> just joined');
  });

  it('welcomes a crew with the ticket, the date and the discount', () => {
    const text = welcomeText({
      crewName: 'Toasty Guppies',
      tier: hard,
      slackIds: ['U1', 'U2'],
    });
    expect(text).toContain('*hard mode*');
    expect(text).toContain('everyone buys their taiyaki ticket');
    expect(text).toContain('tue, jan 5');
    expect(text).toContain('*5 hours off*');
    expect(text).toContain('LOCK IN GUYS!!');
  });
});
