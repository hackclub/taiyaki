import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { CrewService } from './crew.service';
import {
  CreateCrewDto,
  JoinCrewDto,
  JoinCrewQueueDto,
  RenameCrewDto,
} from './dto/crew-request.dto';
import { CrewInviteResponse, CrewMeResponse } from './dto/crew-response.dto';

/**
 * The signed-in user's crew. Crewmates see each other's display name,
 * picture, hours and whether they coded today, which they agree to when they
 * join (agreeToShare). Never email, age or flags. See docs/crew.md.
 */
@Controller('api/crew')
export class CrewController {
  constructor(private crewService: CrewService) {}

  /** Your crew (if any), the tiers, your hours, and your place in the queue. */
  @Get('me')
  @ApiOkResponse({ type: CrewMeResponse })
  me(@Req() req: Request): Promise<CrewMeResponse> {
    return this.crewService.getMe(req.user.userId);
  }

  /** A crew's name, tier and members, for the invite link before joining. */
  @Get('invite/:code')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOkResponse({ type: CrewInviteResponse })
  invite(@Param('code') code: string): Promise<CrewInviteResponse> {
    return this.crewService.invitePreview(code);
  }

  /** Starts a crew on a tier, with you in it. */
  @Post()
  @HttpCode(200)
  @ApiOkResponse({ type: CrewMeResponse })
  create(
    @Req() req: Request,
    @Body() dto: CreateCrewDto,
  ): Promise<CrewMeResponse> {
    return this.crewService.create(req.user.userId, dto);
  }

  /** Joins the crew an invite code belongs to. */
  @Post('join')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOkResponse({ type: CrewMeResponse })
  join(@Req() req: Request, @Body() dto: JoinCrewDto): Promise<CrewMeResponse> {
    return this.crewService.join(req.user.userId, dto);
  }

  @Post('leave')
  @HttpCode(200)
  @ApiOkResponse({ type: CrewMeResponse })
  leave(@Req() req: Request): Promise<CrewMeResponse> {
    return this.crewService.leave(req.user.userId);
  }

  @Patch('name')
  @ApiOkResponse({ type: CrewMeResponse })
  rename(
    @Req() req: Request,
    @Body() dto: RenameCrewDto,
  ): Promise<CrewMeResponse> {
    return this.crewService.rename(req.user.userId, dto.name);
  }

  /** Removes a crewmate who hasn't coded 30 minutes on any of the last 7 days. */
  @Post('members/:memberId/remove')
  @HttpCode(200)
  @ApiOkResponse({ type: CrewMeResponse })
  removeMember(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<CrewMeResponse> {
    return this.crewService.removeMember(req.user.userId, memberId);
  }

  /** Find me a crew: waits in the queue for a tier until matched. */
  @Post('queue')
  @HttpCode(200)
  @ApiOkResponse({ type: CrewMeResponse })
  joinQueue(
    @Req() req: Request,
    @Body() dto: JoinCrewQueueDto,
  ): Promise<CrewMeResponse> {
    return this.crewService.joinQueue(req.user.userId, dto);
  }

  @Delete('queue')
  @ApiOkResponse({ type: CrewMeResponse })
  leaveQueue(@Req() req: Request): Promise<CrewMeResponse> {
    return this.crewService.leaveQueue(req.user.userId);
  }
}
