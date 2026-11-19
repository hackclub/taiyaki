import { formatDuration } from '../huddles/huddle-time';

export interface LockedInFriend {
  slackUserId: string;
  seconds: number;
}

/**
 * shoku!'s daily post in the Taiyaki channel: the week's top huddlers, then
 * the question of the day. `friends` is null when huddle tracking is off, which
 * leaves that part out. With nothing to say this returns null.
 */
export function dailyPostText(
  friends: LockedInFriend[] | null,
  question: string | null,
): string | null {
  if (!friends?.length && !question) return null;

  const lines = ['hi, shoku here (˵ •̀ ᴗ - ˵ ) ✧'];

  if (friends === null) {
    // Tracking is off: say nothing about the huddle.
  } else if (friends.length) {
    lines.push(
      'so far this week, our most locked in friends are...',
      `${listOf(friends.map((f) => `<@${f.slackUserId}> (${formatDuration(f.seconds)})`))}!`,
      'WOW! either you are super locked in or you fell asleep in huddle...hehehe',
    );
  } else {
    lines.push(
      "nobody's been in the huddle yet this week...come lock in with us hehe",
    );
  }

  if (question) {
    if (friends !== null) lines.push('');
    lines.push(
      `${friends === null ? "here's" : "and here's"} our question of the day: ${question}`,
      "yay! i think that's it. respond in thread now hehe (ﾉ´ヮ´)ﾉ*:･ﾟ✧",
    );
  } else {
    lines.push('', "yay! i think that's it. (ﾉ´ヮ´)ﾉ*:･ﾟ✧");
  }

  lines.push('byeee aaa');
  return lines.join('\n');
}

/** "a", "a and b", "a, b, and c". */
function listOf(items: string[]): string {
  if (items.length <= 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}
