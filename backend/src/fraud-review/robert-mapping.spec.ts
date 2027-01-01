import {
  buildSubmitPayload,
  creditedHoursFrom,
  deflateHoursFrom,
  externalIdFor,
  hackatimeRangesFrom,
  isAwaitingOutcome,
  isUndecided,
  sameHackatimeRanges,
  formatJustification,
  outcomeFor,
  parseSubmissionId,
  readyForFraudReview,
  verdictFrom,
  type RobertProject,
} from './robert-mapping';

const project = {
  projectId: 12,
  projectTitle: 'Ducky Drive',
  repoUrl: 'https://github.com/orpheus/ducky-drive',
  playableUrl: 'https://ducky-drive.example.com',
  nowHackatimeProjects: ['ducky-drive', ' ducky-drive ', 'ducky-api', ''],
  user: { hackatimeAccount: '4242', slackUserId: 'U01AB2CD3EF' },
};
const latest = {
  submissionId: 34,
  createdAt: new Date('2026-11-20T18:30:00.000Z'),
};

function robertProject(overrides: Partial<RobertProject>): RobertProject {
  return {
    id: '3f0c6a52-8d7e-4b1f-9a64-2c1e5b7d9f10',
    externalId: 'project-12-submission-34',
    name: 'Ducky Drive',
    state: 'awaiting_review',
    review: null,
    outcome: null,
    ...overrides,
  };
}

describe('externalIdFor / parseSubmissionId', () => {
  it('round-trips the submission id, with or without a requeue suffix', () => {
    expect(parseSubmissionId(externalIdFor(12, 34))).toBe(34);
    expect(parseSubmissionId(externalIdFor(12, 34, 'requeue-1795733958'))).toBe(
      34,
    );
  });

  it.each([null, '', 'rec_abc123', 'project-12', 'integration-test-1'])(
    'ignores externalIds Taiyaki did not send: %s',
    (externalId) => {
      expect(parseSubmissionId(externalId)).toBeNull();
    },
  );
});

describe('readyForFraudReview', () => {
  it('is ready once a reviewer approved a ship that is still pending', () => {
    expect(
      readyForFraudReview({ approvalStatus: 'pending', reviewPassed: true }),
    ).toBe(true);
  });

  it.each([
    { approvalStatus: 'pending', reviewPassed: null },
    { approvalStatus: 'pending', reviewPassed: false },
    { approvalStatus: 'approved', reviewPassed: true },
    { approvalStatus: 'rejected', reviewPassed: false },
    { approvalStatus: 'rejected', reviewPassed: true },
  ])('is not ready for %o', (submission) => {
    expect(readyForFraudReview(submission)).toBe(false);
  });
});

describe('buildSubmitPayload', () => {
  it('sends a first ship with both ids, deduped projects and an open-start window', () => {
    expect(buildSubmitPayload(project, latest, undefined)).toEqual({
      name: 'Ducky Drive',
      kind: 'hackatime',
      codeUrl: 'https://github.com/orpheus/ducky-drive',
      demoUrl: 'https://ducky-drive.example.com/',
      submitter: { slackId: 'U01AB2CD3EF', hackatimeId: '4242' },
      hackatimeProjects: ['ducky-drive', 'ducky-api'],
      window: { end: '2026-11-20T18:30:00.000Z' },
      externalId: 'project-12-submission-34',
    });
  });

  it('starts a reship window at the last approved ship', () => {
    const payload = buildSubmitPayload(project, latest, {
      createdAt: new Date('2026-11-10T09:00:00.000Z'),
    });
    expect(payload.window).toEqual({
      start: '2026-11-10T09:00:00.000Z',
      end: '2026-11-20T18:30:00.000Z',
    });
  });

  it('drops a demo link that is not http(s) instead of failing the submit', () => {
    const payload = buildSubmitPayload(
      { ...project, playableUrl: 'itch.io/ducky' },
      latest,
      undefined,
    );
    expect(payload.demoUrl).toBeUndefined();
  });

  it('sends only the Slack id when the Hackatime account is not numeric', () => {
    const payload = buildSubmitPayload(
      { ...project, user: { hackatimeAccount: 'abc', slackUserId: 'U1' } },
      latest,
      undefined,
    );
    expect(payload.submitter).toEqual({ slackId: 'U1' });
  });

  it.each([
    ['no repo link', { repoUrl: null }, /repo URL/],
    ['a non-http repo link', { repoUrl: 'git@github.com:a/b.git' }, /repo URL/],
    ['no Hackatime projects', { nowHackatimeProjects: [' '] }, /Hackatime/],
    [
      'no submitter ids',
      { user: { hackatimeAccount: null, slackUserId: null } },
      /Slack ID/,
    ],
  ])('refuses a project with %s', (_label, change, message) => {
    expect(() =>
      buildSubmitPayload({ ...project, ...change }, latest, undefined),
    ).toThrow(message);
  });
});

