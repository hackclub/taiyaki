import { tierByKey } from './crew-rules';
import {
  checkinText,
  departureText,
  madeItText,
  missedText,
  nudgeText,
  removedDmText,
  unformedText,
  welcomeText,
  type CheckinMember,
} from './crew-messages';

const hard = tierByKey('hard');
const easy = tierByKey('easy');

const member = (over: Partial<CheckinMember>): CheckinMember => ({
  slackId: 'U1',
  status: 'in_progress',
  trackedHours: 40,
  shippedHours: 10,
  daysCodedThisWeek: 3,
  weekHours: 12,
  ...over,
});

const checkin = (now: string, members: CheckinMember[], tier = easy) =>
  checkinText({
    crewName: 'Toasty Guppies',
    tier,
    now: new Date(now),
    flameStreak: 2,
    members,
  });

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
    const departure = {
      ...base,
      name: raw,
      remaining: 2,
      canInvite: true,
      madeIt: false,
    };
    const texts = [
      welcomeText({ ...base, slackIds: ['U1', 'U2'] }),
      welcomeText({ ...base, slackIds: ['U1', 'U2'], joinedSlackId: 'U2' }),
      departureText({ ...departure, removed: false }),
      departureText({ ...departure, removed: true }),
      checkinText({
        ...base,
        now: new Date('2026-12-21T15:00:00Z'),
        flameStreak: 0,
        members: [member({})],
      }),
      removedDmText(raw, true),
      nudgeText(raw),
      madeItText(raw, hard),
      missedText(raw, hard, 2),
      unformedText(raw, hard),
    ];
    for (const text of texts) {
      expect(text).not.toContain(raw);
      expect(text).toContain(shown);
    }
    // the crew's name and the person's
    expect(texts[2]).toContain(`${shown} left *${shown}*`);
    expect(texts[3]).toContain(`${shown} was removed from *${shown}*`);
    // real mentions still work
    expect(texts[0]).toContain('<@U1>, <@U2>');
  });

  it('asks for the ticket by the date, and to ship early', () => {
    const text = welcomeText({
      crewName: 'Toasty Guppies',
      tier: hard,
      slackIds: ['U1', 'U2'],
    });
    expect(text).toContain('everyone buys their Taiyaki Ticket');
    expect(text).toContain('Tue, Jan 5');
    expect(text).toContain('5-hour discount');
    expect(text).toContain('2-hour fine');
    expect(text).toContain('only leave in your first 24 hours');
    expect(text).toContain('ship a few days early');
  });

  it('says the discount is given by hand', () => {
    expect(madeItText('Toasty Guppies', easy)).toContain(
      'An organizer gives it to each of you by hand',
    );
  });

  it('says why a crew missed, and what it costs them', () => {
    const missed = missedText('Toasty Guppies', easy, 2);
    expect(missed).toContain(
      'Not everyone had their Taiyaki Ticket by Thu, Jan 14',
    );
    expect(missed).toContain('each of you gets a *2-hour fine*');
    expect(missed).toContain('by hand');
    // the one left may well have a ticket
    const alone = missedText('Toasty Guppies', easy, 1);
    expect(alone).toContain('only one of you left');
    expect(alone).toContain('no fine');
  });

  it('tells someone removed about the fine only if they get it', () => {
    expect(removedDmText('Toasty Guppies', true)).toContain('2-hour fine');
    expect(removedDmText('Toasty Guppies', false)).not.toContain('fine');
  });

  it('tells each member what is left for them', () => {
    const text = checkin('2027-01-04T15:00:00Z', [
      member({ slackId: 'U1', status: 'has_ticket' }),
      member({ slackId: 'U2', status: 'approved', shippedHours: 80 }),
      member({ slackId: 'U3', status: 'awaiting_review', shippedHours: 80 }),
    ]);
    expect(text).toContain('<@U1>: has their ticket!');
    expect(text).toMatch(/<@U2>.*now buy your ticket by Thu, Jan 14/);
    expect(text).toMatch(/<@U3>.*waiting on review/);
    // nobody has anything left to ship
    expect(text).not.toContain('ship a few days early');
  });

  it('gives a weekly pace, but only with a week or more to go', () => {
    expect(checkin('2027-01-04T15:00:00Z', [member({})])).toMatch(
      /needs ~\d.*h a week/,
    );
    const lastWeek = checkin('2027-01-04T15:00:00Z', [member({})], hard);
    expect(lastWeek).toContain('35h to go');
    expect(lastWeek).not.toContain('a week');
  });

  it("doesn't tell someone left alone that they can still make it", () => {
    const text = departureText({
      crewName: 'Toasty Guppies',
      tier: hard,
      name: 'Koi',
      removed: false,
      remaining: 1,
      canInvite: false,
      madeIt: false,
    });
    expect(text).toContain("can't get the discount any more");
    expect(text).toContain('no fine for you');
  });
});
