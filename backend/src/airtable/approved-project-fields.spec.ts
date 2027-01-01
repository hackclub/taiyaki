import {
  ADMIN_LINK_FIELD,
  JUSTIFICATION_FIELD,
  buildApprovedProjectFields,
  githubUsernameFrom,
  type ApprovedProjectData,
} from './approved-project-fields';

const data: ApprovedProjectData = {
  user: {
    firstName: 'Orpheus',
    lastName: 'Dino',
    email: 'orpheus@example.com',
    birthday: new Date('2010-04-01T00:00:00.000Z'),
    addressLine1: '15 Falls Rd',
    addressLine2: null,
    city: 'Shelburne',
    state: 'VT',
    country: 'United States',
    zipCode: '05482',
  },
  project: {
    playableUrl: 'https://ducky.example.com',
    repoUrl: 'https://github.com/orpheus/ducky-drive',
    screenshotUrl: 'https://cdn.example.com/shot.png',
    approvedHours: 5.43,
    hoursJustification: 'This project was approved for 5h 26min.',
    projectType: 'web',
    reviewedByName: 'Kuzu Reviewer',
    adminProjectLink: 'https://taiyaki.hackclub.com/admin/projects/1272',
  },
};

const opts = {
  screenshotUrl: 'https://user-cdn.example.com/shot.png',
  approvedAt: new Date('2026-12-01T16:00:00.000Z'),
  screenshotFilename: 'screenshot.png',
};

describe('buildApprovedProjectFields', () => {
  it('builds the Approved Projects record', () => {
    expect(buildApprovedProjectFields(data, opts)).toEqual({
      'First Name': 'Orpheus',
      'Last Name': 'Dino',
      Email: 'orpheus@example.com',
      Birthday: '2010-04-01',
      'Address (Line 1)': '15 Falls Rd',
      'Address (Line 2)': '',
      City: 'Shelburne',
      'State / Province': 'VT',
      Country: 'United States',
      'ZIP / Postal Code': '05482',
      'Playable URL': 'https://ducky.example.com',
      'Code URL': 'https://github.com/orpheus/ducky-drive',
      Screenshot: [
        {
          url: 'https://user-cdn.example.com/shot.png',
          filename: 'screenshot.png',
        },
      ],
      'Optional - Override Hours Spent': 5.43,
      [JUSTIFICATION_FIELD]: 'This project was approved for 5h 26min.',
      'Approved At': '2026-12-01',
      'GitHub Username': 'orpheus',
      'Project Type': 'web',
      'Reviewed By': 'Kuzu Reviewer',
      [ADMIN_LINK_FIELD]: 'https://taiyaki.hackclub.com/admin/projects/1272',
    });
  });

  it('leaves out optional fields that are empty', () => {
    const fields = buildApprovedProjectFields(
      {
        user: { ...data.user, birthday: null },
        project: {
          ...data.project,
          repoUrl: 'https://gitlab.com/orpheus/ducky',
          projectType: undefined,
          reviewedByName: undefined,
          adminProjectLink: undefined,
        },
      },
      opts,
    );
    expect(fields.Birthday).toBe('');
    expect(fields).not.toHaveProperty('GitHub Username');
    expect(fields).not.toHaveProperty('Description');
    expect(fields).not.toHaveProperty('Project Type');
    expect(fields).not.toHaveProperty('Reviewed By');
    expect(fields).not.toHaveProperty(ADMIN_LINK_FIELD);
  });
});

describe('githubUsernameFrom', () => {
  it.each([
    ['https://github.com/orpheus/ducky', 'orpheus'],
    [' https://www.github.com/heidi ', 'heidi'],
    ['https://gitlab.com/orpheus/ducky', ''],
    ['https://github.com/', ''],
    ['not a url', ''],
    [null, ''],
  ])('%s → %j', (url, username) => {
    expect(githubUsernameFrom(url)).toBe(username);
  });
});
