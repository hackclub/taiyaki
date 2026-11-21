import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** The project a feed item belongs to: only what its public page shows. */
export class ExploreProjectRef {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiProperty({
    description:
      "Whether the project's public page is open (it has at least one submission). Drafts have none, so there's nothing to link to.",
  })
  hasPage: boolean;
}

/**
 * The author: the display name they set in their profile, else their Slack
 * display name, else their first name. Null when none of those exist.
 */
export class ExploreAuthor {
  @ApiPropertyOptional({ type: String, nullable: true })
  displayName: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Their Slack profile picture via Cachet; null when they have no linked Slack',
  })
  avatarUrl: string | null;
}

/** One kind of reaction on a devlog: how many, and whether you added it. */
export class ExploreReaction {
  @ApiProperty({ enum: ['heart', 'fire', 'eyes', 'sparkles', 'fish'] })
  kind: string;

  @ApiProperty()
  count: number;

  @ApiProperty({ description: 'Whether the signed-in user added this one' })
  mine: boolean;
}

/** The reaction counts after adding or removing one. */
export class ExploreReactionsResponse {
  @ApiProperty({ type: [ExploreReaction] })
  reactions: ExploreReaction[];
}

export class ExploreComment {
  @ApiProperty()
  commentId: number;

  @ApiProperty()
  body: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: () => ExploreAuthor })
  author: ExploreAuthor;

  @ApiProperty({
    description:
      'Whether the signed-in user can delete it: their own, or any if they are an admin or reviewer',
  })
  canDelete: boolean;
}

export class ExploreDevlog {
  @ApiProperty()
  devlogId: number;

  @ApiProperty()
  content: string;

  @ApiProperty({ type: [String], description: 'Screenshots, in posted order' })
  imageUrls: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  videoUrl: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: ExploreProjectRef })
  project: ExploreProjectRef;

  @ApiProperty({ type: ExploreAuthor })
  author: ExploreAuthor;

  @ApiProperty({
    type: [ExploreReaction],
    description: 'Every reaction kind, in display order, even at 0',
  })
  reactions: ExploreReaction[];

  @ApiProperty()
  commentCount: number;
}

export class ExploreDevlogPage {
  @ApiProperty({ type: [ExploreDevlog] })
  items: ExploreDevlog[];

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null at the end',
  })
  nextCursor: number | null;
}

export class ExploreProject {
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

  @ApiProperty()
  devlogCount: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: ExploreAuthor })
  author: ExploreAuthor;
}

export class ExploreProjectPage {
  @ApiProperty({ type: [ExploreProject] })
  items: ExploreProject[];

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null at the end',
  })
  nextCursor: number | null;
}