describe('verdictFrom', () => {
  const review = {
    result: 'pass',
    note: 'Steady heartbeats, commits match.',
    fields: { deflateHours: 1.5, aiHeavy: false, empty: '' },
    at: '2026-11-21T15:04:11.000Z',
  };

  it('has no verdict while awaiting review', () => {
    expect(verdictFrom(robertProject({}))).toBeNull();
  });

  it.each(['awaiting_review', 'decided'] as const)(
    'passes a project the Fraud Squad passed (%s)',
    (state) => {
      expect(
        verdictFrom(
          robertProject({
            state,
            review,
            creditedSeconds: 24226,
          }),
        ),
      ).toEqual({
        passed: true,
        result: 'pass',
        justification:
          'Steady heartbeats, commits match.\n\ndeflateHours: 1.5\naiHeavy: no',
        creditedHours: 6.73,
        deflateHours: 1.5,
        hackatimeRanges: null,
      });
    },
  );

  it("has no credited hours when Robert doesn't send them", () => {
    const verdict = verdictFrom(robertProject({ state: 'decided', review }));
    expect(verdict?.creditedHours).toBeNull();
  });

  it('passes with a deduction and carries the hours to take off', () => {
    const verdict = verdictFrom(
      robertProject({
        state: 'decided',
        review: { ...review, result: 'pass_with_deduction' },
      }),
    );
    expect(verdict).toMatchObject({
      passed: true,
      result: 'pass_with_deduction',
      deflateHours: 1.5,
    });
  });

  it('fails a fraud rejection, which is a decided project', () => {
    const verdict = verdictFrom(
      robertProject({
        state: 'decided',
        review: { ...review, result: 'fraud', fields: {} },
        outcome: { status: 'rejected', reason: 'Bot', at: review.at },
      }),
    );
    expect(verdict).toMatchObject({ passed: false, result: 'fraud' });
  });

  it('does not fail a fraud flag before it is decided', () => {
    expect(
      verdictFrom(robertProject({ review: { ...review, result: 'fraud' } })),
    ).toBeNull();
  });

  it("leaves a project the Fraud Squad couldn't review to us", () => {
    const verdict = verdictFrom(
      robertProject({ review: { ...review, result: 'could_not_review' } }),
    );
    expect(verdict).toMatchObject({ passed: true, result: 'could_not_review' });
  });

  it.each([
    ['an open fraud case', { state: 'pending_rejection' as const }],
    ['a withdrawn project', { state: 'withdrawn' as const }],
    ['a decided project with no review', { state: 'decided' as const }],
    [
      'a result we do not know',
      { state: 'decided' as const, review: { ...review, result: 'maybe' } },
    ],
    [
      'a state we do not know',
      { state: 'on_hold' as unknown as RobertProject['state'], review },
    ],
  ])('neither passes nor fails %s', (_label, overrides) => {
    expect(verdictFrom(robertProject(overrides))).toBeNull();
  });
});

describe('isUndecided / isAwaitingOutcome', () => {
  const at = '2026-12-21T15:00:00.000Z';
  const reviewed = (result: string) => ({ result, note: null, at });
  const approved = { status: 'approved' as const, reason: null, at };

  it.each([
    ['still in fraud review', {}, true, false],
    ['an open fraud case', { state: 'pending_rejection' }, true, false],
    ['passed, waiting on us', { review: reviewed('pass') }, false, true],
    [
      'not reviewable, waiting on us',
      { review: reviewed('could_not_review') },
      false,
      true,
    ],
    [
      'approved by Robert itself',
      { state: 'decided', review: reviewed('pass'), outcome: approved },
      false,
      false,
    ],
    ['withdrawn', { state: 'withdrawn' }, false, false],
  ] as Array<[string, Partial<RobertProject>, boolean, boolean]>)(
    '%s',
    (_label, overrides, undecided, awaitingOutcome) => {
      const p = robertProject(overrides);
      expect(isUndecided(p)).toBe(undecided);
      expect(isAwaitingOutcome(p)).toBe(awaitingOutcome);
    },
  );
});

describe('creditedHoursFrom', () => {
  it('turns seconds into hours to 2 decimals', () => {
    expect(creditedHoursFrom(24226)).toBe(6.73);
    expect(creditedHoursFrom(0)).toBe(0);
  });

  it.each([null, undefined, NaN])('is null for %s', (value) => {
    expect(creditedHoursFrom(value)).toBeNull();
  });
});

