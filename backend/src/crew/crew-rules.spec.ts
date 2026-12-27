import {
  CREW_FINE_HOURS,
  CREW_TICKET_HOURS,
  CREW_TICKET_ITEM_ID,
  CREW_TIERS,
  addDaysYmd,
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
  ticketItemId,
  tierByKey,
  type CrewMemberStatus,
  type CrewStatus,
  type FlameMember,
} from './crew-rules';

// 70 hours each by the end of Jan 5 in New York; signup closes Jan 2.
const hard = tierByKey('hard');

describe('crew tiers', () => {
  // The hours, dates and discounts are promises to players, so they're spelled out.
  it.each([
    ['easy', 73, 2, '2027-01-15T04:59:59.999Z', '2027-01-12T04:59:59.999Z'],
    ['medium', 72, 3, '2027-01-11T04:59:59.999Z', '2027-01-08T04:59:59.999Z'],
    ['hard', 70, 5, '2027-01-06T04:59:59.999Z', '2027-01-03T04:59:59.999Z'],
  ])(
    '%s takes %i hours for %i off, with its dates ending at midnight in New York',
    (key, targetHours, discountHours, deadline, signupClosesAt) => {
      const tier = tierByKey(key);
      expect(tier.name.toLowerCase()).toBe(key);
      expect(tier.targetHours).toBe(targetHours);
      expect(tier.discountHours).toBe(discountHours);
      expect(tier.deadline.toISOString()).toBe(deadline);
      expect(tier.signupClosesAt.toISOString()).toBe(signupClosesAt);
    },
  );

  it('adds up to a whole ticket: the hours plus the discount', () => {
    for (const t of CREW_TIERS) {
      expect(t.targetHours + t.discountHours).toBe(CREW_TICKET_HOURS);
    }
  });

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

describe('memberStatus', () => {
  const status = (
    approved: boolean,
    pastDeadline: boolean,
    shipped: number,
    pending: boolean,
    tier = hard,
  ) =>
    memberStatus({
      tier,
      approved,
      pastDeadline,
      hours: { shipped, pending },
    });

  it('is approved once their hours are, whatever else is going on', () => {
    expect(status(true, false, 80, true)).toBe('approved');
    expect(status(true, true, 0, false)).toBe('approved');
  });

  it("waits on review once the tier's hours are shipped", () => {
    expect(status(false, false, 70, true)).toBe('awaiting_review');
    expect(status(false, false, 70, true, tierByKey('easy'))).toBe(
      'in_progress',
    );
  });

  it('is in progress until enough is shipped', () => {
    expect(status(false, false, 20, true)).toBe('in_progress');
    expect(status(false, false, 69.9, true)).toBe('in_progress');
  });

  it('keeps waiting on review after the date', () => {
    expect(status(false, true, 70, true)).toBe('awaiting_review');
  });

  it("is missed after the date without enough shipped, or if a review didn't leave enough", () => {
    expect(status(false, true, 69.9, true)).toBe('missed');
    expect(status(false, true, 69.9, false)).toBe('missed');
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
    expect(status(signupOpen, ['approved'], false)).toBe('forming');
    expect(status(signupClosed, ['in_progress'], false)).toBe('unformed');
    expect(status(afterDate, ['approved'], false)).toBe('unformed');
  });

  it('is active until the date while anyone has hours to ship', () => {
    expect(status(signupOpen, ['approved', 'in_progress'])).toBe('active');
    expect(status(signupClosed, ['awaiting_review', 'in_progress'])).toBe(
      'active',
    );
  });

  it('is in review once everyone has shipped, before the date and after', () => {
    for (const now of [signupOpen, signupClosed, afterDate]) {
      expect(status(now, ['awaiting_review', 'awaiting_review'])).toBe(
        'in_review',
      );
      expect(status(now, ['approved', 'awaiting_review'])).toBe('in_review');
    }
  });

  it('made it as soon as everyone is approved, before the date too', () => {
    expect(status(signupOpen, ['approved', 'approved'])).toBe('made_it');
    expect(status(signupClosed, ['approved', 'approved'])).toBe('made_it');
    expect(status(afterDate, ['approved', 'approved', 'approved'])).toBe(
      'made_it',
    );
  });

  it('is missed after the date if one person was short', () => {
    expect(status(afterDate, ['approved', 'approved', 'missed'])).toBe(
      'missed',
    );
    expect(status(afterDate, ['awaiting_review', 'missed'])).toBe('missed');
  });

  it("doesn't make it with one person left, even with the hours", () => {
    expect(status(signupClosed, ['approved'])).toBe('active');
    expect(status(signupClosed, ['awaiting_review'])).toBe('active');
    expect(status(afterDate, ['approved'])).toBe('missed');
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
  const owes = (status: CrewStatus, size = 2, left = false) =>
    owesFine({ status, size, left });

  // a promise to players, like the discounts
  it('is 2 hours', () => {
    expect(CREW_FINE_HOURS).toBe(2);
  });

  it('is owed by everyone in a crew that missed, and nobody else', () => {
    expect(owes('missed')).toBe(true);
    for (const status of [
      'forming',
      'unformed',
      'active',
      'in_review',
      'made_it',
    ] as const)
      expect(owes(status)).toBe(false);
  });

  it('is never owed by someone who left', () => {
    expect(owes('missed', 2, true)).toBe(false);
  });

  it('lets off whoever is the last one left', () => {
    expect(owes('missed', 1)).toBe(false);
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
    doneYmd: string | null = null,
  ): FlameMember => ({ joinedYmd, days: new Set(days), doneYmd });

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

  it("doesn't need someone from the day they'd shipped their hours", () => {
    const crew = [
      member('2026-12-01', ['2026-12-01'], '2026-12-03'),
      member('2026-12-01', ['2026-12-01', '2026-12-02', '2026-12-03']),
    ];
    expect(litOn(crew, '2026-12-02')).toBe(false);
    expect(litOn(crew, '2026-12-03')).toBe(true);
  });

  it('is out once everyone has shipped their hours', () => {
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
