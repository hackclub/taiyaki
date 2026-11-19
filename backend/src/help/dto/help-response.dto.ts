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

export class HelpSuccessResponse {
  @ApiProperty()
  success: boolean;
}
