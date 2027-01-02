import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class GiveFishDto {
  @IsString()
  @Matches(/^[UW][A-Z0-9]+$/, { message: 'slackUserId must be a Slack user ID' })
  slackUserId: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  amount: number;

  /** Give gold fish instead of fish. */
  @IsOptional()
  @IsBoolean()
  gold?: boolean;
}

export class FishBalanceResponse {
  @ApiProperty()
  fish: number;

  @ApiProperty()
  goldFish: number;
}

export class SendShokuMessageDto {
  /** Channel ID to post in. Not needed when `threadUrl` is given. */
  @IsOptional()
  @IsString()
  @Matches(/^[CGD][A-Z0-9]+$/, {
    message: 'channel must be a Slack channel ID',
  })
  channel?: string;

  /** Link to a Slack message: the reply goes in its thread (and channel). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  threadUrl?: string;

  /** Slack mrkdwn, sent as is. */
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  text: string;

  /** For a thread reply: also show it in the channel. */
  @IsOptional()
  @IsBoolean()
  broadcast?: boolean;

  /** Let Slack show link previews (off by default, like shoku!'s other posts). */
  @IsOptional()
  @IsBoolean()
  unfurl?: boolean;
}

export class ShokuChannelResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Name without the #' })
  name: string;

  @ApiProperty()
  isPrivate: boolean;

  @ApiProperty({
    description: 'The Taiyaki channel (SLACK_QOTD_CHANNEL), picked by default',
  })
  isDefault: boolean;
}

export class ShokuPersonResponse {
  @ApiProperty()
  slackUserId: string;

  @ApiProperty({ description: 'First and last name' })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  slackUsername: string | null;
}

export class ShokuMessageResponse {
  @ApiProperty()
  channel: string;

  @ApiProperty({ description: 'Slack ts of the new message' })
  ts: string;

  @ApiProperty({ type: String, nullable: true })
  permalink: string | null;
}
