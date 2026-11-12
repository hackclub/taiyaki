import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** The project a feed item belongs to: only what its public page shows. */
export class ExploreProjectRef {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  screenshotUrl: string | null;
}

/**
 * The author, named the way they chose in their profile: display name (Slack,
 * else first name), real name (first and last), or null when anonymous.
 */
export class ExploreAuthor {
  @ApiPropertyOptional({ type: String, nullable: true })
  displayName: string | null;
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
