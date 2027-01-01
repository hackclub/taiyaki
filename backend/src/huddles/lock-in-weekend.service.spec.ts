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
    expect(reportText('title', totals)).toContain('• <@U1>: *5h* (3h locked in)');
  });

  it('lists people just short separately', () => {
    const text = reportText('title', [
      { slackUserId: 'U3', seconds: 4 * 3600 + 50 * 60, lockedSeconds: 0 },
    ]);
    expect(text).toContain('nobody did at least 5 hours.');
    expect(text).toContain('just short');
  });

  it('posts the saturday and sunday reports once each, on time', async () => {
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
    const at = (time: string) => service.sendIfDue(new Date(`${time}-05:00`));

    await at('2027-01-03T01:00:00');
    expect(sent).toHaveLength(0);
    await at('2027-01-03T01:05:00');
    await at('2027-01-03T11:05:00');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('so far');
    await at('2027-01-03T23:55:00');
    await at('2027-01-04T00:00:00');
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain('all four');
  });
});
