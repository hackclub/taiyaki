import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SaveFaqDto {
  /** the whole FAQ: "> question" lines, each with its answer underneath */
  @IsString()
  @MaxLength(200000)
  text: string;

  /** the text the editor was opened with, so newer changes aren't lost */
  @IsString()
  @MaxLength(200000)
  baseText: string;
}

export class SyncFaqDto {
  /** when both sides changed, the one to copy over the other */
  @IsOptional()
  @IsIn(['website', 'canvas'])
  keep?: 'website' | 'canvas';
}

export class CreateGuideDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100000)
  body: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateGuideDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100000)
  body?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Every id, in the order they should show. */
export class ReorderDto {
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  ids: number[];
}

export class AddFaqEditorDto {
  @IsInt()
  userId: number;
}
