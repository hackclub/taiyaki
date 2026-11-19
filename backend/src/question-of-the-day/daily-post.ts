import { formatDuration } from '../huddles/huddle-time';

export interface LockedInFriend {
  slackUserId: string;
  seconds: number;
}

export interface PostSong {
  title: string;
  artist: string | null;
  link: string;
}

export interface Yapper {
  slackUserId: string;
  count: number;
}

export interface DailyPostParts {
  /** null when huddle tracking is off, which leaves that part out. */
  friends: LockedInFriend[] | null;
  /** The week's top message senders; empty or null leaves that part out. */
  yappers?: Yapper[] | null;
  song: PostSong | null;
  question: string | null;
}

/**
 * shoku!'s daily post in the Taiyaki channel: the week's top huddlers and
 * yappers, the song of the day, then the question of the day. Any part can be
 * missing; with nothing to say this returns null.
 */
export function dailyPostText({
  friends,
  yappers,
  song,
  question,
}: DailyPostParts): string | null {
  if (!friends?.length && !yappers?.length && !song && !question) return null;

  const lines = ['hi, shoku here (˵ •̀ ᴗ - ˵ ) ✧'];

  if (friends?.length) {
    lines.push(
      'so far this week, our most locked in friends are...',
      `${listOf(friends.map((f) => `<@${f.slackUserId}> (${formatDuration(f.seconds)})`))}!`,
      'WOW! either you are super locked in or you fell asleep in huddle...hehehe',
    );
  } else if (friends) {
    lines.push(
      "nobody's been in the huddle yet this week...come lock in with us hehe",
    );
  }

  if (yappers?.length) {
    // Only the first count says "messages": "@a (212 messages), @b (190)…".
    const names = yappers.map(
      (y, i) =>
        `<@${y.slackUserId}> (${y.count.toLocaleString('en-US')}${i === 0 ? (y.count === 1 ? ' message' : ' messages') : ''})`,
    );
    lines.push(
      '',
      "and as for our taiyaki yappers, we've got:",
      `${listOf(names)}...holy moly`,
    );
  }

  const middle: string[] = [];
  if (song) {
    const title = `<${song.link}|${escape(song.title).replace(/\|/g, '¦')}>`;
    middle.push(
      song.artist
        ? `la la la. give ${title} a listen today, it's by *${escape(song.artist)}*!`
        : `la la la. give ${title} a listen today!`,
    );
  }
  if (question) {
    const lead = song || friends ? "and here's" : "here's";
    middle.push(`${lead} our question of the day: ${question}`);
  }
  if (middle.length) lines.push('', ...middle);

  lines.push(
    '',
    question
      ? "yay! i think that's it. respond in thread now hehe (ﾉ´ヮ´)ﾉ*:･ﾟ✧"
      : "yay! i think that's it. (ﾉ´ヮ´)ﾉ*:･ﾟ✧",
    'byeee aaa',
  );
  return lines.join('\n');
}

/** "a", "a and b", "a, b, and c". */
function listOf(items: string[]): string {
  if (items.length <= 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** Slack mrkdwn treats &, < and > as control characters. */
function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
