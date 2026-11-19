import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DISPLAY_NAME_MAX_LENGTH } from '../../user/display-name';

/**
 * Set the name other players see. Empty (or null) goes back to the Slack
 * display name. The real length and character checks are in
 * normalizeDisplayName, after whitespace is tidied up.
 */
export class DisplayNameDto {
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: DISPLAY_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  // generous here, since spaces are collapsed before the real check
  @MaxLength(DISPLAY_NAME_MAX_LENGTH * 4)
  displayName: string | null;
}
