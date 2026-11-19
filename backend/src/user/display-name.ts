import { BadRequestException } from '@nestjs/common';

/**
 * The name other players see: on explore, the public project page, the
 * referrals list and the user's own sign. It's cosmetic only — Unified,
 * shipping and Airtable use the real firstName/lastName from Hack Club Auth.
 *
 * Long enough for a normal name or handle, short enough that the sign, the
 * profile window title and the "by …" tags in explore don't break.
 */
export const DISPLAY_NAME_MAX_LENGTH = 24;

// Characters that are invisible or reorder text: control and format
// characters (zero width spaces, bidi overrides and isolates, the BOM…),
// lone surrogates and private use. They'd let a name look empty or
// impersonate someone else. The zero width joiner is a format character too,
// but emoji sequences need it, so it's dropped before this check.
const HIDDEN_CHARS = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
const ZERO_WIDTH_JOINER = String.fromCharCode(0x200d);

// "Zalgo" text: stacks of combining marks that spill over the lines around it.
// Real scripts need at most a couple in a row.
const STACKED_MARKS = /\p{M}{3,}/u;

/**
 * Tidies and checks a display name from the profile window. An empty name
 * means "go back to my Slack name" and becomes null.
 */
export function normalizeDisplayName(raw: string | null | undefined) {
  const name = (raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) return null;

  if (name.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new BadRequestException(
      `Display name can be at most ${DISPLAY_NAME_MAX_LENGTH} characters`,
    );
  }
  if (
    HIDDEN_CHARS.test(name.replaceAll(ZERO_WIDTH_JOINER, '')) ||
    STACKED_MARKS.test(name)
  ) {
    throw new BadRequestException(
      'Display name has characters that can’t be shown',
    );
  }
  return name;
}

/**
 * The name to show for a user: the one they set in their profile, else their
 * Slack display name (`slackNames`, from SlackService.getDisplayNames), else
 * `fallback` (callers pass a first name only where one was already shown).
 */
export function resolveDisplayName(
  user: { displayName: string | null; slackUserId: string | null },
  slackNames: Map<string, string>,
  fallback: string | null = null,
): string | null {
  return (
    user.displayName ||
    (user.slackUserId ? slackNames.get(user.slackUserId) : null) ||
    fallback ||
    null
  );
}

/**
 * A first name fit to show, or null. 'Temporary' is the placeholder name
 * before onboarding fills it in.
 */
export function firstNameOrNull(firstName: string | null): string | null {
  const name = firstName?.trim();
  return name && name !== 'Temporary' ? name : null;
}

/**
 * Slack IDs worth looking up for `users`: only those without their own
 * display name, so a custom name skips the Slack call.
 */
export function slackIdsNeedingNames(
  users: { displayName: string | null; slackUserId: string | null }[],
): string[] {
  return [
    ...new Set(
      users
        .filter((u) => !u.displayName && u.slackUserId)
        .map((u) => u.slackUserId),
    ),
  ];
}
