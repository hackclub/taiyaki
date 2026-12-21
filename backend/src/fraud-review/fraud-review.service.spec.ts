import type { PrismaService } from '../prisma.service';
import type { SubmissionApprovalService } from '../submission-approval/submission-approval.service';
import { FraudReviewService } from './fraud-review.service';
import type { RobertProject } from './robert-mapping';

const ROBERT_ID = '3f0c6a52-8d7e-4b1f-9a64-2c1e5b7d9f10';
const AT = '2026-12-21T15:00:00.000Z';

/** A ship a reviewer approved, as the poll loads its project. */
const waiting = {
  projectId: 12,
  joeProjectId: ROBERT_ID,
  joeFraudPassed: null as boolean | null,
  joeFraudReviewedAt: null as Date | null,
  joeReviewResult: null as string | null,
  joeJustification: null as string | null,
  joeCreditedHours: null as number | null,
  joeDeflateHours: null as number | null,
  joeHackatimeRanges: null as unknown,
};
/** The same ship once we stored a pass: it's on tier 2. */
const onTier2 = {
  ...waiting,
  joeFraudPassed: true,
  joeFraudReviewedAt: new Date(AT),
  joeReviewResult: 'pass',
};

function robert(overrides: Partial<RobertProject>): RobertProject {
  return {
    id: ROBERT_ID,
    externalId: 'project-12-submission-34',
    name: 'Ducky Drive',
    state: 'awaiting_review',
    creditedSeconds: null,
    review: null,
    outcome: null,
    ...overrides,
  };
}
const review = (result: string, fields = {}) => ({
  result,
  note: 'note',
  fields,
  at: AT,
});

interface ProjectUpdate {
  where: { submissions?: unknown };
  data: Record<string, unknown>;
}

/** Runs one poll against a fake Robert holding `project`. */
async function poll(
  ours: typeof waiting,
  project: RobertProject,
  submission = { approvalStatus: 'pending', reviewPassed: true },
) {
  const requests: Array<{
    method: string;
    path: string;
    version: string | undefined;
    body: unknown;
  }> = [];
  const json = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = new URL(input as string);
    const path = url.pathname.replace('/api/v1/ysws', '');
    const headers = init?.headers as Record<string, string>;
    requests.push({
      method: init?.method ?? 'GET',
      path: path + url.search,
      version: headers['Robert-Version'],
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    if (path.endsWith('/outcome')) {
      const { status } = JSON.parse(init?.body as string) as {
        status: string;
      };
      return json(200, { outcome: { status, reason: null, at: AT } });
    }
    if (path === '/projects') {
      const state = url.searchParams.get('state') ?? '';
      if (
        ![
          'awaiting_review',
          'pending_rejection',
          'decided',
          'withdrawn',
        ].includes(state)
      ) {
        return json(400, { message: 'Unknown state filter' });
      }
      // The list endpoint leaves out spans.
      const row = { ...project, spans: undefined };
      const projects = state === project.state ? [row] : [];
      return json(200, { total: projects.length, projects });
    }
    return json(200, { project });
  });

  const projectUpdate = jest.fn<Promise<{ count: number }>, [ProjectUpdate]>(
    () => Promise.resolve({ count: 1 }),
  );
  const audit = jest.fn<Promise<object>, [{ data: { action: string } }]>(() =>
    Promise.resolve({}),
  );
  const prisma = {
    project: {
      // enqueueMissing asks first (nothing to send), then syncFraudVerdicts.
      findMany: jest
        .fn<Promise<unknown[]>, []>()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([ours]),
      updateMany: projectUpdate,
    },
    submission: {
      findMany: jest.fn(() =>
        Promise.resolve([
          {
            submissionId: 34,
            projectId: 12,
            hoursJustification: null,
            ...submission,
          },
        ]),
      ),
    },
    submissionAuditLog: { create: audit },
  };
  const onFraudStatusChanged = jest.fn(() => Promise.resolve());
  const service = new FraudReviewService(
    prisma as unknown as PrismaService,
    { onFraudStatusChanged } as unknown as SubmissionApprovalService,
  );
  const result = await service.pollPendingProjects();
  return {
    result,
    requests,
    saved: projectUpdate.mock.calls.map(([args]) => args),
    audits: audit.mock.calls.map(([args]) => args.data),
    finalized: onFraudStatusChanged.mock.calls.length,
  };
}

