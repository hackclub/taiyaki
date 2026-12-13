import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

// ---- Requests ---------------------------------------------------------------

export class EnterJamDto {
  @ApiProperty({
    description: 'One of your shipped projects made during the jam',
  })
  @IsInt()
  projectId: number;
}

export class JoinJamTeamDto {
  @ApiProperty({
    description:
      "Your own shipped jam project with the same repo and playable link as the team's entry",
  })
  @IsInt()
  projectId: number;
}

/** 1–5 stars in each category. Sending it again changes your vote. */
export class JamVoteDto {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  fun: number;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  art: number;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  theme: number;
}

// ---- Responses: user --------------------------------------------------------

export class JamStars {
  @ApiProperty()
  fun: number;

  @ApiProperty()
  art: number;

  @ApiProperty()
  theme: number;
}

export class JamDates {
  @ApiProperty({ type: String, format: 'date-time' })
  jamStart: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  submissionsClose: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  votingEnd: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  closingCeremonies: Date;
}

/** A project of yours that's on, or has asked to join, someone's team. */
export class JamMembership {
  @ApiProperty()
  memberId: number;

  @ApiProperty({ description: "The team's entry" })
  entryId: number;

  @ApiProperty({
    description: 'False while waiting for someone on the team to accept',
  })
  accepted: boolean;

  @ApiProperty({
    description: "The title the team's game goes by in the gallery",
  })
  teamGameTitle: string;
}

/** One of your projects made during the jam, and whether it can be entered. */
export class JamMyProject {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiProperty({
    description: 'Shipped: submitted for review at least once',
  })
  shipped: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'The entry it counts under: its own, or the team it joined (once accepted)',
  })
  entryId: number | null;

  @ApiPropertyOptional({ type: JamMembership, nullable: true })
  membership: JamMembership | null;
}

export class JamTeamMemberInfo {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Null for the person who entered the game first',
  })
  memberId: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  displayName: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  avatarUrl: string | null;

  @ApiProperty({ description: 'Their own copy of the game' })
  projectTitle: string;

  @ApiProperty({
    description: 'False for a request to join nobody has accepted yet',
  })
  accepted: boolean;

  @ApiProperty()
  you: boolean;
}

/** The team you're on, with any requests to join it. */
export class JamTeam {
  @ApiProperty()
  entryId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  maxSize: number;

  @ApiProperty()
  full: boolean;

  @ApiProperty({ type: [JamTeamMemberInfo] })
  members: JamTeamMemberInfo[];
}

export class JamStatus {
  @ApiProperty({ enum: ['before', 'submissions', 'voting', 'closed'] })
  phase: string;

  @ApiProperty({ type: JamDates })
  dates: JamDates;

  @ApiProperty({
    type: [JamMyProject],
    description:
      'Your projects created during the jam (not deleted or permanently rejected)',
  })
  projects: JamMyProject[];

  @ApiPropertyOptional({
    type: JamTeam,
    nullable: true,
    description: "The entry you're on (on your own it's a team of one)",
  })
  team: JamTeam | null;

  @ApiProperty({
    description:
      "Whether you can vote now: it is the voting phase and you're on an entry",
  })
  canVote: boolean;

  @ApiProperty({
    description: "Whether you're on an entry, alone or as a team",
  })
  participant: boolean;
}

/** The project of an entry: only what its public page shows. */
export class JamEntryProject {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  repoUrl: string | null;
}

export class JamAuthor {
  @ApiPropertyOptional({ type: String, nullable: true })
  displayName: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  avatarUrl: string | null;
}

/** A gallery entry. No vote totals: voters only ever see their own stars. */
export class JamGalleryEntry {
  @ApiProperty()
  entryId: number;

  @ApiProperty({ type: JamEntryProject })
  project: JamEntryProject;

  @ApiProperty({
    type: [JamAuthor],
    description:
      'Everyone on the team, the person who entered it first leading',
  })
  authors: JamAuthor[];

  @ApiProperty({ description: "Whether you're on this game's team" })
  mine: boolean;

  @ApiPropertyOptional({
    type: JamStars,
    nullable: true,
    description: 'Your own vote on it, if any',
  })
  myVote: JamStars | null;
}

export class JamEntryResponse {
  @ApiProperty()
  entryId: number;

  @ApiProperty()
  projectId: number;
}

export class JamTeamMemberResponse {
  @ApiProperty()
  memberId: number;

  @ApiProperty()
  accepted: boolean;
}

export class JamTeamRemoveResponse {
  @ApiProperty()
  memberId: number;

  @ApiProperty()
  removed: boolean;
}

export class JamVoteResponse {
  @ApiProperty()
  entryId: number;

  @ApiPropertyOptional({ type: JamStars, nullable: true })
  myVote: JamStars | null;
}

// ---- Responses: admin -------------------------------------------------------

export class JamCategoryResult {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Plain mean; null with no votes',
  })
  average: number | null;

  @ApiProperty({ description: 'Bayesian average' })
  score: number;
}

export class JamLeaderboardRow {
  @ApiProperty()
  rank: number;

  @ApiProperty()
  entryId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  repoUrl: string | null;

  @ApiProperty({ description: 'Who entered it (now, if they handed it on)' })
  userId: number;

  @ApiProperty({ type: [Number], description: 'Everyone on the team' })
  teamUserIds: number[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "The team's display names, comma-separated",
  })
  displayName: string | null;

  @ApiProperty({ description: "The team's real names, comma-separated" })
  fullName: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  slackUserId: string | null;

  @ApiProperty()
  votes: number;

  @ApiProperty({ type: JamCategoryResult })
  overall: JamCategoryResult;

  @ApiProperty({ type: JamCategoryResult })
  fun: JamCategoryResult;

  @ApiProperty({ type: JamCategoryResult })
  art: JamCategoryResult;

  @ApiProperty({ type: JamCategoryResult })
  theme: JamCategoryResult;

  @ApiProperty({ type: String, format: 'date-time' })
  enteredAt: Date;
}

export class JamLeaderboard {
  @ApiProperty({ enum: ['before', 'submissions', 'voting', 'closed'] })
  phase: string;

  @ApiProperty({ type: JamDates })
  dates: JamDates;

  @ApiProperty({
    description:
      'm: how many imaginary votes at the overall mean each entry starts with',
  })
  priorWeight: number;

  @ApiProperty({ description: 'C: the mean overall rating across every vote' })
  globalMean: number;

  @ApiProperty()
  totalVotes: number;

  @ApiProperty({ description: 'Distinct people who voted' })
  voters: number;

  @ApiProperty({ type: [JamLeaderboardRow] })
  rows: JamLeaderboardRow[];

  @ApiProperty({ description: 'Whether the Airtable copy is configured' })
  airtableEnabled: boolean;
}

export class JamSyncResponse {
  @ApiProperty()
  created: number;

  @ApiProperty()
  updated: number;

  @ApiProperty()
  failed: number;
}
