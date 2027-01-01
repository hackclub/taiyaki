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

/** How the FAQ and its Slack canvas stand. */
export class FaqCanvasStatusResponse {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null when there is no canvas to sync with',
  })
  canvasId: string | null;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'last time both sides were seen to match',
  })
  lastSyncedAt: Date | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: "why they don't match right now; neither side was changed",
  })
  lastError: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      "the canvas's text when both sides were changed and one has to be picked",
  })
  conflictText: string | null;
}

/** The whole FAQ as the admin text box shows it. */
export class FaqDocResponse {
  @ApiProperty({
    description: '"> question" lines, each with its answer underneath',
  })
  text: string;

  @ApiProperty({ type: FaqCanvasStatusResponse })
  canvas: FaqCanvasStatusResponse;
}

export class HelpSuccessResponse {
  @ApiProperty()
  success: boolean;
}
