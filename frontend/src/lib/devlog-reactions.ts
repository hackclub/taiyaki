// How each devlog reaction kind is drawn in the explore feed. The kinds and
// their order come from the backend (explore/devlog-social.ts); one it doesn't
// know shows its name.
export const REACTION_EMOJI: Record<string, { emoji: string; label: string }> = {
	heart: { emoji: '❤️', label: 'heart' },
	fire: { emoji: '🔥', label: 'fire' },
	eyes: { emoji: '👀', label: 'eyes' },
	sparkles: { emoji: '✨', label: 'sparkles' },
	fish: { emoji: '🐟', label: 'fish' },
};

export const reactionEmoji = (kind: string) => REACTION_EMOJI[kind]?.emoji ?? kind;
export const reactionLabel = (kind: string) => REACTION_EMOJI[kind]?.label ?? kind;
