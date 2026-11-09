import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsCdnUrl } from '../../uploads/cdn-url.validator';

export class CreateDevlogDto {
  // The service trims and rejects whitespace-only content.
  @ApiProperty({
    description: 'What changed since the last devlog',
    minLength: 1,
    maxLength: 2000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;

  @ApiPropertyOptional({
    description: 'Screenshot or clip URL (Hack Club CDN only)',
  })
  @IsCdnUrl()
  @IsOptional()
  mediaUrl?: string;
}
