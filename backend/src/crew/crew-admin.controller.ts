import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { CrewService } from './crew.service';
import {
  AdminCrewMatchResponse,
  AdminCrewsResponse,
} from './dto/crew-admin-response.dto';

/**
 * /admin/crews: every crew, its members' hours, and who's owed a discount.
 * Discounts are handed out by hand (add the hours, then mark it here), like
 * fulfilling a shop order.
 */
@Controller('api/admin/crews')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class CrewAdminController {
  constructor(private crewService: CrewService) {}

  @Get()
  @ApiOkResponse({ type: AdminCrewsResponse })
  list(): Promise<AdminCrewsResponse> {
    return this.crewService.adminList();
  }

  /** Marks a member's discount as given, once an admin has added the hours. */
  @Post('members/:memberId/discount')
  @HttpCode(204)
  async markDiscountGiven(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminSetDiscountGiven(
      req.user.userId,
      memberId,
      true,
    );
  }

  @Delete('members/:memberId/discount')
  @HttpCode(204)
  async unmarkDiscountGiven(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminSetDiscountGiven(
      req.user.userId,
      memberId,
      false,
    );
  }

  @Post('members/:memberId/remove')
  @HttpCode(204)
  async removeMember(
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminRemoveMember(memberId);
  }

  /** Runs the find-me-a-crew matcher now instead of waiting for the next 15 minutes. */
  @Post('match')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminCrewMatchResponse })
  async match(): Promise<AdminCrewMatchResponse> {
    return { crewsFormed: await this.crewService.runMatching() };
  }
}
