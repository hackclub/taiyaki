import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { JamService, JAM_DATES } from './jam.service';
import { JamAirtableService } from './jam-airtable.service';
import { jamPhase } from './jam-dates';
import { JamLeaderboard, JamSyncResponse } from './dto/jam.dto';

// The jam's results, with real names and vote totals: admins only.
@ApiTags('Jam')
@ApiBearerAuth()
@Controller('api/admin/jam')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class JamAdminController {
  constructor(
    private jam: JamService,
    private airtable: JamAirtableService,
  ) {}

  @Get('leaderboard')
  @ApiOperation({ summary: 'Every entry ranked by Bayesian average' })
  @ApiOkResponse({ type: JamLeaderboard })
  async leaderboard(): Promise<JamLeaderboard> {
    const board = await this.jam.leaderboard();
    return {
      phase: jamPhase(),
      dates: JAM_DATES,
      airtableEnabled: this.airtable.enabled,
      ...board,
    };
  }

  @Post('airtable-sync')
  @ApiOperation({ summary: 'Copy every entry and its results to Airtable now' })
  @ApiOkResponse({ type: JamSyncResponse })
  async sync() {
    return this.airtable.syncAll();
  }
}
