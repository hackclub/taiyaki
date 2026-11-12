import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const EXPLORE_NAME_CHOICES = ['display', 'real', 'anonymous'] as const;
export type ExploreNameChoice = (typeof EXPLORE_NAME_CHOICES)[number];

/**
 * How other players see your name on your devlogs and projects in explore:
 * your display name (Slack, else first name), your real name (first and
 * last), or no name at all.
 */
export class ExploreNameSettingDto {
  @ApiProperty({ enum: EXPLORE_NAME_CHOICES })
  @IsIn(EXPLORE_NAME_CHOICES)
  exploreName: ExploreNameChoice;
}

export class ExploreNameSettingResponse {
  @ApiProperty({ enum: EXPLORE_NAME_CHOICES })
  exploreName: ExploreNameChoice;
}
