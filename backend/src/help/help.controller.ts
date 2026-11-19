import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Public } from '../auth/public.decorator';
import { HelpService } from './help.service';
import { FaqCanvasSyncService } from './faq-canvas-sync.service';
import {
  CreateFaqItemDto,
  CreateGuideDto,
  ReorderDto,
  UpdateFaqItemDto,
  UpdateGuideDto,
} from './dto/help.dto';
import {
  AdminFaqItemResponse,
  AdminGuideResponse,
  FaqCanvasStatusResponse,
  FaqItemResponse,
  GuideResponse,
  GuideSummaryResponse,
  HelpSuccessResponse,
} from './dto/help-response.dto';

// Public: the FAQ also shows on the landing page, before sign-in.
@Controller('api/help')
@Public()
export class HelpController {
  constructor(private service: HelpService) {}

  @Get('faq')
  @ApiOkResponse({ type: [FaqItemResponse] })
  listFaq() {
    return this.service.listFaq();
  }

  @Get('guides')
  @ApiOkResponse({ type: [GuideSummaryResponse] })
  listGuides() {
    return this.service.listGuides();
  }

  @Get('guides/:id')
  @ApiOkResponse({ type: GuideResponse })
  getGuide(@Param('id', ParseIntPipe) id: number) {
    return this.service.getGuide(id);
  }
}

// Admins and event viewers edit these, like announcements.
@Controller('api/help/admin')
@UseGuards(RolesGuard)
@Roles(Role.Admin, Role.EventViewer)
export class HelpAdminController {
  constructor(
    private service: HelpService,
    private canvasSync: FaqCanvasSyncService,
  ) {}

  @Get('faq')
  @ApiOkResponse({ type: [AdminFaqItemResponse] })
  listFaq() {
    return this.service.adminListFaq();
  }

  /** Whether FAQ changes are copied to the Slack canvas, and how the last copy went. */
  @Get('faq/canvas')
  @ApiOkResponse({ type: FaqCanvasStatusResponse })
  faqCanvasStatus() {
    return this.canvasSync.getStatus();
  }

  /** Rewrites the Slack canvas from the website FAQ now. */
  @Post('faq/canvas/push')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOkResponse({ type: FaqCanvasStatusResponse })
  pushFaqCanvas() {
    return this.canvasSync.push();
  }

  @Post('faq')
  @ApiCreatedResponse({ type: AdminFaqItemResponse })
  createFaq(@Body() dto: CreateFaqItemDto) {
    return this.service.createFaq(dto);
  }

  // before faq/:id so "order" isn't read as an id
  @Put('faq/order')
  @ApiOkResponse({ type: HelpSuccessResponse })
  reorderFaq(@Body() dto: ReorderDto) {
    return this.service.reorderFaq(dto.ids);
  }

  @Put('faq/:id')
  @ApiOkResponse({ type: AdminFaqItemResponse })
  updateFaq(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFaqItemDto,
  ) {
    return this.service.updateFaq(id, dto);
  }

  @Delete('faq/:id')
  @ApiOkResponse({ type: HelpSuccessResponse })
  removeFaq(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeFaq(id);
  }

  @Get('guides')
  @ApiOkResponse({ type: [AdminGuideResponse] })
  listGuides() {
    return this.service.adminListGuides();
  }

  @Post('guides')
  @ApiCreatedResponse({ type: AdminGuideResponse })
  createGuide(@Body() dto: CreateGuideDto) {
    return this.service.createGuide(dto);
  }

  @Put('guides/order')
  @ApiOkResponse({ type: HelpSuccessResponse })
  reorderGuides(@Body() dto: ReorderDto) {
    return this.service.reorderGuides(dto.ids);
  }

  @Get('guides/:id')
  @ApiOkResponse({ type: AdminGuideResponse })
  getGuide(@Param('id', ParseIntPipe) id: number) {
    return this.service.adminGetGuide(id);
  }

  @Put('guides/:id')
  @ApiOkResponse({ type: AdminGuideResponse })
  updateGuide(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGuideDto,
  ) {
    return this.service.updateGuide(id, dto);
  }

  @Delete('guides/:id')
  @ApiOkResponse({ type: HelpSuccessResponse })
  removeGuide(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeGuide(id);
  }
}
