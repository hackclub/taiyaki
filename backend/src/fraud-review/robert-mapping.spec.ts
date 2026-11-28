import {
  buildSubmitPayload,
  externalIdFor,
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
    trustScore: null,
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
    trustScore: 8,
    note: 'Steady heartbeats, commits match.',
    fields: { deflateHours: 1.5, aiHeavy: false, empty: '' },
    at: '2026-11-21T15:04:11.000Z',
  };

  it('has no verdict while awaiting review', () => {
    expect(verdictFrom(robertProject({}))).toBeNull();
  });

  it.each(['awaiting_outcome', 'decided'] as const)(
    'passes a project scored above 4 (%s)',
    (state) => {
      expect(
        verdictFrom(robertProject({ state, trustScore: 8, review })),
      ).toEqual({
        passed: true,
        trustScore: 8,
        justification:
          'Steady heartbeats, commits match.\n\ndeflateHours: 1.5\naiHeavy: no',
      });
    },
  );

  it('fails a fraud rejection', () => {
    const verdict = verdictFrom(
      robertProject({
        state: 'rejected_fraud',
        trustScore: 2,
        review: { ...review, trustScore: 2, fields: {} },
      }),
    );
    expect(verdict?.passed).toBe(false);
    expect(verdict?.trustScore).toBe(2);
  });

  it('fails a score of 4 or below even if the state disagrees', () => {
    const verdict = verdictFrom(
      robertProject({
        state: 'decided',
        review: { ...review, trustScore: 4 },
      }),
    );
    expect(verdict?.passed).toBe(false);
  });
});

describe('formatJustification', () => {
  it('is null without a review or with nothing in it', () => {
    expect(formatJustification(null)).toBeNull();
    expect(
      formatJustification({ trustScore: 9, note: '  ', fields: {}, at: '' }),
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