describe('deflateHoursFrom', () => {
  it.each([
    [{ deflateHours: 1.3 }, 1.3],
    [{ deflateHours: '1.25' }, 1.25],
    [{ deflateHours: ' 2 ' }, 2],
    [{ deflateHours: 0 }, 0],
  ])('reads %j as %s', (fields, hours) => {
    expect(deflateHoursFrom(fields)).toBe(hours);
  });

  it.each([
    ['no fields', null],
    ['no deflateHours', { aiHeavy: true }],
    ['a blank value', { deflateHours: '  ' }],
    ['text', { deflateHours: 'about an hour' }],
    ['a negative number', { deflateHours: -1 }],
    ['a boolean', { deflateHours: true }],
  ])('treats %s as no deduction', (_label, fields) => {
    expect(deflateHoursFrom(fields)).toBeNull();
  });
});

describe('hackatimeRangesFrom', () => {
  it('is null when Robert sent no spans', () => {
    expect(hackatimeRangesFrom(undefined)).toBeNull();
    expect(hackatimeRangesFrom(null)).toBeNull();
  });

  it('gives one range per project, earliest start to latest end', () => {
    expect(
      hackatimeRangesFrom([
        {
          name: 'blocky',
          startedAt: '2026-11-25T10:00:00.000Z',
          endedAt: '2026-11-27T02:31:24.656Z',
        },
        {
          name: 'blocky-api',
          startedAt: '2026-11-20T10:00:00.000Z',
          endedAt: '2026-11-21T10:00:00.000Z',
        },
        {
          name: 'blocky',
          startedAt: '2026-11-24T23:02:20.225Z',
          endedAt: '2026-11-25T01:00:00.000Z',
        },
        { name: 'broken', startedAt: 'not a date', endedAt: '' },
      ]),
    ).toEqual([
      {
        name: 'blocky-api',
        start: '2026-11-20T10:00:00.000Z',
        end: '2026-11-21T10:00:00.000Z',
      },
      {
        name: 'blocky',
        start: '2026-11-24T23:02:20.225Z',
        end: '2026-11-27T02:31:24.656Z',
      },
    ]);
  });

  it('is carried on the verdict', () => {
    const verdict = verdictFrom(
      robertProject({
        state: 'decided',
        review: { result: 'pass', note: null, at: '2026-11-28T00:00:00.000Z' },
        spans: [
          {
            name: 'ducky',
            startedAt: '2026-11-24T23:02:20.225Z',
            endedAt: '2026-11-27T02:31:24.656Z',
          },
        ],
      }),
    );
    expect(verdict?.hackatimeRanges).toEqual([
      {
        name: 'ducky',
        start: '2026-11-24T23:02:20.225Z',
        end: '2026-11-27T02:31:24.656Z',
      },
    ]);
  });
});

describe('sameHackatimeRanges', () => {
  const fresh = [
    {
      name: 'ducky',
      start: '2026-11-24T00:00:00.000Z',
      end: '2026-11-27T00:00:00.000Z',
    },
  ];

  it('ignores the key order Postgres JSONB hands back', () => {
    const stored = [
      {
        end: '2026-11-27T00:00:00.000Z',
        name: 'ducky',
        start: '2026-11-24T00:00:00.000Z',
      },
    ];
    expect(sameHackatimeRanges(stored, fresh)).toBe(true);
  });

  it('spots a changed range or a missing list', () => {
    expect(
      sameHackatimeRanges(
        [{ ...fresh[0], end: '2026-11-28T00:00:00.000Z' }],
        fresh,
      ),
    ).toBe(false);
    expect(sameHackatimeRanges(null, fresh)).toBe(false);
    expect(sameHackatimeRanges(null, null)).toBe(true);
  });
});

describe('formatJustification', () => {
  it('is null without a review or with nothing in it', () => {
    expect(formatJustification(null)).toBeNull();
    expect(
      formatJustification({ result: 'pass', note: '  ', fields: {}, at: '' }),
    ).toBeNull();
  });
});

describe('outcomeFor', () => {
  it('approves an approved ship', () => {
    expect(
      outcomeFor({
        approvalStatus: 'approved',
        reviewPassed: true,
        hoursJustification: 'Nice work',
      }),
    ).toEqual({ status: 'approved' });
  });

  it('rejects a reviewer-rejected ship with the feedback as the reason', () => {
    expect(
      outcomeFor({
        approvalStatus: 'rejected',
        reviewPassed: false,
        hoursJustification: '  Add a README  ',
      }),
    ).toEqual({ status: 'rejected', reason: 'Add a README' });
  });

  it('always sends a reason with a rejection', () => {
    expect(
      outcomeFor({
        approvalStatus: 'rejected',
        reviewPassed: false,
        hoursJustification: null,
      }),
    ).toEqual({ status: 'rejected', reason: 'Rejected by a Taiyaki reviewer' });
  });

  it.each([
    { approvalStatus: 'pending', reviewPassed: null },
    { approvalStatus: 'pending', reviewPassed: true },
    { approvalStatus: 'rejected', reviewPassed: true },
    { approvalStatus: 'rejected', reviewPassed: null },
  ])('sends nothing for %o', (submission) => {
    expect(outcomeFor({ ...submission, hoursJustification: null })).toBeNull();
  });
});
