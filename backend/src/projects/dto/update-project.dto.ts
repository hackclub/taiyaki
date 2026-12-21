import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  MaxLength,
  IsArray,
  ArrayMinSize,
  IsEnum,
} from 'class-validator';
import { ProjectType } from '../../../generated/prisma/client';
import { IsCdnUrl } from '../../uploads/cdn-url.validator';
import { IsHttpUrl } from '../../utils/http-url.validator';

export class UpdateProjectDto {
  @ApiPropertyOptional({ description: 'Project title', maxLength: 30 })
  @IsString()
  @IsOptional()
  @MaxLength(30)
  projectTitle?: string;

  @ApiPropertyOptional({ description: 'Project type', enum: ProjectType })
  @IsEnum(ProjectType)
  @IsOptional()
  projectType?: ProjectType;

  @ApiPropertyOptional({ description: 'Project description', maxLength: 500 })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;

  // hoursJustification is not user-editable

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

  @ApiPropertyOptional({ description: 'Journal URL (for hardware projects)' })
  @IsHttpUrl()
  @IsOptional()
  journalUrl?: string;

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
