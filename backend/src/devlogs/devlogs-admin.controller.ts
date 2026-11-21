import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import {
  DEVLOG_MEDIA_FILTERS,
  DEVLOG_SORTS,
  DEVLOG_STATUS_FILTERS,
  DevlogsAdminService,
} from './devlogs-admin.service';
import {
  AdminDevlogListResponse,
  AdminDevlogStatsResponse,
} from './dto/admin-devlog-response.dto';

const MAX_PAGE_SIZE = 100;

/** `value` if it's one of `allowed`, `fallback` when omitted, else a 400. */
function oneOf<T extends string>(
  name: string,
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined || value === '') return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new BadRequestException(
    `${name} must be one of: ${allowed.join(', ')}`,
  );
}

// Admin-only: author emails and deleted devlogs are in here, so reviewers
// don't get it (docs/data-scoping.md).
@Controller('api/admin/devlogs')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class DevlogsAdminController {
  constructor(private service: DevlogsAdminService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Devlog counts, media, pace and top posters' })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: 'Rolling window; 0 or omitted is all time',
  })
  @ApiOkResponse({ type: AdminDevlogStatsResponse })
  async stats(
    @Query('days', new DefaultValuePipe(0), ParseIntPipe) days: number,
  ): Promise<AdminDevlogStatsResponse> {
    return this.service.stats(days);
  }

  @Get()
  @ApiOperation({ summary: 'Every devlog, filtered and paginated' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: `Page size, at most ${MAX_PAGE_SIZE}`,
  })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    description:
      'Search content, project title and author name/email/Slack ID; a number also matches devlog, project and user IDs',
  })
  @ApiQuery({ name: 'userId', required: false, type: Number })
  @ApiQuery({ name: 'projectId', required: false, type: Number })
  @ApiQuery({ name: 'media', required: false, enum: DEVLOG_MEDIA_FILTERS })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: DEVLOG_STATUS_FILTERS,
    description:
      'live (default): the devlog and its project exist; deleted: either is deleted',
  })
  @ApiQuery({ name: 'sort', required: false, enum: DEVLOG_SORTS })
  @ApiOkResponse({ type: AdminDevlogListResponse })
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('q') q?: string,
    @Query('userId', new ParseIntPipe({ optional: true })) userId?: number,
    @Query('projectId', new ParseIntPipe({ optional: true }))
    projectId?: number,
    @Query('media') media?: string,
    @Query('status') status?: string,
    @Query('sort') sort?: string,
  ): Promise<AdminDevlogListResponse> {
    return this.service.list({
      page: Math.max(1, page),
      limit: Math.min(Math.max(1, limit), MAX_PAGE_SIZE),
      q: q?.slice(0, 200),
      userId,
      projectId,
      media: oneOf('media', media, DEVLOG_MEDIA_FILTERS, 'any'),
      status: oneOf('status', status, DEVLOG_STATUS_FILTERS, 'live'),
      sort: oneOf('sort', sort, DEVLOG_SORTS, 'newest'),
    });
  }
}
