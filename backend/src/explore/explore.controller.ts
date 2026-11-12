import {
  Body,
  Controller,
  Get,
  ParseIntPipe,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { ExploreService } from './explore.service';
import {
  ExploreDevlogPage,
  ExploreProjectPage,
} from './dto/explore-response.dto';
import {
  ExploreNameSettingDto,
  ExploreNameSettingResponse,
} from './dto/explore-name.dto';

// The dashboard's explore window: what everyone else is making. Signed-in
// users only (the global AuthGuard), and only public data: the same projects
// and fields the public project page already shows, with each author named
// the way they chose in their profile.
@ApiTags('Explore')
@ApiBearerAuth()
@Controller('api/explore')
export class ExploreController {
  constructor(private explore: ExploreService) {}

  @Get('devlogs')
  @ApiOperation({
    summary: 'Newest public devlogs across all shipped projects',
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

  @Get('name-setting')
  @ApiOperation({
    summary: 'How your name shows on your devlogs and projects in explore',
  })
  @ApiOkResponse({ type: ExploreNameSettingResponse })
  async getNameSetting(
    @Req() req: Request,
  ): Promise<ExploreNameSettingResponse> {
    return this.explore.getNameSetting(req.user.userId);
  }

  @Put('name-setting')
  @ApiOperation({
    summary:
      'Choose how your name shows in explore: display name, real name or anonymous',
  })
  @ApiOkResponse({ type: ExploreNameSettingResponse })
  async setNameSetting(
    @Req() req: Request,
    @Body() dto: ExploreNameSettingDto,
  ): Promise<ExploreNameSettingResponse> {
    return this.explore.setNameSetting(req.user.userId, dto.exploreName);
  }
}
