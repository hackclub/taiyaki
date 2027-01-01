import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateSubmissionDto {
  @ApiProperty({ description: 'ID of the project to submit' })
  @IsNumber()
  @IsNotEmpty()
  projectId: number;

  @ApiPropertyOptional({
    description: 'Anything the reviewer should know about this ship',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  noteForReviewer?: string;
}
