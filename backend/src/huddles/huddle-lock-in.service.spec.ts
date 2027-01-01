import {
  HuddleLockInService,
  LOCK_IN_ACTION,
  LOCK_OUT_ACTION,
} from './huddle-lock-in.service';

/** The service with one lock-in row (or none), recording its updates. */
function setup(status: string | null) {
  const row = status && {
    id: 1,
    callId: 'R1',
    slackUserId: 'U1',
    status,
    lastSeenAt: new Date(),
  };
  const updates: Record<string, unknown>[] = [];
  const prisma = {
    huddleLockIn: {
      findFirst: () => Promise.resolve(row),
      findUnique: () => Promise.resolve(row),
      update: ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve(row);
      },
    },
  };
  const service = new HuddleLockInService(prisma as never, {} as never);
  return { service, updates };
}

const buttons = (reply: { blocks?: unknown[] }) =>
  (
    reply.blocks?.[1] as { elements: { action_id: string; value: string }[] }
  )?.elements.map((b) => [b.action_id, b.value]);

describe('HuddleLockInService.status', () => {
  it('offers to lock out when locked in', async () => {
    const reply = await setup('locked').service.status('U1');
    expect(reply.text).toContain("you're locked in");
    expect(buttons(reply)).toEqual([[LOCK_OUT_ACTION, 'R1']]);
  });

  it.each(['asked', 'chilling', 'paused'])(
    'offers to lock in when %s',
    async (status) => {
      const reply = await setup(status).service.status('U1');
      expect(reply.text).toContain("you're not locked in");
      expect(buttons(reply)).toEqual([[LOCK_IN_ACTION, 'R1']]);
    },
  );

  it('has no button outside the huddle', async () => {
    const reply = await setup(null).service.status('U1');
    expect(reply.text).toContain('hop in the huddle');
    expect(buttons(reply)).toBeUndefined();
  });

  it('stops counting on lock out', async () => {
    const { service, updates } = setup('locked');
    const reply = await service.onAction(LOCK_OUT_ACTION, 'R1', 'U1');
    expect(reply).toContain('locked out');
    expect(updates).toEqual([{ status: 'chilling' }]);
  });
});
