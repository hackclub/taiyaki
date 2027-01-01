import { ApiProperty } from '@nestjs/swagger';

/** What players see: active items only, no publish state. */
export class FaqItemResponse {
  @ApiProperty()
  faqItemId: number;

  @ApiProperty()
  question: string;

  @ApiProperty()
  answer: string;
}

export class AdminFaqItemResponse extends FaqItemResponse {
  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

/** Someone who is, or could be made, an FAQ collaborator. */
export class FaqEditorResponse {
  @ApiProperty()
  userId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  slackUserId: string | null;

  @ApiProperty({ description: 'Has the faq_editor role' })
  isEditor: boolean;

  @ApiProperty({
    description: 'Admin or event viewer: can edit the FAQ without being added',
  })
  canEditAlready: boolean;
}

/** A guide in the list, without its body. */
export class GuideSummaryResponse {
  @ApiProperty()
  guideId: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  summary: string | null;
}

export class GuideResponse extends GuideSummaryResponse {
  @ApiProperty()
  body: string;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminGuideResponse extends GuideResponse {
  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;
}

/** Whether FAQ changes are copied to the Slack canvas, and how the last copy went. */
export class FaqCanvasStatusResponse {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null when nothing is copied to Slack',
  })
  canvasId: string | null;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'last time the canvas was rewritten from the website',
  })
  lastPushedAt: Date | null;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'last time the canvas was checked or written',
  })
  lastCheckedAt: Date | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'why the last write failed; the canvas was left as it was',
  })
  lastError: string | null;

  @ApiProperty({ description: 'a change is waiting to be written' })
  pending: boolean;
}

export class HelpSuccessResponse {
  @ApiProperty()
  success: boolean;
}
