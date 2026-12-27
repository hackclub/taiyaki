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
import { AdminCrewsResponse } from './dto/crew-admin-response.dto';

/**
 * /admin/crews: every crew, its members' hours and tickets, who's owed a
 * discount and who owes a fine. An organizer gives and takes both by hand, then
 * records it here. The marks are only records: they change no price or balance.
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

  /** Marks a member's discount as given, once an organizer has given it. */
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

  /** Marks a member's fine as taken, once an organizer has taken it. */
  @Post('members/:memberId/fine')
  @HttpCode(204)
  async markFineTaken(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminSetFineTaken(req.user.userId, memberId, true);
  }

  @Delete('members/:memberId/fine')
  @HttpCode(204)
  async unmarkFineTaken(
    @Req() req: Request,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminSetFineTaken(req.user.userId, memberId, false);
  }

  @Post('members/:memberId/remove')
  @HttpCode(204)
  async removeMember(
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<void> {
    await this.crewService.adminRemoveMember(memberId);
  }
}
