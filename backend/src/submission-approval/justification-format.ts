/**
 * Pieces of the Airtable ship justification that Hack Club's payout rules
 * require: the Taiyaki reviewer's name and comments, the user's Hackatime ID,
 * and every Hackatime project with the dates its time was tracked. Pure, so
 * the format is unit tested (justification-format.spec.ts).
 */
import type { HackatimeRange } from '../fraud-review/robert-mapping';

/** A person as the justification names them. */
export interface JustificationPerson {
  name: string | null;
  slackId: string | null;
}

/** One Hackatime project and the dates its time was tracked for this ship. */
export interface HackatimeProjectDates {
  name: string;
  start: string;
  end: string;
  /** True when the dates came from Robert's spans, false for the ship window. */
  fromRobert: boolean;
  /** Robert reported spans but none for this project: no time in the window. */
  noTime: boolean;
}

/** `2026-11-24` (UTC) from a Date or ISO string. */
export function isoDay(value: Date | string): string {
  return new Date(value).toISOString().split('T')[0];
}

/** "Tia Reviewer (@/U0TIA0001)", falling back to whichever part is known. */
export function personRef(person: JustificationPerson | null): string {
  const name = person?.name?.trim();
  const slack = person?.slackId?.trim();
  if (name && slack) return `${name} (@/${slack})`;
  if (name) return name;
  if (slack) return `@/${slack}`;
  return 'unknown';
}

/**
 * Every linked Hackatime project with the dates its time was tracked: the
 * first and last heartbeat Robert credited for this ship, or the ship's
 * window (last approved ship, or the event start, to this ship) when Robert
 * has nothing for that project. When Robert did report spans but none for a
 * project, that project had no credited time in the window (`noTime`).
 */
export function hackatimeProjectDates(
  projects: string[],
  robertRanges: HackatimeRange[] | null,
  window: { start: Date; end: Date },
): HackatimeProjectDates[] {
  const ranges = new Map((robertRanges ?? []).map((r) => [r.name, r]));
  const names = [...new Set(projects.map((p) => p.trim()).filter(Boolean))];
  return names.map((name) => {
    const range = ranges.get(name);
    return range
      ? {
          name,
          start: range.start,
          end: range.end,
          fromRobert: true,
          noTime: false,
        }
      : {
          name,
          start: window.start.toISOString(),
          end: window.end.toISOString(),
          fromRobert: false,
          noTime: robertRanges !== null,
        };
  });
}

/**
 * The reviewer block: who did the Taiyaki review, when, and what they wrote.
 *
 *   Taiyaki review by Tia Reviewer (@/U0TIA0001) on 2026-12-01:
 *   Solid project, checked the timelapses.
 */
export function reviewerLines(
  reviewer: JustificationPerson | null,
  reviewedAt: Date | null,
  comments: string,
): string[] {
  const when = reviewedAt ? ` on ${isoDay(reviewedAt)}` : '';
  const text = comments.trim();
  return text
    ? [`Taiyaki review by ${personRef(reviewer)}${when}:`, text]
    : [`Taiyaki review by ${personRef(reviewer)}${when} (no comments).`];
}

/**
 * The Hackatime block:
 *
 *   Hackatime user ID: 4242
 *   Hackatime projects: blocky (2026-11-24 to 2026-11-27), blocky-api (2026-11-20 to 2026-11-26)
 *
 * A project with no credited time shows "(no time between <start> and <end>)".
 */
export function hackatimeLines(
  hackatimeUserId: string | null,
  projects: HackatimeProjectDates[],
): string[] {
  const list = projects
    .map((p) =>
      p.noTime
        ? `${p.name} (no time between ${isoDay(p.start)} and ${isoDay(p.end)})`
        : `${p.name} (${isoDay(p.start)} to ${isoDay(p.end)})`,
    )
    .join(', ');
  return [
    `Hackatime user ID: ${hackatimeUserId?.trim() || 'not linked'}`,
    `Hackatime projects: ${list || 'none linked'}`,
  ];
}

/** The justification's line about the Fraud Squad's review. */
export function fraudReviewLine(review: {
  joeProjectId: string;
  reviewedAt: Date;
  couldNotReview: boolean;
}): string {
  const day = isoDay(review.reviewedAt);
  return review.couldNotReview
    ? `The Fraud Squad could not review this project (case ${review.joeProjectId}, ${day}), so it was checked at tier 2 instead.`
    : `Project passed fraud review (case ${review.joeProjectId}) from the Fraud Squad on ${day}.`;
}

/**
 * Lines Hack Club's payout rules need in every justification. A tier 2
 * reviewer may edit the text, but each of these must stay, with something
 * after it.
 */
export const REQUIRED_JUSTIFICATION_LINES = [
  'Taiyaki review by',
  'Hackatime user ID:',
  'Hackatime projects:',
] as const;

/** The required lines an edited justification is missing (empty when it's fine). */
export function missingJustificationLines(text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim());
  return REQUIRED_JUSTIFICATION_LINES.filter(
    (prefix) =>
      !lines.some(
        (line) =>
          line.startsWith(prefix) && line.slice(prefix.length).trim() !== '',
      ),
  );
}
