import { ApiProperty } from '@nestjs/swagger';

// Admin-only shapes for /api/admin/devlogs. Admins see everything about a
// devlog, including its author's real name and email and the hidden
// (soft-deleted) rows; none of this is reachable by users or reviewers.

export class AdminDevlogDailyEntry {
  @ApiProperty({ description: 'Eastern-time date, YYYY-MM-DD' })
  date: string;

  @ApiProperty()
  count: number;
}

export class AdminDevlogTopAuthor {
  @ApiProperty()
  userId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Display name the user set in their profile',
  })
  displayName: string | null;

  @ApiProperty({ description: 'First and last name from Hack Club Auth' })
  fullName: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;

  @ApiProperty()
  count: number;

  @ApiProperty({ type: String, format: 'date-time' })
  lastPostedAt: Date;
}

export class AdminDevlogTopProject {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  ownerUserId: number;

  @ApiProperty()
  ownerName: string;

  @ApiProperty()
  count: number;

  @ApiProperty({ type: String, format: 'date-time' })
  lastPostedAt: Date;
}

export class AdminDevlogCoverage {
  @ApiProperty({ description: 'Projects that are not deleted' })
  liveProjects: number;

  @ApiProperty({ description: 'Of those, how many have at least one devlog' })
  withDevlog: number;

  @ApiProperty({ description: 'Live projects with at least one submission' })
  submittedProjects: number;

  @ApiProperty({ description: 'Of those, how many have at least one devlog' })
  submittedWithDevlog: number;
}

export class AdminDevlogStatsResponse {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Rolling window in days; null is all time',
  })
  days: number | null;

  @ApiProperty({
    description:
      'Live devlogs posted in the window (the devlog and its project are not deleted)',
  })
  totalDevlogs: number;

  @ApiProperty({
    description:
      'Devlogs posted in the window that are now deleted, or whose project is',
  })
  deletedDevlogs: number;

  @ApiProperty({ description: 'Live devlogs posted in the last 24 hours' })
  last24h: number;

  @ApiProperty({ description: 'Distinct authors in the window' })
  authorCount: number;

  @ApiProperty({ description: 'Distinct projects in the window' })
  projectCount: number;

  @ApiProperty({ type: Number, nullable: true })
  avgPerProject: number | null;

  @ApiProperty({ type: Number, nullable: true })
  avgPerAuthor: number | null;

  @ApiProperty({ description: 'Devlogs with at least one screenshot' })
  withImages: number;

  @ApiProperty({ description: 'Devlogs with a video clip' })
  withVideo: number;

  @ApiProperty({ description: 'Devlogs with neither screenshots nor a clip' })
  withoutMedia: number;

  @ApiProperty({ description: 'Screenshots across all devlogs in the window' })
  imageCount: number;

  @ApiProperty({ type: Number, nullable: true })
  avgWords: number | null;

  @ApiProperty({ type: Number, nullable: true })
  medianWords: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Median tracked Hackatime hours between a devlog and the previous one on the same project',
  })
  medianHoursBetween: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Median days between a devlog and the previous one on the same project',
  })
  medianDaysBetween: number | null;

  @ApiProperty({
    type: AdminDevlogCoverage,
    description: 'All time, regardless of the window',
  })
  coverage: AdminDevlogCoverage;

  @ApiProperty({ type: [AdminDevlogDailyEntry] })
  daily: AdminDevlogDailyEntry[];

  @ApiProperty({ type: [AdminDevlogTopAuthor] })
  topAuthors: AdminDevlogTopAuthor[];

  @ApiProperty({ type: [AdminDevlogTopProject] })
  topProjects: AdminDevlogTopProject[];
}

export class AdminDevlogProject {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Fraud check: null not reviewed, true passed, false failed',
  })
  joeFraudPassed: boolean | null;

  @ApiProperty()
  permReject: boolean;

  @ApiProperty({
    description: 'Submission count; the public page opens at the first one',
  })
  submissionCount: number;

  @ApiProperty({ description: 'Has an approved submission' })
  shipped: boolean;
}

export class AdminDevlogAuthor {
  @ApiProperty()
  userId: number;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  lastName: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  slackUserId: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;

  @ApiProperty()
  banned: boolean;
}

export class AdminDevlogItem {
  @ApiProperty()
  devlogId: number;

  @ApiProperty({ description: 'Markdown' })
  content: string;

  @ApiProperty({ type: [String], description: 'Screenshots, in posted order' })
  imageUrls: string[];

  @ApiProperty({ type: String, nullable: true })
  videoUrl: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "Project's tracked Hackatime hours when this was posted",
  })
  hackatimeHours: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Tracked hours since the previous live devlog on the project; null for the first one or when either snapshot is missing',
  })
  hoursSincePrevious: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "1-based position in the project's live devlogs; null when hidden",
  })
  position: number | null;

  @ApiProperty({ description: 'Live devlogs on the project' })
  projectDevlogCount: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;

  @ApiProperty({ type: AdminDevlogProject })
  project: AdminDevlogProject;

  @ApiProperty({ type: AdminDevlogAuthor })
  author: AdminDevlogAuthor;
}

export class AdminDevlogListResponse {
  @ApiProperty({ type: [AdminDevlogItem] })
  items: AdminDevlogItem[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;
}
