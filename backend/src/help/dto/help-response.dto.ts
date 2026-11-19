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

/** Whether the FAQ comes from the Slack canvas, and how the last sync went. */
export class FaqCanvasStatusResponse {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null when the FAQ is edited by hand',
  })
  canvasId: string | null;

  @ApiProperty({ nullable: true, type: Date })
  lastCheckedAt: Date | null;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'last time the canvas changed the FAQ',
  })
  lastChangedAt: Date | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'why the last sync failed; the FAQ was left as it was',
  })
  lastError: string | null;

  @ApiProperty({ nullable: true, type: Number })
  questionCount: number | null;
}

export class HelpSuccessResponse {
  @ApiProperty()
  success: boolean;
}
