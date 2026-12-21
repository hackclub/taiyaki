import {
  fraudReviewLine,
  hackatimeLines,
  hackatimeProjectDates,
  isoDay,
  missingJustificationLines,
  personRef,
  reviewerLines,
} from './justification-format';

describe('personRef', () => {
  it.each([
    [
      { name: 'Tia Reviewer', slackId: 'U0TIA0001' },
      'Tia Reviewer (@/U0TIA0001)',
    ],
    [{ name: 'Tia Reviewer', slackId: null }, 'Tia Reviewer'],
    [{ name: null, slackId: 'U0TIA0001' }, '@/U0TIA0001'],
    [{ name: ' ', slackId: '' }, 'unknown'],
    [null, 'unknown'],
  ])('%j → %s', (person, ref) => {
    expect(personRef(person)).toBe(ref);
  });
});

describe('reviewerLines', () => {
  const tia = { name: 'Tia Reviewer', slackId: 'U0TIA0001' };

  it('names the reviewer, the date and their comments', () => {
    expect(
      reviewerLines(
        tia,
        new Date('2026-12-01T09:30:00Z'),
        '  Solid project, checked the timelapses. ',
      ),
    ).toEqual([
      'Taiyaki review by Tia Reviewer (@/U0TIA0001) on 2026-12-01:',
      'Solid project, checked the timelapses.',
    ]);
  });

  it('says so when there are no comments', () => {
    expect(reviewerLines(tia, null, '  ')).toEqual([
      'Taiyaki review by Tia Reviewer (@/U0TIA0001) (no comments).',
    ]);
  });
});

describe('hackatimeProjectDates', () => {
  const window = {
    start: new Date('2026-11-01T00:00:00Z'),
    end: new Date('2026-11-29T06:08:48Z'),
  };

  it("uses Robert's dates per project and the ship window for the rest", () => {
    expect(
      hackatimeProjectDates(
        ['blocky', ' blocky ', 'blocky-api', ''],
        [
          {
            name: 'blocky',
            start: '2026-11-24T23:02:20.225Z',
            end: '2026-11-27T02:31:24.656Z',
          },
        ],
        window,
      ),
    ).toEqual([
      {
        name: 'blocky',
        start: '2026-11-24T23:02:20.225Z',
        end: '2026-11-27T02:31:24.656Z',
        fromRobert: true,
        noTime: false,
      },
      {
        name: 'blocky-api',
        start: '2026-11-01T00:00:00.000Z',
        end: '2026-11-29T06:08:48.000Z',
        fromRobert: false,
        noTime: true,
      },
    ]);
  });

  it('falls back to the window for every project without Robert data', () => {
    const dates = hackatimeProjectDates(['ducky'], null, window);
    expect(dates[0].fromRobert).toBe(false);
    expect(dates[0].noTime).toBe(false);
  });
});

describe('hackatimeLines', () => {
  it('lists the Hackatime ID and every project with its dates', () => {
    expect(
      hackatimeLines('4242', [
        {
          name: 'blocky',
          start: '2026-11-24T23:02:20.225Z',
          end: '2026-11-27T02:31:24.656Z',
          fromRobert: true,
          noTime: false,
        },
        {
          name: 'blocky-api',
          start: '2026-11-20T10:00:00.000Z',
          end: '2026-11-26T18:00:00.000Z',
          fromRobert: true,
          noTime: false,
        },
      ]),
    ).toEqual([
      'Hackatime user ID: 4242',
      'Hackatime projects: blocky (2026-11-24 to 2026-11-27), blocky-api (2026-11-20 to 2026-11-26)',
    ]);
  });

  it('marks a project Robert saw no time on', () => {
    expect(
      hackatimeLines('4242', [
        {
          name: 'old-proto',
          start: '2026-10-01T00:00:00.000Z',
          end: '2026-11-29T06:08:48.000Z',
          fromRobert: false,
          noTime: true,
        },
      ])[1],
    ).toBe(
      'Hackatime projects: old-proto (no time between 2026-10-01 and 2026-11-29)',
    );
  });

  it('says what is missing rather than leaving it blank', () => {
    expect(hackatimeLines(null, [])).toEqual([
      'Hackatime user ID: not linked',
      'Hackatime projects: none linked',
    ]);
  });
});

describe('isoDay', () => {
  it('formats in UTC', () => {
    expect(isoDay('2026-11-27T23:59:59.000Z')).toBe('2026-11-27');
    expect(isoDay(new Date('2026-11-28T00:00:00.000Z'))).toBe('2026-11-28');
  });
});

describe('missingJustificationLines', () => {
  const full = [
    'This project was approved for 7h.',
    '',
    'Taiyaki review by Tia Reviewer (@/U0TIA0001) on 2026-12-01:',
    'Physics took most of the time.',
    '',
    'Hackatime user ID: 4242',
    'Hackatime projects: pinball (2026-11-24 to 2026-11-27)',
  ].join('\n');

  it('passes a justification with every required line', () => {
    expect(missingJustificationLines(full)).toEqual([]);
  });

  it('lists what was removed', () => {
    const edited = full
      .split('\n')
      .filter((line) => !line.startsWith('Hackatime'))
      .join('\n');
    expect(missingJustificationLines(edited)).toEqual([
      'Hackatime user ID:',
      'Hackatime projects:',
    ]);
  });

  it('counts a required line left empty as missing', () => {
    expect(
      missingJustificationLines(
        full.replace(/Hackatime projects: .*/, 'Hackatime projects:   '),
      ),
    ).toEqual(['Hackatime projects:']);
  });

  it('accepts required lines with extra indentation', () => {
    expect(
      missingJustificationLines(
        full.replace('Hackatime user ID', '  Hackatime user ID'),
      ),
    ).toEqual([]);
  });
});

describe('fraudReviewLine', () => {
  const at = {
    joeProjectId: 'case-1',
    reviewedAt: new Date('2026-12-20T15:00:00.000Z'),
  };

  it('names the case a ship passed', () => {
    expect(fraudReviewLine({ ...at, couldNotReview: false })).toBe(
      'Project passed fraud review (case case-1) from the Fraud Squad on 2026-12-20.',
    );
  });

  it("never says a ship passed when it couldn't be reviewed", () => {
    const line = fraudReviewLine({ ...at, couldNotReview: true });
    expect(line).toContain('could not review');
    expect(line).not.toContain('passed');
  });
});
