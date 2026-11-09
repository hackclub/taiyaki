import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Request } from 'express';
import { DevlogsService } from './devlogs.service';
import { CreateDevlogDto } from './dto/create-devlog.dto';
import {
  DevlogResponse,
  DeleteDevlogResponse,
} from './dto/devlog-response.dto';
import { Public } from '../auth/public.decorator';

// Public timeline for the shareable project page. Two path segments after
// `projects/`, so it never collides with ProjectsController's `:id` route.
@ApiTags('Devlogs')
@Controller('api/projects/:projectId/devlogs')
@Public()
export class DevlogsPublicController {
  constructor(private service: DevlogsService) {}

  @Get()
  @ApiOperation({ summary: 'Public devlog timeline for a shipped project' })
  @ApiParam({ name: 'projectId', description: 'Project ID', type: Number })
  @ApiOkResponse({ type: [DevlogResponse] })
  async list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.listPublic(projectId);
  }
}

// Owner-only: list, post and delete devlogs on your own project.
@ApiTags('Devlogs (Auth)')
@ApiBearerAuth()
@Controller('api/projects/auth/:projectId/devlogs')
export class DevlogsAuthController {
  constructor(private service: DevlogsService) {}

  @Get()
  @ApiOperation({ summary: 'List devlogs on your project, newest first' })
  @ApiParam({ name: 'projectId', description: 'Project ID', type: Number })
  @ApiOkResponse({ type: [DevlogResponse] })
  async list(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: Request,
  ) {
    return this.service.listForOwner(projectId, req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Post a devlog on your project' })
  @ApiParam({ name: 'projectId', description: 'Project ID', type: Number })
  @ApiCreatedResponse({ type: DevlogResponse })
  async create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateDevlogDto,
    @Req() req: Request,
  ) {
    return this.service.create(projectId, req.user.userId, dto);
  }

  @Delete(':devlogId')
  @ApiOperation({ summary: 'Delete one of your devlogs' })
  @ApiParam({ name: 'projectId', description: 'Project ID', type: Number })
  @ApiParam({ name: 'devlogId', description: 'Devlog ID', type: Number })
  @ApiOkResponse({ type: DeleteDevlogResponse })
  async remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('devlogId', ParseIntPipe) devlogId: number,
    @Req() req: Request,
  ) {
    return this.service.remove(projectId, devlogId, req.user.userId);
  }
}
