import {
  CREW_TIERS,
  addDaysYmd,
  crewStatus,
  flameStreak,
  isSignupOpen,
  litOn,
  matchQueue,
  memberStatus,
  randomInviteCode,
  tierByKey,
  type FlameMember,
  type QueueCandidate,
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

describe('matchQueue', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const farClose = sprint.signupClosesAt;
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const person = (
    userId: number,
    trackedHours: number,
    tzOffsetMinutes: number | null,
    waitedHours = 1,
  ): QueueCandidate => ({
    userId,
    trackedHours,
    tzOffsetMinutes,
    waitingSince: hoursAgo(waitedHours),
  });

  it('groups three people close in hours and timezone', () => {
    const groups = matchQueue(
      [person(1, 10, -300), person(2, 14, -240), person(3, 6, -360)],
      { now, signupClosesAt: farClose },
    );
    expect(groups).toEqual([[1, 2, 3]]);
  });

  it('waits rather than pairing two people early', () => {
    const groups = matchQueue([person(1, 10, -300), person(2, 12, -300)], {
      now,
      signupClosesAt: farClose,
    });
    expect(groups).toEqual([]);
  });

  it('keeps far-apart people apart until someone has waited a day', () => {
    const queue = [person(1, 0, -300, 30), person(2, 50, 330)];
    expect(matchQueue(queue, { now, signupClosesAt: farClose })).toEqual([
      [1, 2],
    ]);
    const fresh = [person(1, 0, -300), person(2, 50, 330)];
    expect(matchQueue(fresh, { now, signupClosesAt: farClose })).toEqual([]);
  });

  it('matches everyone once signup is about to close', () => {
    const groups = matchQueue(
      [person(1, 0, -300), person(2, 50, 330), person(3, 30, 60)],
      { now, signupClosesAt: new Date(now.getTime() + 24 * 3_600_000) },
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(3);
  });

  it('needs the third to suit both of the others', () => {
    // 2 and 3 are each within 10h of 1, but 18h from each other
    const groups = matchQueue(
      [person(1, 20, 0), person(2, 11, 0), person(3, 29, 0)],
      { now, signupClosesAt: farClose },
    );
    expect(groups).toEqual([]);
  });

  it('never puts someone in two crews', () => {
    const queue = Array.from({ length: 8 }, (_, i) =>
      person(i + 1, i * 3, -300, 30),
    );
    const groups = matchQueue(queue, { now, signupClosesAt: farClose });
    const ids = groups.flat();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('randomInviteCode', () => {
  it('is 8 characters with no look-alikes', () => {
    for (let i = 0; i < 50; i++) {
      expect(randomInviteCode()).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    }
  });
});
