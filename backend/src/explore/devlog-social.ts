/**
 * The reactions people can leave on a devlog in the explore feed. A small
 * fixed set keeps the feed calm and means there's nothing to moderate: no
 * custom emoji, and each person adds each kind at most once. The frontend
 * draws each kind as its emoji (lib/devlog-reactions.ts), in this order.
 */
export const REACTION_KINDS = [
  'heart',
  'fire',
  'eyes',
  'sparkles',
  'fish',
] as const;

export type ReactionKind = (typeof REACTION_KINDS)[number];

export const isReactionKind = (k: string): k is ReactionKind =>
  (REACTION_KINDS as readonly string[]).includes(k);

/** Longest comment, in characters (matches the column). */
export const COMMENT_MAX = 500;
