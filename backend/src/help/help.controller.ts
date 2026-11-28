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
  Query,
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
import { FaqEditorsService } from './faq-editors.service';
import {
  AddFaqEditorDto,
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
  FaqEditorResponse,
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

// Admins and event viewers edit these, like announcements. FAQ collaborators
// (faq_editor) can edit the FAQ and guides: those routes list the role
// themselves, which overrides the class-level list.
const FAQ_EDITORS = [Role.Admin, Role.EventViewer, Role.FaqEditor];
const GUIDE_EDITORS = [Role.Admin, Role.EventViewer, Role.FaqEditor];

@Controller('api/help/admin')
@UseGuards(RolesGuard)
@Roles(Role.Admin, Role.EventViewer)
export class HelpAdminController {
  constructor(
    private service: HelpService,
    private canvasSync: FaqCanvasSyncService,
    private editors: FaqEditorsService,
  ) {}

  @Get('faq')
  @Roles(...FAQ_EDITORS)
  @ApiOkResponse({ type: [AdminFaqItemResponse] })
  listFaq() {
    return this.service.adminListFaq();
  }

  /** Whether FAQ changes are copied to the Slack canvas, and how the last copy went. */
  @Get('faq/canvas')
  @Roles(...FAQ_EDITORS)
  @ApiOkResponse({ type: FaqCanvasStatusResponse })
  faqCanvasStatus() {
    return this.canvasSync.getStatus();
  }

  /** Rewrites the Slack canvas from the website FAQ now. */
  @Post('faq/canvas/push')
  @Roles(...FAQ_EDITORS)
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOkResponse({ type: FaqCanvasStatusResponse })
  pushFaqCanvas() {
    return this.canvasSync.push();
  }

  /** FAQ collaborators: people who can edit the FAQ and guides. Admins only. */
  @Get('faq/editors')
  @Roles(Role.Admin)
  @ApiOkResponse({ type: [FaqEditorResponse] })
  listFaqEditors() {
    return this.editors.list();
  }

  /** People to add as FAQ collaborators, by name, email or Slack ID. */
  @Get('faq/editors/search')
  @Roles(Role.Admin)
  @ApiOkResponse({ type: [FaqEditorResponse] })
  searchFaqEditors(@Query('q') q: string) {
    return this.editors.search(q);
  }

  @Post('faq/editors')
  @Roles(Role.Admin)
  @HttpCode(200)
  @ApiOkResponse({ type: FaqEditorResponse })
  addFaqEditor(@Body() dto: AddFaqEditorDto) {
    return this.editors.add(dto.userId);
  }

  @Delete('faq/editors/:userId')
  @Roles(Role.Admin)
  @ApiOkResponse({ type: HelpSuccessResponse })
  removeFaqEditor(@Param('userId', ParseIntPipe) userId: number) {
    return this.editors.remove(userId);
  }

  @Post('faq')
  @Roles(...FAQ_EDITORS)
  @ApiCreatedResponse({ type: AdminFaqItemResponse })
  createFaq(@Body() dto: CreateFaqItemDto) {
    return this.service.createFaq(dto);
  }

  // before faq/:id so "order" isn't read as an id
  @Put('faq/order')
  @Roles(...FAQ_EDITORS)
  @ApiOkResponse({ type: HelpSuccessResponse })
  reorderFaq(@Body() dto: ReorderDto) {
    return this.service.reorderFaq(dto.ids);
  }

  @Put('faq/:id')
  @Roles(...FAQ_EDITORS)
  @ApiOkResponse({ type: AdminFaqItemResponse })
  updateFaq(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFaqItemDto,
  ) {
    return this.service.updateFaq(id, dto);
  }

  @Delete('faq/:id')
  @Roles(...FAQ_EDITORS)
  @ApiOkResponse({ type: HelpSuccessResponse })
  removeFaq(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeFaq(id);
  }

  @Get('guides')
  @Roles(...GUIDE_EDITORS)
  @ApiOkResponse({ type: [AdminGuideResponse] })
  listGuides() {
    return this.service.adminListGuides();
  }

  @Post('guides')
  @Roles(...GUIDE_EDITORS)
  @ApiCreatedResponse({ type: AdminGuideResponse })
  createGuide(@Body() dto: CreateGuideDto) {
    return this.service.createGuide(dto);
  }

  @Put('guides/order')
  @Roles(...GUIDE_EDITORS)
  @ApiOkResponse({ type: HelpSuccessResponse })
  reorderGuides(@Body() dto: ReorderDto) {
    return this.service.reorderGuides(dto.ids);
  }

  @Get('guides/:id')
  @Roles(...GUIDE_EDITORS)
  @ApiOkResponse({ type: AdminGuideResponse })
  getGuide(@Param('id', ParseIntPipe) id: number) {
    return this.service.adminGetGuide(id);
  }

  @Put('guides/:id')
  @Roles(...GUIDE_EDITORS)
  @ApiOkResponse({ type: AdminGuideResponse })
  updateGuide(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGuideDto,
  ) {
    return this.service.updateGuide(id, dto);
  }

  @Delete('guides/:id')
  @Roles(...GUIDE_EDITORS)
  @ApiOkResponse({ type: HelpSuccessResponse })
  removeGuide(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeGuide(id);
  }
}
