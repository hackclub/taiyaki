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
  'in_review',
  'made_it',
  'missed',
];

export class CrewTierResponse {
  @ApiProperty({ enum: ['easy', 'medium', 'hard'] })
  key: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description: 'Hours everyone in the crew has to ship by the date',
  })
  targetHours: number;

  @ApiProperty({ description: 'Hours off the ticket for every member' })
  discountHours: number;

  @ApiProperty({
    description:
      'ISO time everyone must have shipped their `targetHours` by. They can be approved later',
  })
  deadline: string;

  @ApiProperty({ description: 'ISO time signup closes for this tier' })
  signupClosesAt: string;

  @ApiProperty()
  signupOpen: boolean;
}

export class CrewMemberResponse {
  @ApiProperty({ description: 'The membership' })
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

  @ApiProperty({ description: 'Hours approved so far on those ships' })
  approvedHours: number;

  @ApiProperty({ enum: MEMBER_STATUSES })
  status: string;

  @ApiProperty({ description: 'Coded 30 minutes or more today, their time' })
  codedToday: boolean;

  @ApiProperty({ description: 'Days with 30+ minutes in their last 7' })
  daysCodedThisWeek: number;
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

  @ApiProperty({ description: 'For the invite link' })
  inviteCode: string;

  @ApiProperty({ description: 'Room for more and signup still open' })
  canInvite: boolean;

  @ApiProperty({
    description:
      "You can leave: you joined less than `leaveHours` ago, or you're the only one in it",
  })
  canLeave: boolean;

  @ApiProperty({
    description: 'ISO time your first `leaveHours` in it are over',
  })
  leaveBy: string;

  @ApiProperty({ type: [CrewMemberResponse] })
  members: CrewMemberResponse[];

  @ApiProperty({ description: 'An organizer has marked your discount given' })
  discountGiven: boolean;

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

  @ApiProperty({ description: 'An organizer has marked your discount given' })
  discountGiven: boolean;

  @ApiProperty({ description: 'You owe the fine, or have paid it' })
  fined: boolean;

  @ApiProperty({ description: 'An organizer has marked your fine taken' })
  fineTaken: boolean;
}

export class CrewYouResponse {
  @ApiProperty()
  trackedHours: number;

  @ApiProperty()
  shippedHours: number;

  @ApiProperty()
  approvedHours: number;

  @ApiProperty({
    description:
      'Your shop balance: approved hours minus what you have spent, plus or minus what organizers have given and taken',
  })
  hoursToSpend: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Why you can't start or join a crew right now (no Hackatime, no Slack, already have a ticket, or your last crew made it or is still in review); null if you can",
  })
  blockedReason: string | null;

  @ApiProperty({ description: 'You already have a Taiyaki Ticket' })
  hasTicket: boolean;
}

export class CrewMeResponse {
  @ApiProperty({ description: 'What the ticket costs in the shop' })
  ticketHours: number;

  @ApiProperty({
    description: "Hours each person is fined if their crew doesn't make it",
  })
  fineHours: number;

  @ApiProperty({
    description: 'Hours after joining a crew that you can still leave it',
  })
  leaveHours: number;

  @ApiProperty()
  minSize: number;

  @ApiProperty()
  maxSize: number;

  @ApiProperty({ description: 'Minutes each member codes for the flame' })
  flameMinutes: number;

  @ApiProperty({
    description:
      'The shop item that is the Taiyaki Ticket, for the "buy your ticket" link',
  })
  ticketItemId: number;

  @ApiProperty({ type: [CrewTierResponse] })
  tiers: CrewTierResponse[];

  @ApiProperty({ type: CrewYouResponse })
  you: CrewYouResponse;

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
