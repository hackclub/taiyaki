import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ProjectType } from '../../../generated/prisma/client';
import { IsCdnUrl } from '../../uploads/cdn-url.validator';
import { IsHttpUrl } from '../../utils/http-url.validator';

export class CreateProjectDto {
  @ApiProperty({ description: 'Project title', maxLength: 30 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  projectTitle: string;

  @ApiProperty({ description: 'Project type', enum: ProjectType })
  @IsEnum(ProjectType)
  @IsNotEmpty()
  projectType: ProjectType;

  @ApiProperty({ description: 'Project description' })
  @IsString()
  @IsNotEmpty()
  projectDescription: string;

  @ApiPropertyOptional({ description: 'Playable URL for the project' })
  @IsHttpUrl()
  @IsOptional()
  playableUrl?: string;

  @ApiPropertyOptional({ description: 'Repository URL' })
  @IsHttpUrl()
  @IsOptional()
  repoUrl?: string;

  @ApiPropertyOptional({ description: 'README URL' })
  @IsHttpUrl()
  @IsOptional()
  readmeUrl?: string;

  @ApiPropertyOptional({ description: 'Screenshot URL (Hack Club CDN only)' })
  @IsCdnUrl()
  @IsOptional()
  screenshotUrl?: string;

  @ApiPropertyOptional({
    description: 'Linked Hackatime project names',
    type: [String],
  })
  @IsArray()
  @IsOptional()
  @ArrayMinSize(1)
  @IsString({ each: true })
  nowHackatimeProjects?: string[];
}
