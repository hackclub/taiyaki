import { ApiProperty } from '@nestjs/swagger';

export class ShipGoalMemberResponse {
  @ApiProperty()
  name: string;

  @ApiProperty()
  slackId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Slack profile picture via Cachet',
  })
  avatarUrl: string | null;
}

export class ShipGoalResponse {
  @ApiProperty({ description: 'Short label for the goal' })
  title: string;

  @ApiProperty({ description: 'ISO time the goal opened (the Slack message)' })
  startsAt: string;

  @ApiProperty({ description: 'ISO time the goal closes' })
  endsAt: string;

  @ApiProperty({ description: 'Shipped hours needed to hit the goal' })
  targetHours: number;

  @ApiProperty({
    description:
      'Hours shipped inside the window, leaving out rejected ships. A re-ship counts only the hours added since the previous approval.',
  })
  shippedHours: number;

  @ApiProperty({ description: 'Ships inside the window that count' })
  ships: number;

  @ApiProperty({
    description: 'Permalink to the Slack message that set the goal',
  })
  messageUrl: string;

  @ApiProperty({ type: [ShipGoalMemberResponse] })
  members: ShipGoalMemberResponse[];
}
