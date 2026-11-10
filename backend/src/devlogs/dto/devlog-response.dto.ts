import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Same shape for the owner and the public timeline. It has no user fields;
 * the public endpoint nulls hackatimeHours, since tracked hours aren't public.
 */
export class DevlogResponse {
  @ApiProperty()
  devlogId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  content: string;

  @ApiProperty({ type: [String], description: 'Screenshots, in posted order' })
  imageUrls: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  videoUrl: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      "Project's tracked Hackatime hours when the devlog was posted (owner only; null on the public timeline)",
  })
  hackatimeHours: number | null;

  @ApiProperty()
  createdAt: Date;
}

export class DeleteDevlogResponse {
  @ApiProperty()
  success: boolean;
}
