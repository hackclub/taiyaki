import { AirtableService } from '../airtable/airtable.service';
import type { PrismaService } from '../prisma.service';
import { MetricsService } from './metrics.service';

const row = (hours: number, approvedAt: string) => ({
  fields: {
    'Optional - Override Hours Spent': hours,
    'Approved At': approvedAt,
  },
});

const json = (body: unknown, ok = true) =>
  ({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(body),
  }) as Response;

describe('approved hours', () => {
  const realFetch = global.fetch;
  const realEnv = process.env;
  let fetchMock: jest.MockedFunction<typeof fetch>;

  // The prisma stub answers every hours query with 7, so 7 means "database".
  const prisma = {
    project: {
      aggregate: () =>
        Promise.resolve({ _sum: { approvedHours: 7, nowHackatimeHours: 0 } }),
    },
    $queryRaw: () => Promise.resolve([{ total_hours: 0 }]),
  } as unknown as PrismaService;
  const hours = (asOf?: Date) =>
    new MetricsService(prisma, new AirtableService(prisma)).computeReviewHours(
      asOf,
    );

  beforeEach(() => {
    process.env = {
      ...realEnv,
      YSWS_AIRTABLE_API_KEY: 'key',
      YSWS_BASE_ID: 'base',
      YSWS_APPROVED_PROJECTS_TABLE_ID: 'table',
    };
    fetchMock = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValueOnce(
        json({ records: [row(10, '2026-12-01')], offset: 'next' }),
      )
      .mockResolvedValueOnce(json({ records: [row(4.5, '2026-12-29')] }));
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = realFetch;
    process.env = realEnv;
    jest.restoreAllMocks();
  });

  it('sums every page of Approved Projects', async () => {
    const result = await hours();
    expect(result.approvedHours).toBe(14.5);
    expect(result.weightedGrants).toBe(1.45);
    expect(fetchMock.mock.calls[1][0]).toContain('offset=next');
  });

  it('leaves out rows approved after the snapshot day', async () => {
    const result = await hours(new Date('2026-12-28T23:59:59.999Z'));
    expect(result.approvedHours).toBe(10);
  });

  it('uses the database, not a partial sum, when a page fails', async () => {
    fetchMock
      .mockReset()
      .mockResolvedValueOnce(
        json({ records: [row(10, '2026-12-01')], offset: 'next' }),
      )
      .mockResolvedValueOnce(json({}, false));
    expect((await hours()).approvedHours).toBe(7);
  });

  it('uses the database when Airtable is not configured', async () => {
    delete process.env.YSWS_AIRTABLE_API_KEY;
    expect((await hours()).approvedHours).toBe(7);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
