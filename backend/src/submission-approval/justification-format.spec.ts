import {
  hackatimeLines,
  hackatimeProjectDates,
  isoDay,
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
