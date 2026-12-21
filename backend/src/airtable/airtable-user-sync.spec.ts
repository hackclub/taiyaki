import { AirtableService } from './airtable.service';

const EMAIL = 'dino.orpheus@example.com';
const SIGN_UP = 'Loops - taiyakiSignUpAt';
const AUTHED = 'Loops - taiyakiAuthedWithHCA';

type Row = { id: string; fields: Record<string, any> };
type Call = { method: string; url: string; body: any };

const ENV = {
  YSWS_AIRTABLE_API_KEY: 'test-key',
  YSWS_BASE_ID: 'appTest',
  YSWS_USERS_TABLE_ID: 'tblUsers',
};

describe('AirtableService Users table sync', () => {
  const realFetch = global.fetch;
  const realEnv = { ...process.env };

  let rows: Row[];
  let calls: Call[];
  let lookupStatus: number;
  let user: { referralCode: string; airtableRecId: string | null };
  let service: AirtableService;

  const callsTo = (method: string) => calls.filter((c) => c.method === method);
  const searches = () =>
    calls
      .map((c) => new URL(c.url).searchParams.get('filterByFormula'))
      .filter((formula) => formula !== null);

  beforeEach(() => {
    Object.assign(process.env, ENV);
    rows = [];
    calls = [];
    lookupStatus = 200;
    user = { referralCode: '1', airtableRecId: null };

    // A tiny in-memory Users table. Every request takes a tick, so syncs that
    // aren't queued would interleave.
    global.fetch = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(init.body as string) : null;
      calls.push({ method, url, body });
      await new Promise((resolve) => setTimeout(resolve, 1));

      const json = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), { status });

      const formula = new URL(url).searchParams.get('filterByFormula');
      if (formula !== null) {
        if (lookupStatus !== 200) return json({}, lookupStatus);
        const email = /"(.*)"$/.exec(formula)?.[1];
        return json({
          records: rows.filter((r) => r.fields.Email.toLowerCase() === email),
        });
      }
      if (method === 'POST') {
        const row = { id: `rec${rows.length + 1}`, ...body.records[0] };
        rows.push(row);
        return json({ records: [row] });
      }
      const row = rows.find((r) => new URL(url).pathname.endsWith(`/${r.id}`));
      if (!row) return json({ error: 'NOT_FOUND' }, 404);
      if (method === 'PATCH') Object.assign(row.fields, body.fields);
      return json(row);
    }) as typeof fetch;

    const prisma = {
      user: {
        findUnique: async () => ({ ...user }),
        update: async ({ data }: { data: Partial<typeof user> }) =>
          Object.assign(user, data),
      },
    };
    service = new AirtableService(prisma as any);
    jest
      .spyOn(service as any, 'computeUserStats')
      .mockRejectedValue(new Error('stats are not under test'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = realFetch;
    process.env = { ...realEnv };
  });

  it('creates one row when two events fire together for a new email', async () => {
    await Promise.all([
      service.syncUserEvent(EMAIL, 1, 'signUp'),
      service.syncUserEvent(EMAIL.toUpperCase(), 1, 'authedWithHCA'),
    ]);

    expect(callsTo('POST')).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(rows[0].fields[SIGN_UP]).toBeTruthy();
    expect(rows[0].fields[AUTHED]).toBe(rows[0].fields[SIGN_UP]);
    expect(user.airtableRecId).toBe('rec1');
    expect((service as any).userSyncLocks.size).toBe(0);
  });

  it('creates one row when an event races the pre-auth sync', async () => {
    await Promise.all([
      service.syncPreAuthSignUp('Dino.Orpheus@Example.com'),
      service.syncUserEvent(EMAIL, 1, 'signUp'),
    ]);

    expect(callsTo('POST')).toHaveLength(1);
    expect(user.airtableRecId).toBe('rec1');
  });

  it('normalises the email in the pre-auth lookup and new row', async () => {
    await service.syncPreAuthSignUp(' Dino.Orpheus@Example.com ');

    expect(searches()).toEqual([`LOWER({Email}) = "${EMAIL}"`]);
    expect(callsTo('POST')[0].body.records[0].fields.Email).toBe(EMAIL);
  });

  it('finds rows whose email has capitals, and escapes the formula', async () => {
    rows = [{ id: 'recCaps', fields: { Email: 'Dino.Orpheus@Example.com' } }];
    const found = await (service as any).findUserRecord(EMAIL);
    expect(found.id).toBe('recCaps');

    await (service as any).findUserRecord('A"b@example.com');
    expect(searches()).toEqual([
      `LOWER({Email}) = "${EMAIL}"`,
      'LOWER({Email}) = "a\\"b@example.com"',
    ]);
  });

  it('patches the stored record without searching or resetting dates', async () => {
    rows = [
      { id: 'recStored', fields: { Email: EMAIL, [SIGN_UP]: '2026-01-01' } },
    ];
    user.airtableRecId = 'recStored';

    await service.syncUserEvent(EMAIL, 1, 'signUp');

    expect(searches()).toEqual([]);
    expect(callsTo('POST')).toHaveLength(0);
    expect(callsTo('PATCH')).toHaveLength(1);
    expect(callsTo('PATCH')[0].url).toMatch(/\/recStored$/);
    expect(rows[0].fields[SIGN_UP]).toBe('2026-01-01');
  });

  it('falls back to the email when the stored record is gone', async () => {
    rows = [{ id: 'recKept', fields: { Email: EMAIL } }];
    user.airtableRecId = 'recDeleted';

    await service.syncUserEvent(EMAIL, 1, 'signUp');

    expect(callsTo('POST')).toHaveLength(0);
    expect(callsTo('PATCH')[0].url).toMatch(/\/recKept$/);
    expect(user.airtableRecId).toBe('recKept');
  });

  it('does not create a row when the lookup fails', async () => {
    lookupStatus = 429;

    await service.syncUserEvent(EMAIL, 1, 'signUp');

    expect(callsTo('POST')).toHaveLength(0);
  });
});
