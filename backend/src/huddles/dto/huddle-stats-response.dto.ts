import { ApiProperty } from '@nestjs/swagger';

export class HuddleDailyEntry {
  @ApiProperty({ description: 'Eastern-time date, YYYY-MM-DD' })
  date: string;

  @ApiProperty()
  seconds: number;
}

export class HuddlePersonFields {
  @ApiProperty()
  slackUserId: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Taiyaki user, if the Slack account is linked to one',
  })
  userId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Slack display name',
  })
  displayName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'First and last name from the Taiyaki account',
  })
  fullName: string | null;
}

export class HuddleLiveEntry extends HuddlePersonFields {
  @ApiProperty({ type: String, format: 'date-time' })
  joinedAt: Date;
}

export class HuddleLeaderboardEntry extends HuddlePersonFields {
  @ApiProperty()
  rank: number;

  @ApiProperty()
  seconds: number;

  @ApiProperty()
  sessions: number;

  @ApiProperty({ type: String, format: 'date-time' })
  lastSeenAt: Date;
}

export class HuddleOverviewResponse {
  @ApiProperty({
    description:
      'False when SLACK_HUDDLE_CHANNEL or the Slack client token is unset',
  })
  trackingEnabled: boolean;

  @ApiProperty({ type: String, nullable: true })
  channelId: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Rolling window in days; null is all time',
  })
  days: number | null;

  @ApiProperty()
  totalSeconds: number;

  @ApiProperty()
  participantCount: number;

  @ApiProperty()
  sessionCount: number;

  @ApiProperty({ type: [HuddleLiveEntry] })
  live: HuddleLiveEntry[];

  @ApiProperty({ type: [HuddleLeaderboardEntry] })
  leaderboard: HuddleLeaderboardEntry[];

  @ApiProperty({ type: [HuddleDailyEntry] })
  daily: HuddleDailyEntry[];

  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
    description: 'Seconds by [weekday, 0 = Monday][hour 0–23], Eastern time',
  })
  hourOfWeek: number[][];
}

export class HuddleSessionEntry {
  @ApiProperty({ type: String, format: 'date-time' })
  joinedAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'When they left, or the last time they were seen',
  })
  endedAt: Date;

  @ApiProperty()
  seconds: number;

  @ApiProperty({ description: 'Still in the huddle' })
  live: boolean;
}

export class HuddleUserStatsResponse extends HuddlePersonFields {
  @ApiProperty({ type: Number, nullable: true })
  days: number | null;

  @ApiProperty({ description: 'Locked-in seconds in the window' })
  totalSeconds: number;

  @ApiProperty({
    description:
      'Every second in the huddle in the window, locked in or not (plain huddle time is only recorded from when this was added)',
  })
  inHuddleSeconds: number;

  @ApiProperty()
  sessionCount: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Rank in the same window; null if no time',
  })
  rank: number | null;

  @ApiProperty({ type: [HuddleDailyEntry] })
  daily: HuddleDailyEntry[];

  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
  })
  hourOfWeek: number[][];

  @ApiProperty({
    type: [HuddleSessionEntry],
    description: 'Most recent 50 sessions in the window',
  })
  recentSessions: HuddleSessionEntry[];
}
