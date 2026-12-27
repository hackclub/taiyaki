import {
  CREW_FINE_HOURS,
  CREW_TICKET_ITEM_ID,
  CREW_TIERS,
  addDaysYmd,
  boughtInTime,
  canLeave,
  crewStatus,
  flameStreak,
  isOngoing,
  isSignupOpen,
  leaveBy,
  litOn,
  memberStatus,
  owesFine,
  randomInviteCode,
  ticketCounts,
  ticketItemId,
  tierByKey,
  type CrewMemberStatus,
  type CrewStatus,
  type CrewStay,
  type FlameMember,
} from './crew-rules';

// Everyone buys by the end of Jan 5 in New York; signup closes Jan 2.
const hard = tierByKey('hard');

describe('crew tiers', () => {
  // The dates and discounts are promises to players, so they're spelled out.
  it.each([
    ['easy', 'Easy', 2, '2027-01-15T04:59:59.999Z', '2027-01-12T04:59:59.999Z'],
    [
      'medium',
      'Medium',
      3,
      '2027-01-11T04:59:59.999Z',
      '2027-01-08T04:59:59.999Z',
    ],
    ['hard', 'Hard', 5, '2027-01-06T04:59:59.999Z', '2027-01-03T04:59:59.999Z'],
  ])(
    '%s has its discount, its date and its signup, ending at midnight in New York',
    (key, name, discountHours, deadline, signupClosesAt) => {
      const tier = tierByKey(key);
      expect(tier.name).toBe(name);
      expect(tier.discountHours).toBe(discountHours);
      expect(tier.deadline.toISOString()).toBe(deadline);
      expect(tier.signupClosesAt.toISOString()).toBe(signupClosesAt);
    },
  );

  it('lists them easy, medium, hard', () => {
    expect(CREW_TIERS.map((t) => t.key)).toEqual(['easy', 'medium', 'hard']);
  });

  it('is open up to the last millisecond of the closing day', () => {
    expect(isSignupOpen(hard, new Date('2027-01-03T04:59:59.999Z'))).toBe(true);
    expect(isSignupOpen(hard, new Date('2027-01-03T05:00:00.000Z'))).toBe(
      false,
    );
  });
});

describe('ticketItemId', () => {
  const real = process.env.CREW_TICKET_ITEM_ID;
  afterEach(() => {
    if (real === undefined) delete process.env.CREW_TICKET_ITEM_ID;
    else process.env.CREW_TICKET_ITEM_ID = real;
  });

  it('is the production ticket unless the environment says otherwise', () => {
    delete process.env.CREW_TICKET_ITEM_ID;
    expect(ticketItemId()).toBe(CREW_TICKET_ITEM_ID);
    process.env.CREW_TICKET_ITEM_ID = '7';
    expect(ticketItemId()).toBe(7);
  });

  it('ignores a blank or broken override', () => {
    for (const bad of ['', 'ticket', '-1', '1.5']) {
      process.env.CREW_TICKET_ITEM_ID = bad;
      expect(ticketItemId()).toBe(CREW_TICKET_ITEM_ID);
    }
  });
});

describe('boughtInTime', () => {
  it('counts a ticket up to the last millisecond of the date', () => {
    expect(boughtInTime(hard, new Date('2026-12-27T12:00:00Z'))).toBe(true);
    expect(boughtInTime(hard, hard.deadline)).toBe(true);
  });

  it("doesn't count one bought a second late", () => {
    const late = new Date(hard.deadline.getTime() + 1000);
    expect(boughtInTime(hard, late)).toBe(false);
  });

  it("doesn't count no ticket", () => {
    expect(boughtInTime(hard, null)).toBe(false);
  });
});

describe('ticketCounts', () => {
  const given = new Date('2027-01-01T12:00:00Z');
  const late = new Date(hard.deadline.getTime() + 1000);

  it('needs a ticket bought in time until the discount is marked given', () => {
    expect(ticketCounts(hard, hard.deadline, null)).toBe(true);
    expect(ticketCounts(hard, late, null)).toBe(false);
    expect(ticketCounts(hard, null, null)).toBe(false);
  });

  it('counts after that, even refunded or bought again late', () => {
    expect(ticketCounts(hard, null, given)).toBe(true);
    expect(ticketCounts(hard, late, given)).toBe(true);
  });
});

