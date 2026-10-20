import {
  IsString,
  IsBoolean,
  IsOptional,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAnnouncementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  previewText: string;

  @IsString()
  @MinLength(1)
  body: string;

  @IsOptional()
  @IsBoolean()
  showOnOpen?: boolean;

  @IsOptional()
  @IsBoolean()
  showAsTag?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
