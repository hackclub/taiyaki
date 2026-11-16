import {
  Controller,
  HttpCode,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SlackChannelsService } from './slack-channels.service';

/**
 * Admin-only catch-up for the Taiyaki channels. Without apply=true it's a dry
 * run: it reports how many people each channel would gain and who's on the
 * Slack Left list, and changes nothing.
 */
@ApiTags('Admin - Slack channels')
@Controller('api/admin/slack-channels')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class SlackChannelsAdminController {
  constructor(private channels: SlackChannelsService) {}

  @Post('backfill')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Add everyone missing from the Taiyaki channels (skips anyone in Slack Left). Dry run unless apply=true.',
  })
  @ApiQuery({ name: 'apply', required: false, type: Boolean })
  async backfill(@Query('apply') apply?: string) {
    try {
      return await this.channels.backfill(apply === 'true');
    } catch (err) {
      throw new ServiceUnavailableException(
        err instanceof Error ? err.message : 'Slack backfill failed',
      );
    }
  }
}
