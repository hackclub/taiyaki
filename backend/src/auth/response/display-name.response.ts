import { ApiProperty } from '@nestjs/swagger';

export class DisplayNameResponse {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The name you set yourself, or null when you use your Slack name',
  })
  customDisplayName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The name other players see now',
  })
  displayName: string | null;
}
