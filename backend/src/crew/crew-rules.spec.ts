import {
  CREW_TIERS,
  addDaysYmd,
  crewStatus,
  flameStreak,
  isSignupOpen,
  litOn,
  memberStatus,
  randomInviteCode,
  tierByKey,
  type FlameMember,
} from './crew-rules';

const sprint = tierByKey('sprint');

describe('crew tiers', () => {
  it('has the three dates with their discounts', () => {
    expect(CREW_TIERS.map((t) => [t.key, t.discountHours])).toEqual([
      ['sprint', 10],
      ['steady', 5],
      ['anchor', 3],
    ]);
  });

  it('ends each date at midnight in New York', () => {
    expect(sprint.deadline.toISOString()).toBe('2026-12-21T04:59:59.999Z');
  });

  it('closes signup a week before the date', () => {
    for (const tier of CREW_TIERS) {
      const gap = tier.deadline.getTime() - tier.signupClosesAt.getTime();
      expect(gap).toBe(7 * 86_400_000);
    }
  });

  it('is open up to the last millisecond of the closing day', () => {
    expect(isSignupOpen(sprint, new Date('2026-12-14T04:59:59.999Z'))).toBe(
      true,
    );
    expect(isSignupOpen(sprint, new Date('2026-12-14T05:00:00.000Z'))).toBe(
      false,
    );
  });
});

describe('memberStatus', () => {
  it('is approved once approved hours reach 75', () => {
    expect(
      memberStatus({ shipped: 80, approved: 75, pending: false }, false),
    ).toBe('approved');
  });

  it('waits on review when enough is shipped but not yet approved', () => {
    expect(
      memberStatus({ shipped: 76, approved: 40, pending: true }, true),
    ).toBe('awaiting_review');
  });

  it('is missed when review cut the hours below 75 after the date', () => {
    expect(
      memberStatus({ shipped: 76, approved: 60, pending: false }, true),
    ).toBe('missed');
  });

  it('is in progress before the date', () => {
    expect(
      memberStatus({ shipped: 20, approved: 0, pending: true }, false),
    ).toBe('in_progress');
  });
});

describe('crewStatus', () => {
  const before = new Date('2026-12-10T12:00:00Z');
  const afterClose = new Date('2026-12-15T12:00:00Z');
  const afterDate = new Date('2026-12-22T12:00:00Z');

  it('is forming until it has two members', () => {
    expect(
      crewStatus({
        tier: sprint,
        formed: false,
        now: before,
        memberStatuses: [],
      }),
    ).toBe('forming');
    expect(
      crewStatus({
        tier: sprint,
        formed: false,
        now: afterClose,
        memberStatuses: [],
      }),
    ).toBe('unformed');
  });

  it('is active until the date', () => {
    expect(
      crewStatus({
        tier: sprint,
        formed: true,
        now: before,
        memberStatuses: ['in_progress', 'approved'],
      }),
    ).toBe('active');
  });

  it('made it only when everyone is approved', () => {
    expect(
      crewStatus({
        tier: sprint,
        formed: true,
        now: afterDate,
        memberStatuses: ['approved', 'approved'],
      }),
    ).toBe('made_it');
    expect(
      crewStatus({
        tier: sprint,
        formed: true,
        now: afterDate,
        memberStatuses: ['approved', 'awaiting_review'],
      }),
    ).toBe('waiting');
    expect(
      crewStatus({
        tier: sprint,
        formed: true,
        now: afterDate,
        memberStatuses: ['approved', 'missed', 'awaiting_review'],
      }),
    ).toBe('missed');
  });
});

describe('the crew flame', () => {
  const member = (joinedYmd: string, days: string[]): FlameMember => ({
    joinedYmd,
    days: new Set(days),
  });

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
