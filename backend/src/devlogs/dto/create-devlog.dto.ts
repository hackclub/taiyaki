import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsCdnUrl } from '../../uploads/cdn-url.validator';

export const MAX_DEVLOG_IMAGES = 4;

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
    description: `Up to ${MAX_DEVLOG_IMAGES} screenshots (Hack Club CDN only)`,
    type: [String],
    maxItems: MAX_DEVLOG_IMAGES,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DEVLOG_IMAGES)
  @IsCdnUrl({ each: true })
  imageUrls?: string[];

  @ApiPropertyOptional({
    description: 'A short clip (Hack Club CDN only)',
  })
  @IsOptional()
  @IsCdnUrl()
  videoUrl?: string;
}
