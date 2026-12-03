import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { CREW_NAME_MAX_LENGTH, CREW_TIERS } from '../crew-rules';

const TIER_KEYS = CREW_TIERS.map((t) => t.key);

/**
 * Joining any crew means sharing your hours with your crewmates (they're
 * private otherwise), so every way in asks for an explicit yes.
 */
class AgreesToShare {
  @ApiProperty({
    description:
      'Must be true: the user agrees their crewmates can see their tracked, shipped and approved hours',
  })
  @Equals(true, {
    message: 'You need to agree to share your hours with your crew',
  })
  agreeToShare: boolean;
}

export class CreateCrewDto extends AgreesToShare {
  @ApiProperty({ enum: TIER_KEYS })
  @IsIn(TIER_KEYS)
  tier: string;

  @ApiPropertyOptional({
    maxLength: CREW_NAME_MAX_LENGTH,
    description: 'Blank picks a random fishy name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CREW_NAME_MAX_LENGTH)
  name?: string;
}

export class JoinCrewDto extends AgreesToShare {
  @ApiProperty({ description: 'The invite code from the crew link' })
  @IsString()
  @Length(4, 16)
  code: string;
}

export class JoinCrewQueueDto extends AgreesToShare {
  @ApiProperty({ enum: TIER_KEYS })
  @IsIn(TIER_KEYS)
  tier: string;
}

export class RenameCrewDto {
  @ApiProperty({ maxLength: CREW_NAME_MAX_LENGTH })
  @IsString()
  @Length(1, CREW_NAME_MAX_LENGTH)
  name: string;
}
