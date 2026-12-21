import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsArray,
  IsInt,
  IsNotEmpty,
  MaxLength,
  IsBoolean,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsCdnUrl } from '../../uploads/cdn-url.validator';
import { IsHttpUrl } from '../../utils/http-url.validator';

export class ReviewSubmissionDto {
  @ApiPropertyOptional({ enum: ['pending', 'approved', 'rejected'] })
  @IsEnum(['pending', 'approved', 'rejected'])
  @IsOptional()
  approvalStatus?: 'pending' | 'approved' | 'rejected';

  @IsNumber()
  @Min(0)
  @IsOptional()
  approvedHours?: number;

  // Hours Hackatime attributed to AI coding / non-coding categories, as shown
  // in the review UI's hours breakdown. Snapshotted onto the submission so the
  // Airtable justification can explain the AI reduction after the fact.
  @IsNumber()
  @Min(0)
  @IsOptional()
  aiHours?: number;

  // Whether the reviewer left the automatic "reduce AI hours to 1/3" checkbox
  // ticked. False means they deliberately overrode it — the justification says so.
  @IsBoolean()
  @IsOptional()
  aiReductionApplied?: boolean;

  @IsString()
  @IsOptional()
  @MaxLength(5000)
  userFeedback?: string; // Shown to the user via email/Slack

  @IsString()
  @IsOptional()
  @MaxLength(2000)
  hoursJustification?: string; // Reviewer's analysis — server wraps with boilerplate before saving

  @IsString()
  @IsOptional()
  @MaxLength(1000)
  adminComment?: string; // Internal admin comment, stored on the project

  @IsBoolean()
  @IsOptional()
  sendEmail?: boolean; // Only sends email when explicitly true

  // When true AND approvalStatus === 'rejected', mark the project permanently
  // rejected. The user sees the rejection reason and can no longer resubmit or
  // edit the project. `userFeedback` is reused as the user-facing reason.
  @IsBoolean()
  @IsOptional()
  permReject?: boolean;

  // Superadmin-only: when flipping an already-approved submission to rejected,
  // also delete the per-project Airtable record in the Approved Projects table.
  // Ignored on any other transition. Airtable has no soft-delete — this is
  // unrecoverable, so it's opt-in via a separate UI button.
  @IsBoolean()
  @IsOptional()
  deleteAirtableRecord?: boolean;
}

export class QuickApproveDto {
  @IsString()
  @IsOptional()
  @MaxLength(500)
  userFeedback?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  hoursJustification?: string;

  @IsNumber()
  @Min(0)
  @IsOptional()
  approvedHours?: number;
}

export class PreviewSlackMessageDto {
  @IsString()
  @IsOptional()
  @MaxLength(5000)
  userFeedback?: string;

  @IsNumber()
  @Min(0)
  @IsOptional()
  approvedHours?: number;

  @IsBoolean()
  @IsOptional()
  approved?: boolean;
}

export class SendToAdminDto {
  // Required explanation of why this submission needs an admin's eyes —
  // surfaced on the admin queue card and in the review timeline.
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  note: string;
}

export class SaveNoteDto {
  @IsString()
  @MaxLength(2000)
  content: string;
}

export class SaveChecklistDto {
  @IsArray()
  @IsInt({ each: true })
  checkedItems: number[];
}

/** Snapshot fields a reviewer may correct while looking at a submission. */
export class UpdateReviewerProjectDetailsDto {
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Hack Club CDN URL only',
  })
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsCdnUrl()
  @IsOptional()
  screenshotUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsHttpUrl()
  @IsOptional()
  playableUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsHttpUrl()
  @IsOptional()
  repoUrl?: string | null;
}

export class ClaimSubmissionDto {
  // Set true to take over an active claim held by another reviewer. Without
  // this flag, the endpoint refuses with conflict info so the UI can prompt.
  @IsBoolean()
  @IsOptional()
  force?: boolean;
}

export class Tier2ApproveDto {
  // Cumulative hours to pay. Omit to pay the computed payable figure (the
  // reviewer's hours capped at Hackatime's, minus fraud deductions). Only
  // admins may go above it, with a note.
  @ApiPropertyOptional({ minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  approvedHours?: number;

  // Added to the justification (Airtable) as "Tier 2 note".
  @ApiPropertyOptional({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  note?: string;

  // The justification as the tier 2 reviewer edited it; sent to Airtable
  // instead of the generated one. Must keep the lines Hack Club requires
  // (reviewer, Hackatime user ID, Hackatime projects). Omit to use the
  // generated text.
  @ApiPropertyOptional({ maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  @IsOptional()
  justification?: string;
}

export class Tier2PreviewDto {
  // The hours and note the tier 2 reviewer has typed; the preview is built
  // as if they approved with them.
  @ApiPropertyOptional({ minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  approvedHours?: number;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  note?: string;
}

export class Tier2RejectDto {
  // What the user is told (email / Slack DM), like a reviewer rejection.
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  userFeedback: string;

  // Internal: kept on the submission and in the audit log.
  @ApiPropertyOptional({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  note?: string;

  @ApiPropertyOptional({ description: 'Email the user (default true)' })
  @IsBoolean()
  @IsOptional()
  sendEmail?: boolean;
}
