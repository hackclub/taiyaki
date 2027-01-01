import { HuddleTrackerService } from './huddle-tracker.service';

const T0 = new Date('2027-01-01T12:00:00Z');
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

/** The tracker over an in-memory huddleSession table. */
function setup() {
  const rows: any[] = [];
  const state = {
    members: [] as string[],
    counted: new Set<string>(),
    pausedAt: new Map<string, Date>(),
  };
  const huddleSession = {
    findMany: async () => rows.filter((r) => !r.leftAt).map((r) => ({ ...r })),
    update: async ({ where, data }: any) =>
      Object.assign(
        rows.find((r) => r.id === where.id),
        data,
      ),
    updateMany: async ({ where, data }: any) =>
      rows
        .filter((r) => where.id.in.includes(r.id))
        .forEach((r) => Object.assign(r, data)),
    createMany: async ({ data }: any) =>
      data.forEach((d: any) =>
        rows.push({ id: rows.length + 1, leftAt: null, ...d }),
      ),
  };
  const prisma = {
    huddleSession,
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  };
  const rooms = { fetch: async () => ({ members: state.members }) };
  const lockIns = { poll: async () => state };
  const tracker = new HuddleTrackerService(
    prisma as any,
    rooms as any,
    lockIns as any,
  );
  const poll = (at: number) => tracker.track('C1', minutes(at));
  return { rows, state, poll };
}

/** [lockedIn, joined minute, left minute] for each session. */
const summary = (rows: any[]) =>
  rows.map((r) => [
    r.lockedIn,
    (r.joinedAt - T0.getTime()) / 60_000,
    r.leftAt ? (r.leftAt - T0.getTime()) / 60_000 : null,
  ]);

describe('HuddleTrackerService.track', () => {
  it('records plain time, then splits the session when they lock in', async () => {
    const { rows, state, poll } = setup();
    state.members = ['U1'];
    await poll(0);
    await poll(1);
    state.counted = new Set(['U1']);
    await poll(2);
    state.members = [];
    state.counted = new Set();
    await poll(3);

    expect(summary(rows)).toEqual([
      [false, 0, 2],
      [true, 2, 3],
    ]);
  });

  it('ends locked-in time at a missed check-in and carries on as plain time', async () => {
    const { rows, state, poll } = setup();
    state.members = ['U1'];
    state.counted = new Set(['U1']);
    await poll(0);
    await poll(1);
    await poll(2);
    state.counted = new Set();
    state.pausedAt = new Map([['U1', minutes(1)]]);
    await poll(3);
    await poll(4);

    expect(summary(rows)).toEqual([
      [true, 0, 1],
      [false, 1, null],
    ]);
  });
});
