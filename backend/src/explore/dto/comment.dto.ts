import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { COMMENT_MAX } from '../devlog-social';

/** A comment on a devlog. Trimmed by the service; blank after trimming is refused. */
export class CreateCommentDto {
  @ApiProperty({ minLength: 1, maxLength: COMMENT_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(COMMENT_MAX)
  body: string;
}
