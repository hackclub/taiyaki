import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { JamService } from './jam.service';
import {
  EnterJamDto,
  JamEntryResponse,
  JamGalleryEntry,
  JamStatus,
  JamTeamMemberResponse,
  JamTeamRemoveResponse,
  JamVoteDto,
  JamVoteResponse,
  JoinJamTeamDto,
} from './dto/jam.dto';

// Taiyaki's Jam to Japan: entering projects, the gallery and voting. Signed-in
// users only (the global AuthGuard turns banned users away), and the gallery
// only has public project fields, like explore. Voters never see totals; the
// leaderboard is admin only (jam-admin.controller.ts). See docs/game-jam.md.
@ApiTags('Jam')
@ApiBearerAuth()
@Controller('api/jam')
export class JamController {
  constructor(private jam: JamService) {}

  @Get('status')
  @ApiOperation({
    summary: "The jam's phase and dates, and your jam projects and entries",
  })
  @ApiOkResponse({ type: JamStatus })
  async status(@Req() req: Request) {
    return this.jam.status(req.user.userId);
  }

  @Post('entries')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Enter one of your shipped projects made during the jam',
  })
  @ApiCreatedResponse({ type: JamEntryResponse })
  @ApiConflictResponse({
    description:
      'The same game (same repo and playable link) is already entered: body.teamMatch has that entry, to ask to join its team instead',
  })
  async enter(@Req() req: Request, @Body() dto: EnterJamDto) {
    return this.jam.enter(req.user.userId, dto.projectId);
  }

  @Post('entries/:entryId/team')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Ask to join an entry's team with your own copy of the game (same repo and playable link)",
  })
  @ApiCreatedResponse({ type: JamTeamMemberResponse })
  async requestToJoin(
    @Req() req: Request,
    @Param('entryId', ParseIntPipe) entryId: number,
    @Body() dto: JoinJamTeamDto,
  ) {
    return this.jam.requestToJoin(req.user.userId, entryId, dto.projectId);
  }

  @Put('team-members/:memberId/accept')
  @ApiOperation({
    summary: 'Accept a request to join your team (anyone on the team can)',
  })
  @ApiOkResponse({ type: JamTeamMemberResponse })
  async acceptMember(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ) {
    return this.jam.acceptMember(req.user.userId, memberId);
  }

  @Delete('team-members/:memberId')
  @ApiOperation({
    summary:
      "Leave a team or cancel your request (your own), or decline someone's request to join yours",
  })
  @ApiOkResponse({ type: JamTeamRemoveResponse })
  async removeMember(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ) {
    return this.jam.removeMember(req.user.userId, memberId);
  }

  @Delete('entries/:entryId')
  @ApiOperation({
    summary:
      'Withdraw your entry (before submissions close). On a team, the next teammate takes it over',
  })
  @ApiOkResponse({ type: JamEntryResponse })
  async withdraw(
    @Req() req: Request,
    @Param('entryId', ParseIntPipe) entryId: number,
  ) {
    return this.jam.withdraw(req.user.userId, entryId);
  }

  @Get('entries')
  @ApiOperation({
    summary:
      'The gallery: every entry, shuffled for you, with your own vote and no totals',
  })
  @ApiOkResponse({ type: [JamGalleryEntry] })
  async gallery(@Req() req: Request) {
    return this.jam.gallery(req.user.userId);
  }

  @Put('entries/:entryId/vote')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Rate an entry 1–5 in fun, art and theme (or change your rating)',
  })
  @ApiOkResponse({ type: JamVoteResponse })
  async vote(
    @Req() req: Request,
    @Param('entryId', ParseIntPipe) entryId: number,
    @Body() dto: JamVoteDto,
  ) {
    return this.jam.vote(req.user.userId, entryId, dto);
  }

  @Delete('entries/:entryId/vote')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Take your vote on an entry back' })
  @ApiOkResponse({ type: JamVoteResponse })
  async unvote(
    @Req() req: Request,
    @Param('entryId', ParseIntPipe) entryId: number,
  ) {
    return this.jam.unvote(req.user.userId, entryId);
  }
}
