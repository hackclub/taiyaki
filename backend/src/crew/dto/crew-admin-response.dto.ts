import { ApiProperty } from '@nestjs/swagger';

export class AdminCrewMemberResponse {
  @ApiProperty()
  memberId: number;

  @ApiProperty()
  userId: number;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  lastName: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  slackUserId: string | null;

  @ApiProperty()
  isFraud: boolean;

  @ApiProperty()
  isSus: boolean;

  @ApiProperty()
  joinedAt: string;

  @ApiProperty({ type: String, nullable: true })
  leftAt: string | null;

  @ApiProperty()
  trackedHours: number;

  @ApiProperty()
  shippedHours: number;

  @ApiProperty({ description: 'Hours approved so far on those ships' })
  approvedHours: number;

  @ApiProperty({ description: 'Some shipped hours are still in review' })
  pending: boolean;

  @ApiProperty({ description: 'A counted ship was silently rejected (fraud)' })
  hiddenReject: boolean;

  @ApiProperty({
    enum: ['in_progress', 'awaiting_review', 'approved', 'missed'],
  })
  status: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'When they bought the Taiyaki Ticket, if they have (not refunded)',
  })
  ticketBoughtAt: string | null;

  @ApiProperty({
    description: 'The crew made it and this member is still in it',
  })
  discountOwed: boolean;

  @ApiProperty({ type: String, nullable: true })
  discountGivenAt: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who marked it given',
  })
  discountGivenBy: string | null;

  @ApiProperty({
    description: 'They owe the fine, taken or not: their crew missed its date',
  })
  fined: boolean;

  @ApiProperty({ type: String, nullable: true })
  fineTakenAt: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who marked it taken',
  })
  fineTakenBy: string | null;
}

export class AdminCrewResponse {
  @ApiProperty()
  crewId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  tier: string;

  @ApiProperty()
  tierName: string;

  @ApiProperty()
  deadline: string;

  @ApiProperty({ description: 'Hours each member has to ship by then' })
  targetHours: number;

  @ApiProperty()
  discountHours: number;

  @ApiProperty({
    enum: ['forming', 'unformed', 'active', 'in_review', 'made_it', 'missed'],
  })
  status: string;

  @ApiProperty()
  inviteCode: string;

  @ApiProperty({ type: String, nullable: true })
  formedAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: String, nullable: true })
  slackChannelId: string | null;

  @ApiProperty()
  flameStreak: number;

  @ApiProperty({
    type: [AdminCrewMemberResponse],
    description: 'Including people who left',
  })
  members: AdminCrewMemberResponse[];
}

export class AdminCrewTierSummaryResponse {
  @ApiProperty()
  tier: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  deadline: string;

  @ApiProperty()
  signupClosesAt: string;

  @ApiProperty({ description: 'Hours each member has to ship by then' })
  targetHours: number;

  @ApiProperty()
  discountHours: number;

  @ApiProperty({ description: 'Formed crews on this tier' })
  crews: number;

  @ApiProperty({ description: 'People in those crews now' })
  members: number;
}

export class AdminCrewSummaryResponse {
  @ApiProperty({ type: [AdminCrewTierSummaryResponse] })
  tiers: AdminCrewTierSummaryResponse[];

  @ApiProperty({ description: 'Discount hours owed and not yet marked given' })
  discountHoursOwed: number;

  @ApiProperty({ description: 'Discount hours marked given' })
  discountHoursGiven: number;

  @ApiProperty({ description: 'The fine for each person, in hours' })
  fineHours: number;

  @ApiProperty({ description: 'Fine hours owed and not yet marked taken' })
  fineHoursOwed: number;

  @ApiProperty({ description: 'Fine hours marked taken' })
  fineHoursTaken: number;

  @ApiProperty({ description: 'The Fih (SLACK_CREW_USER_TOKEN) is set up' })
  fihEnabled: boolean;
}

export class AdminCrewsResponse {
  @ApiProperty({ type: AdminCrewSummaryResponse })
  summary: AdminCrewSummaryResponse;

  @ApiProperty({ type: [AdminCrewResponse] })
  crews: AdminCrewResponse[];
}
