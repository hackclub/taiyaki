import {
  LOCK_IN_WINDOWS,
  LockInWeekendService,
  reportText,
  windowTotals,
} from './lock-in-weekend.service';

const session = (
  slackUserId: string,
  from: string,
  to: string,
  lockedIn = false,
) => ({
  slackUserId,
  joinedAt: new Date(from),
  lastSeenAt: new Date(to),
  leftAt: new Date(to),
  lockedIn,
});

describe('lock-in weekend report', () => {
  it('counts only the time inside the windows, across all of them', () => {
    const totals = windowTotals(
      [
        // 1am–5am Saturday: 3 hours inside huddle 1.
        session(
          'U1',
          '2027-01-02T01:00:00-05:00',
          '2027-01-02T05:00:00-05:00',
          true,
        ),
        // 5pm–9pm: 1 hour of huddle 2 and 1 of huddle 3.
        session('U1', '2027-01-02T17:00:00-05:00', '2027-01-02T21:00:00-05:00'),
        // Between huddles: nothing.
        session('U2', '2027-01-02T08:00:00-05:00', '2027-01-02T12:00:00-05:00'),
      ],
      LOCK_IN_WINDOWS,
    );

    expect(totals).toEqual([
      { slackUserId: 'U1', seconds: 5 * 3600, lockedSeconds: 3 * 3600 },
    ]);
    expect(reportText(totals)).toContain('• <@U1>: *5h* (3h locked in)');
  });

  it('lists people just short separately', () => {
    const text = reportText([
      { slackUserId: 'U3', seconds: 4 * 3600 + 50 * 60, lockedSeconds: 0 },
    ]);
    expect(text).toContain('nobody did at least 5 hours.');
    expect(text).toContain('just short');
  });

  it('posts once, and only after the last huddle ends', async () => {
    const claimed = new Set<string>();
    const sent: string[] = [];
    const prisma = {
      oneOffPost: {
        createMany: async ({ data }: any) => {
          const count = claimed.has(data[0].key) ? 0 : 1;
          claimed.add(data[0].key);
          return { count };
        },
        deleteMany: async () => claimed.clear(),
      },
    };
    const slack = {
      postToChannel: async (_channel: string, text: string) => {
        sent.push(text);
        return { success: true };
      },
    };
    const service = new LockInWeekendService(
      prisma as any,
      { sessions: async () => [] } as any,
      slack as any,
    );

    await service.sendIfDue(new Date('2027-01-03T10:00:00-05:00'));
    expect(sent).toHaveLength(0);
    await service.sendIfDue(new Date('2027-01-03T11:05:00-05:00'));
    await service.sendIfDue(new Date('2027-01-03T11:10:00-05:00'));
    expect(sent).toHaveLength(1);
  });
});
