/**
 * The Approved Projects record (Unified YSWS template) Taiyaki writes when a
 * ship is paid out. Pure, so the tier 2 review page can show exactly what will
 * be written before anyone approves it. AirtableService.createApprovedProject
 * builds the real record with the same function.
 */

/** Field name for the justification cell, shared by the write and reverse-read paths. */
export const JUSTIFICATION_FIELD =
  'Optional - Override Hours Spent Justification';

/** Hours the record pays: only the new hours when a ship updates an approved project. */
export const HOURS_FIELD = 'Optional - Override Hours Spent';

/** Date field (YYYY-MM-DD, UTC) for when the ship was approved. */
export const APPROVED_AT_FIELD = 'Approved At';

/** URL field linking the Airtable row back to the project in the admin app. */
export const ADMIN_LINK_FIELD = 'Admin Project Link';

export interface ApprovedProjectData {
  user: {
    firstName: string;
    lastName: string;
    email: string;
    birthday: Date | null;
    addressLine1: string | null;
    addressLine2?: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    zipCode: string | null;
  };
  project: {
    playableUrl: string;
    repoUrl: string;
    screenshotUrl: string;
    /** Hours this record pays: the new hours over the last approved ship. */
    approvedHours: number;
    hoursJustification: string;
    description?: string;
    projectType?: string;
    reviewedByName?: string;
    adminProjectLink?: string;
  };
}

/** The GitHub account in a github.com repo URL, or '' for anything else. */
export function githubUsernameFrom(repoUrl: string | null | undefined): string {
  const trimmed = repoUrl?.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (
      url.hostname !== 'github.com' &&
      !url.hostname.endsWith('.github.com')
    ) {
      return '';
    }
    return url.pathname.split('/').filter(Boolean)[0] ?? '';
  } catch {
    return '';
  }
}

/**
 * The record's fields. `screenshotUrl` is passed in because the real write
 * first resolves the CDN redirect (Airtable can't follow it), while a preview
 * shows the stored URL as is.
 */
export function buildApprovedProjectFields(
  data: ApprovedProjectData,
  opts: { screenshotUrl: string; approvedAt: Date; screenshotFilename: string },
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    'First Name': data.user.firstName,
    'Last Name': data.user.lastName,
    Email: data.user.email,
    // Empty only for users with no birthday on file; Airtable gets '' then.
    Birthday: data.user.birthday?.toISOString().split('T')[0] ?? '',
    'Address (Line 1)': data.user.addressLine1,
    'Address (Line 2)': data.user.addressLine2 || '',
    City: data.user.city,
    'State / Province': data.user.state,
    Country: data.user.country,
    'ZIP / Postal Code': data.user.zipCode,
    'Playable URL': data.project.playableUrl,
    'Code URL': data.project.repoUrl,
    Screenshot: [
      { url: opts.screenshotUrl, filename: opts.screenshotFilename },
    ],
    [HOURS_FIELD]: data.project.approvedHours,
    [JUSTIFICATION_FIELD]: data.project.hoursJustification,
    [APPROVED_AT_FIELD]: opts.approvedAt.toISOString().split('T')[0],
  };

  const githubUsername = githubUsernameFrom(data.project.repoUrl);
  if (githubUsername) fields['GitHub Username'] = githubUsername;
  if (data.project.description)
    fields['Description'] = data.project.description;
  if (data.project.projectType)
    fields['Project Type'] = data.project.projectType;
  if (data.project.reviewedByName) {
    fields['Reviewed By'] = data.project.reviewedByName;
  }
  if (data.project.adminProjectLink) {
    fields[ADMIN_LINK_FIELD] = data.project.adminProjectLink;
  }
  return fields;
}
