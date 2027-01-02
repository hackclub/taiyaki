import { FishService, FISH_ROLL_COOLDOWN_MS } from './fish.service';

/** An in-memory fishBalance table for one person. */
function setup(fish: number) {
  const row = { fish };
  const prisma = {
    fishBalance: {
      findUnique: async () => row,
      updateMany: async ({ where, data }: any) => {
        if (row.fish < where.fish.gte) return { count: 0 };
        row.fish += data.fish.increment ?? -data.fish.decrement;
        return { count: 1 };
      },
    },
  };
  return { row, service: new FishService(prisma as any, {} as any) };
}

describe('FishService.maybeCatch', () => {
  const realNow = Date.now;
  afterEach(() => {
    Date.now = realNow;
  });

  it('rolls once a minute per person, however much they post', async () => {
    let catches = 0;
    const prisma = {
      fishBalance: {
        upsert: async () => {
          catches++;
          return { fish: catches, goldFish: catches };
        },
      },
    };
    const slack = { postToChannel: async () => {} };
    const service = new FishService(prisma as any, slack as any);
    // Make every roll a catch, so each catch stands for one roll.
    (service as any).roll = () => ({ caught: true, gold: false });
    let now = 1_000_000;
    Date.now = () => now;

    for (let i = 0; i < 20; i++) await service.maybeCatch('U1', 'C1');
    expect(catches).toBe(1);

    await service.maybeCatch('U2', 'C1');
    expect(catches).toBe(2);

    now += FISH_ROLL_COOLDOWN_MS;
    await service.maybeCatch('U1', 'C1');
    expect(catches).toBe(3);
  });
});

describe('FishService.give', () => {
  it('adds to the right pile', async () => {
    const row = { fish: 2, goldFish: 0 };
    const prisma = {
      fishBalance: {
        upsert: async ({ update }: any) => {
          for (const [column, change] of Object.entries<any>(update)) {
            row[column as keyof typeof row] += change.increment;
          }
          return { ...row };
        },
      },
    };
    const service = new FishService(prisma as any, {} as any);
    expect(await service.give('U1', 5, false)).toEqual({
      fish: 7,
      goldFish: 0,
    });
    expect(await service.give('U1', 1, true)).toEqual({
      fish: 7,
      goldFish: 1,
    });
  });
});

describe('FishService.gamble', () => {
  it('wins or loses exactly the bet, following the die', async () => {
    for (let i = 0; i < 50; i++) {
      const { service } = setup(10);
      const result = await service.gamble('U1', 4);
      expect(result.roll).toBeGreaterThanOrEqual(1);
      expect(result.roll).toBeLessThanOrEqual(6);
      expect(result.won).toBe(result.roll >= 4);
      expect(result.balance).toBe(result.won ? 14 : 6);
    }
  });

  it('refuses a bet bigger than the balance and leaves it alone', async () => {
    const { row, service } = setup(3);
    expect(await service.gamble('U1', 4)).toBeNull();
    expect(row.fish).toBe(3);
  });
});
