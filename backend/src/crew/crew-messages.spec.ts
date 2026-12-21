import { tierByKey } from './crew-rules';
import {
  checkinText,
  departureText,
  madeItText,
  missedText,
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
  it('asks for the ticket by the date, and to ship early', () => {
    const text = welcomeText({
      crewName: 'Toasty Guppies',
      tier: hard,
      slackIds: ['U1', 'U2'],
    });
    expect(text).toContain('everyone buys their Taiyaki Ticket');
    expect(text).toContain('Thu, Dec 31');
    expect(text).toContain('5-hour discount');
    expect(text).toContain('ship a few days early');
  });

  it('says the discount is given by hand', () => {
    expect(madeItText('Toasty Guppies', easy)).toContain(
      'An organizer gives it to each of you by hand',
    );
  });

  it('says why a crew missed', () => {
    expect(missedText('Toasty Guppies', easy, 2)).toContain(
      'Not everyone had their Taiyaki Ticket by Wed, Jan 20',
    );
    // the one left may well have a ticket
    expect(missedText('Toasty Guppies', easy, 1)).toContain(
      'only one of you left',
    );
  });

  it('tells each member what is left for them', () => {
    const text = checkin('2027-01-04T15:00:00Z', [
      member({ slackId: 'U1', status: 'has_ticket' }),
      member({ slackId: 'U2', status: 'approved', shippedHours: 80 }),
      member({ slackId: 'U3', status: 'awaiting_review', shippedHours: 80 }),
    ]);
    expect(text).toContain('<@U1>: has their ticket!');
    expect(text).toMatch(/<@U2>.*now buy your ticket by Wed, Jan 20/);
    expect(text).toMatch(/<@U3>.*waiting on review/);
    // nobody has anything left to ship
    expect(text).not.toContain('ship a few days early');
  });

  it('gives a weekly pace, but only with a week or more to go', () => {
    expect(checkin('2027-01-04T15:00:00Z', [member({})])).toMatch(
      /needs ~\d.*h a week/,
    );
    const lastWeek = checkin('2026-12-28T15:00:00Z', [member({})], hard);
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
  });
});
