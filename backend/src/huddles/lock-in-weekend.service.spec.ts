import {
  LOCK_IN_WINDOWS,
  LockInWeekendService,
  REPORTS,
  reportText,
  windowSeconds,
} from './lock-in-weekend.service';

const HOUR = 3600;

const session = (slackUserId: string, from: string, to: string) => ({
  slackUserId,
  joinedAt: new Date(from),
  lastSeenAt: new Date(to),
  leftAt: new Date(to),
});

const entry = (
  slackUserId: string,
  huddle: number,
  coding: number | null,
  devlog = true,
) => ({
  slackUserId,
  huddleSeconds: huddle * HOUR,
  codingSeconds: coding === null ? null : coding * HOUR,
  devlog,
});

describe('lock-in huddle reports', () => {
  it('counts each huddle on its own', () => {
    const sessions = [
      // 1am–5am Saturday: 3 hours inside huddle 1.
      session(
        'U1',
        '2027-01-02T01:00:00-05:00',
        '2027-01-02T05:00:00-05:00',
      ),
      // 1pm–3pm: huddle 2, not added to huddle 1.
      session(
        'U1',
        '2027-01-02T13:00:00-05:00',
        '2027-01-02T15:00:00-05:00',
      ),
    ];
    expect(windowSeconds(sessions, LOCK_IN_WINDOWS[0]).get('U1')).toBe(
      3 * HOUR,
    );
    expect(windowSeconds(sessions, LOCK_IN_WINDOWS[1]).get('U1')).toBe(
      2 * HOUR,
    );
  });

  it('counts overlapping records once', () => {
    const sessions = [
      session(
        'U1',
        '2027-01-02T03:00:00-05:00',
        '2027-01-02T05:00:00-05:00',
      ),
      session(
        'U1',
        '2027-01-02T02:00:00-05:00',
        '2027-01-02T04:00:00-05:00',
      ),
    ];
    expect(windowSeconds(sessions, LOCK_IN_WINDOWS[0]).get('U1')).toBe(
      3 * HOUR,
    );
  });

  it('separates people who did all three from those missing something', () => {
    const text = reportText('title', [
      entry('DONE', 5, 4),
      entry('NODEVLOG', 5, 4.5, false),
      entry('SHORT', 4.5, 4),
      entry('UNKNOWN', 5, null),
      entry('NEITHER', 4.5, 1),
    ]);
    const [made, check] = text.split('missing something');
    expect(made).toContain('1 person did it all');
    expect(made).toContain('<@DONE>: 5h in huddle, 4h on hackatime');
    expect(check).toContain('<@NODEVLOG>');
    expect(check).toContain('*no devlog*');
    expect(check).toContain('<@SHORT>');
    expect(check).toContain("<@UNKNOWN>: 5h in huddle, couldn't check");
    expect(text).not.toContain('NEITHER');
  });

  it('posts the full list of huddle 1 once, only before its report', async () => {
    let claims = 0;
    const sent: string[] = [];
    const service = new LockInWeekendService(
      {
        oneOffPost: {
          createMany: async () => ({ count: claims++ ? 0 : 1 }),
        },
      } as any,
      {
        sessions: async () => [
          session(
            'U1',
            '2027-01-02T01:00:00-05:00',
            '2027-01-02T05:00:00-05:00',
          ),
        ],
      } as any,
      {
        postToChannel: async (_channel: string, text: string) => {
          sent.push(text);
          return { success: true };
        },
      } as any,
      {} as any,
    );
    const at = (time: string) =>
      service.sendFullList(new Date(`${time}-05:00`));

    await at('2027-01-02T08:05:00');
    expect(claims).toBe(0);
    await at('2027-01-02T05:35:00');
    await at('2027-01-02T05:40:00');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('as of 5:35 AM');
    expect(sent[0]).toContain('• <@U1>: 3h');
  });

  it('posts each huddle once, an hour after it ends', async () => {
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
      { broadcasters: async () => new Set() } as any,
    );
    const at = (time: string) => service.sendIfDue(new Date(`${time}-05:00`));

    await at('2027-01-02T08:00:00');
    expect(sent).toHaveLength(0);
    await at('2027-01-02T08:05:00');
    await at('2027-01-02T08:10:00');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('huddle 1');
    await at('2027-01-03T12:05:00');
    expect(sent).toHaveLength(REPORTS.length);
  });
});
