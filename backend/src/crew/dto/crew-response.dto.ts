import { ApiProperty } from '@nestjs/swagger';

const MEMBER_STATUSES = [
  'in_progress',
  'awaiting_review',
  'approved',
  'missed',
];
const CREW_STATUSES = [
  'forming',
  'unformed',
  'active',
  'waiting',
  'made_it',
  'missed',
];

export class CrewTierResponse {
  @ApiProperty({ enum: ['sprint', 'steady', 'anchor'] })
  key: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'Hours off the ticket for every member' })
  discountHours: number;

  @ApiProperty({ description: 'ISO time ships must be submitted by' })
  deadline: string;

  @ApiProperty({ description: 'ISO time signup closes for this tier' })
  signupClosesAt: string;

  @ApiProperty()
  signupOpen: boolean;
}

export class CrewMemberResponse {
  @ApiProperty({ description: 'The membership, for removing an idle crewmate' })
  memberId: number;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;

  @ApiProperty()
  isYou: boolean;

  @ApiProperty()
  joinedAt: string;

  @ApiProperty({ description: 'Hackatime hours on linked projects, now' })
  trackedHours: number;

  @ApiProperty({ description: 'Hours on ships made by the date (or so far)' })
  shippedHours: number;

  @ApiProperty({ description: 'Approved hours on those ships' })
  approvedHours: number;

  @ApiProperty({ enum: MEMBER_STATUSES })
  status: string;

  @ApiProperty({ description: 'Coded 30 minutes or more today, their time' })
  codedToday: boolean;

  @ApiProperty({ description: 'Days with 30+ minutes in their last 7' })
  daysCodedThisWeek: number;

  @ApiProperty({
    description:
      'No 30-minute day in a week, so the others can remove them from the crew',
  })
  removable: boolean;
}

export class CrewFlameDayResponse {
  @ApiProperty({ description: 'YYYY-MM-DD' })
  date: string;

  @ApiProperty()
  lit: boolean;
}

export class CrewFlameResponse {
  @ApiProperty({ description: 'Days in a row everyone coded 30+ minutes' })
  streak: number;

  @ApiProperty()
  litToday: boolean;

  @ApiProperty({
    type: [CrewFlameDayResponse],
    description: 'The last 7 days, oldest first',
  })
  days: CrewFlameDayResponse[];
}

export class CrewResponse {
  @ApiProperty()
  crewId: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: CrewTierResponse })
  tier: CrewTierResponse;

  @ApiProperty({ enum: CREW_STATUSES })
  status: string;

  @ApiProperty({ description: 'Formed by the find-me-a-crew queue' })
  matched: boolean;

  @ApiProperty({ description: 'For the invite link' })
  inviteCode: string;

  @ApiProperty({ description: 'Room for more and signup still open' })
  canInvite: boolean;

  @ApiProperty({ type: [CrewMemberResponse] })
  members: CrewMemberResponse[];

  @ApiProperty({ type: CrewFlameResponse })
  flame: CrewFlameResponse;

  @ApiProperty({
    description: 'The Fih is set up, so the crew has a Slack group DM',
  })
  groupDm: boolean;
}

export class PastCrewResponse {
  @ApiProperty()
  crewId: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: CrewTierResponse })
  tier: CrewTierResponse;

  @ApiProperty({ enum: CREW_STATUSES })
  status: string;

  @ApiProperty({ description: 'An organizer has added the discount hours' })
  discountGiven: boolean;
}

export class CrewQueueResponse {
  @ApiProperty({ type: CrewTierResponse })
  tier: CrewTierResponse;

  @ApiProperty()
  since: string;
}

export class CrewYouResponse {
  @ApiProperty()
  trackedHours: number;

  @ApiProperty()
  shippedHours: number;

  @ApiProperty()
  approvedHours: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Why you can't start or join a crew right now (no Hackatime, no Slack, already shipped 75h); null if you can",
  })
  blockedReason: string | null;
}

export class CrewMeResponse {
  @ApiProperty()
  targetHours: number;

  @ApiProperty()
  minSize: number;

  @ApiProperty()
  maxSize: number;

  @ApiProperty({ description: 'Minutes each member codes for the flame' })
  flameMinutes: number;

  @ApiProperty({ type: [CrewTierResponse] })
  tiers: CrewTierResponse[];

  @ApiProperty({ type: CrewYouResponse })
  you: CrewYouResponse;

  @ApiProperty({ type: CrewQueueResponse, nullable: true })
  queue: CrewQueueResponse | null;

  @ApiProperty({
    type: CrewResponse,
    nullable: true,
    description: 'The crew you are in now',
  })
  crew: CrewResponse | null;

  @ApiProperty({
    type: [PastCrewResponse],
    description: 'Crews whose date has passed',
  })
  pastCrews: PastCrewResponse[];
}

export class CrewInviteMemberResponse {
  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;
}

export class CrewInviteResponse {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: CrewTierResponse })
  tier: CrewTierResponse;

  @ApiProperty({ enum: CREW_STATUSES })
  status: string;

  @ApiProperty({ type: [CrewInviteMemberResponse] })
  members: CrewInviteMemberResponse[];

  @ApiProperty()
  full: boolean;
}