describe('memberStatus', () => {
  const status = (
    ticketInTime: boolean,
    pastDeadline: boolean,
    shipped: number,
    approved: number,
    pending: boolean,
  ) =>
    memberStatus({
      ticketInTime,
      pastDeadline,
      hours: { shipped, approved, pending },
    });

  it('has a ticket whatever the hours or date say', () => {
    expect(status(true, false, 80, 75, false)).toBe('has_ticket');
    expect(status(true, true, 0, 0, false)).toBe('has_ticket');
  });

  it('is approved once 75 hours are, before they buy', () => {
    expect(status(false, false, 80, 75, true)).toBe('approved');
  });

  it('waits on review when enough is shipped but not yet approved', () => {
    expect(status(false, false, 76, 40, true)).toBe('awaiting_review');
  });

  it('is in progress until enough is shipped', () => {
    expect(status(false, false, 20, 0, true)).toBe('in_progress');
    expect(status(false, false, 74.9, 74.9, false)).toBe('in_progress');
  });

  it('is missed after the date without a ticket, even with 75 approved', () => {
    expect(status(false, true, 20, 0, true)).toBe('missed');
    expect(status(false, true, 76, 40, true)).toBe('missed');
    expect(status(false, true, 80, 80, false)).toBe('missed');
  });
});

describe('crewStatus', () => {
  const signupOpen = new Date('2026-12-27T12:00:00Z');
  const signupClosed = new Date('2027-01-04T12:00:00Z');
  const afterDate = new Date('2027-01-07T12:00:00Z');

  const status = (
    now: Date,
    memberStatuses: CrewMemberStatus[],
    formed = true,
  ) => crewStatus({ tier: hard, formed, now, memberStatuses });

  it('is forming until it has two members, and unformed if it never does', () => {
    expect(status(signupOpen, ['in_progress'], false)).toBe('forming');
    expect(status(signupOpen, ['has_ticket'], false)).toBe('forming');
    expect(status(signupClosed, ['in_progress'], false)).toBe('unformed');
    expect(status(afterDate, ['has_ticket'], false)).toBe('unformed');
  });

  it('is active until the date while anyone needs a ticket', () => {
    expect(status(signupOpen, ['has_ticket', 'in_progress'])).toBe('active');
    expect(status(signupClosed, ['has_ticket', 'approved'])).toBe('active');
    expect(status(signupClosed, ['has_ticket', 'awaiting_review'])).toBe(
      'active',
    );
  });

  it('made it as soon as everyone has a ticket, before the date too', () => {
    expect(status(signupOpen, ['has_ticket', 'has_ticket'])).toBe('made_it');
    expect(status(signupClosed, ['has_ticket', 'has_ticket'])).toBe('made_it');
    expect(status(afterDate, ['has_ticket', 'has_ticket', 'has_ticket'])).toBe(
      'made_it',
    );
  });

  it('is missed after the date if one person had no ticket', () => {
    expect(status(afterDate, ['has_ticket', 'has_ticket', 'missed'])).toBe(
      'missed',
    );
  });

  it("doesn't make it with one person left, even with a ticket", () => {
    expect(status(signupClosed, ['has_ticket'])).toBe('active');
    expect(status(afterDate, ['has_ticket'])).toBe('missed');
    expect(status(afterDate, [])).toBe('missed');
  });
});

describe('canLeave', () => {
  const joinedAt = new Date('2026-12-27T12:00:00Z');
  const can = (size: number, now: string) =>
    canLeave({ joinedAt, size, now: new Date(now) });

  // a promise to players, like the discounts
  it('is your first 24 hours in the crew', () => {
    expect(leaveBy(joinedAt).toISOString()).toBe('2026-12-28T12:00:00.000Z');
    for (const size of [2, 3]) {
      expect(can(size, '2026-12-27T12:00:00Z')).toBe(true);
      expect(can(size, '2026-12-28T12:00:00Z')).toBe(true);
      expect(can(size, '2026-12-28T12:00:01Z')).toBe(false);
    }
  });

  it('is any time for someone on their own', () => {
    expect(can(1, '2027-01-04T12:00:00Z')).toBe(true);
  });
});

