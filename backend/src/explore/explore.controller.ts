import { Controller, Get, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ExploreService } from './explore.service';
import {
  ExploreDevlogPage,
  ExploreProjectPage,
} from './dto/explore-response.dto';

// The dashboard's explore window: what everyone else is making. Signed-in
// users only (the global AuthGuard), and only public data: the same projects
// and fields the public project page already shows, with each author shown by
// the display name they set in their profile.
@ApiTags('Explore')
@ApiBearerAuth()
@Controller('api/explore')
export class ExploreController {
  constructor(private explore: ExploreService) {}

  @Get('devlogs')
  @ApiOperation({
    summary: 'Newest devlogs across every project, shipped or not',
  })
  @ApiQuery({ name: 'cursor', required: false, type: Number })
  @ApiOkResponse({ type: ExploreDevlogPage })
  async devlogs(
    @Query('cursor', new ParseIntPipe({ optional: true })) cursor?: number,
  ) {
    return this.explore.devlogs(cursor);
  }

  @Get('projects')
  @ApiOperation({ summary: 'Shipped projects, newest first' })
  @ApiQuery({ name: 'cursor', required: false, type: Number })
  @ApiOkResponse({ type: ExploreProjectPage })
  async projects(
    @Query('cursor', new ParseIntPipe({ optional: true })) cursor?: number,
  ) {
    return this.explore.projects(cursor);
  }
}