describe('FraudReviewService poll', () => {
  const key = process.env.ROBERT_API_KEY;
  beforeAll(() => {
    process.env.ROBERT_API_KEY = 'ysws_test';
  });
  afterAll(() => {
    if (key === undefined) delete process.env.ROBERT_API_KEY;
    else process.env.ROBERT_API_KEY = key;
  });
  afterEach(() => jest.restoreAllMocks());

  it('asks for the new API version on every request', async () => {
    const { requests } = await poll(waiting, robert({}));
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((r) => r.version === '2026-12-29')).toBe(true);
  });

  it('stores a pass that Robert decided by itself', async () => {
    const { saved, audits, finalized } = await poll(
      waiting,
      robert({
        state: 'decided',
        review: review('pass_with_deduction', { deflateHours: 1.5 }),
        outcome: { status: 'approved', reason: null, at: AT },
      }),
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].data).toMatchObject({
      joeFraudPassed: true,
      joeReviewResult: 'pass_with_deduction',
      joeDeflateHours: 1.5,
      joeOutcomeStatus: 'approved',
    });
    expect(audits.map((a) => a.action)).toEqual(['fraud_resolved']);
    expect(finalized).toBe(1);
  });

  it.each(['awaiting_review', 'pending_rejection'] as const)(
    'keeps a ship waiting while Robert is undecided (%s)',
    async (state) => {
      const { result, saved, audits, finalized } = await poll(
        waiting,
        robert({ state }),
      );
      expect(result.updated).toBe(0);
      expect(saved).toEqual([]);
      expect(audits).toEqual([]);
      expect(finalized).toBe(0);
    },
  );

  it.each(['awaiting_review', 'pending_rejection'] as const)(
    'takes a pass back when Robert reopens it (%s)',
    async (state) => {
      const { result, saved, audits, finalized } = await poll(
        onTier2,
        robert({ state }),
      );
      expect(result.updated).toBe(1);
      expect(saved).toHaveLength(1);
      expect(saved[0].data).toMatchObject({
        joeFraudPassed: null,
        joeReviewResult: null,
        joeDeflateHours: null,
      });
      // Still the same Robert project, so it isn't sent a second time.
      expect(saved[0].data).not.toHaveProperty('joeProjectId');
      // Never touches a project whose ship was paid in the meantime.
      expect(saved[0].where.submissions).toEqual({
        some: { approvalStatus: 'pending' },
      });
      expect(audits.map((a) => a.action)).toEqual(['fraud_reopened']);
      expect(finalized).toBe(0);
    },
  );

  it('notices a pass that turned into a fraud rejection', async () => {
    const { saved, audits, finalized } = await poll(
      onTier2,
      robert({
        state: 'decided',
        review: review('fraud'),
        outcome: { status: 'rejected', reason: 'Bot', at: AT },
      }),
    );
    expect(saved[0].data).toMatchObject({
      joeFraudPassed: false,
      joeReviewResult: 'fraud',
    });
    expect(audits.map((a) => a.action)).toEqual(['fraud_resolved']);
    expect(finalized).toBe(1);
  });

  it('leaves the gate alone for a state it does not know', async () => {
    for (const ours of [waiting, onTier2]) {
      const { saved, finalized } = await poll(
        ours,
        robert({ state: 'on_hold' as unknown as RobertProject['state'] }),
      );
      expect(saved).toEqual([]);
      expect(finalized).toBe(0);
      jest.restoreAllMocks();
    }
  });

  it("reads the Hackatime dates of a ship that couldn't be reviewed", async () => {
    const { saved } = await poll(
      waiting,
      robert({
        review: review('could_not_review'),
        spans: [{ name: 'ducky', startedAt: AT, endedAt: AT }],
      }),
    );
    expect(saved[0].data).toMatchObject({
      joeFraudPassed: true,
      joeReviewResult: 'could_not_review',
      joeHackatimeRanges: [{ name: 'ducky', start: AT, end: AT }],
    });
  });

  it('sends our outcome only once the ship is final here', async () => {
    const waitingOnUs = robert({ review: review('could_not_review') });
    const pending = await poll(waiting, waitingOnUs);
    expect(pending.result.outcomesSent).toBe(0);
    jest.restoreAllMocks();

    const { result, requests, audits } = await poll(waiting, waitingOnUs, {
      approvalStatus: 'approved',
      reviewPassed: true,
    });
    expect(result.outcomesSent).toBe(1);
    expect(requests.filter((r) => r.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: `/projects/${ROBERT_ID}/outcome`,
        version: '2026-12-29',
        body: { status: 'approved' },
      },
    ]);
    expect(audits.map((a) => a.action)).toContain('fraud_outcome_sent');
  });
});