describe('owesFine', () => {
  const stay = (
    leftAt: string | null = null,
    leftReason: string | null = leftAt && 'left',
  ): CrewStay => ({
    joinedAt: new Date('2026-12-27T12:00:00Z'),
    leftAt: leftAt ? new Date(leftAt) : null,
    leftReason,
  });
  const owes = (status: CrewStatus, me: CrewStay, ...others: CrewStay[]) =>
    owesFine({ tier: hard, status, stay: me, others });
  const signupOpen = '2027-01-02T12:00:00Z';
  const signupClosed = '2027-01-04T12:00:00Z';
  const afterDate = '2027-01-06T12:00:00Z';

  // a promise to players, like the discounts
  it('is 2 hours', () => {
    expect(CREW_FINE_HOURS).toBe(2);
  });

  it('is owed by everyone in a crew that missed, and nobody else', () => {
    expect(owes('missed', stay(), stay())).toBe(true);
    for (const status of ['forming', 'unformed', 'active', 'made_it'] as const)
      expect(owes(status, stay(), stay())).toBe(false);
  });

  it('is never owed by someone who left', () => {
    expect(owes('missed', stay(signupOpen), stay())).toBe(false);
    expect(owes('missed', stay(signupClosed), stay())).toBe(false);
  });

  it("isn't escaped by being removed once signup has closed", () => {
    const removed = (at: string) => stay(at, 'removed');
    expect(owes('missed', removed(signupOpen), stay())).toBe(false);
    expect(owes('missed', removed('2027-01-03T04:59:59.999Z'), stay())).toBe(
      false,
    );
    expect(owes('active', removed('2027-01-03T05:00:00Z'), stay())).toBe(true);
    // however the others do
    expect(owes('made_it', removed(signupClosed), stay())).toBe(true);
  });

  it('lets off whoever is the last one left', () => {
    expect(owes('missed', stay(), stay(signupClosed))).toBe(false);
    // their crewmate was removed, and still owes it
    const removed = stay(signupClosed, 'removed');
    expect(owes('missed', stay(), removed)).toBe(false);
    expect(owes('missed', removed, stay())).toBe(true);
  });

  it('lets off someone an organizer took out, but not their crewmates', () => {
    expect(owes('missed', stay(afterDate, 'admin'), stay())).toBe(false);
    expect(owes('missed', stay(), stay(afterDate, 'admin'))).toBe(true);
  });
});

describe('isOngoing', () => {
  it('runs to the date once formed', () => {
    expect(isOngoing(hard, true, hard.deadline)).toBe(true);
    expect(isOngoing(hard, true, new Date('2027-01-06T05:00:00Z'))).toBe(false);
  });

  it('ends when signup closes if it never formed', () => {
    expect(isOngoing(hard, false, hard.signupClosesAt)).toBe(true);
    expect(isOngoing(hard, false, new Date('2027-01-03T05:00:00Z'))).toBe(
      false,
    );
  });
});

describe('the crew flame', () => {
  const member = (
    joinedYmd: string,
    days: string[],
    ticketYmd: string | null = null,
  ): FlameMember => ({ joinedYmd, days: new Set(days), ticketYmd });

  it('needs everyone in the crew that day', () => {
    const crew = [
      member('2026-12-01', ['2026-12-02', '2026-12-03']),
      member('2026-12-01', ['2026-12-03']),
    ];
    expect(litOn(crew, '2026-12-02')).toBe(false);
    expect(litOn(crew, '2026-12-03')).toBe(true);
  });

  it("doesn't need someone on days before they joined", () => {
    const crew = [
      member('2026-12-01', ['2026-12-02', '2026-12-03']),
      member('2026-12-03', ['2026-12-03']),
    ];
    expect(litOn(crew, '2026-12-02')).toBe(true);
  });

  it("doesn't need someone from the day they bought their ticket", () => {
    const crew = [
      member('2026-12-01', ['2026-12-01'], '2026-12-03'),
      member('2026-12-01', ['2026-12-01', '2026-12-02', '2026-12-03']),
    ];
    expect(litOn(crew, '2026-12-02')).toBe(false);
    expect(litOn(crew, '2026-12-03')).toBe(true);
  });

  it('is out once everyone has a ticket', () => {
    const crew = [
      member('2026-12-01', ['2026-12-03'], '2026-12-02'),
      member('2026-12-01', ['2026-12-03'], '2026-12-02'),
    ];
    expect(litOn(crew, '2026-12-03')).toBe(false);
  });

  it('counts back from today, or from yesterday while today is unlit', () => {
    const crew = [
      member('2026-12-01', ['2026-12-01', '2026-12-02', '2026-12-03']),
      member('2026-12-01', ['2026-12-01', '2026-12-02', '2026-12-03']),
    ];
    expect(flameStreak(crew, '2026-12-01', '2026-12-03')).toBe(3);
    expect(flameStreak(crew, '2026-12-01', '2026-12-04')).toBe(3);
    expect(flameStreak(crew, '2026-12-01', '2026-12-05')).toBe(0);
  });

  it('stops at the day the crew formed', () => {
    const crew = [member('2026-11-20', ['2026-12-01', '2026-12-02'])];
    expect(flameStreak(crew, '2026-12-02', '2026-12-02')).toBe(1);
  });

  it('adds days across a month end', () => {
    expect(addDaysYmd('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysYmd('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('randomInviteCode', () => {
  it('is 8 characters with no look-alikes', () => {
    for (let i = 0; i < 50; i++) {
      expect(randomInviteCode()).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    }
  });
});
