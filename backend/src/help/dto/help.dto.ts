import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateFaqItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  question: string;

  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  answer: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** put it first instead of last */
  @IsOptional()
  @IsBoolean()
  atStart?: boolean;
}

export class UpdateFaqItemDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  question?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  answer?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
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
