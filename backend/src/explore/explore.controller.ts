import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { ExploreService } from './explore.service';
import {
  ExploreComment,
  ExploreDevlogPage,
  ExploreProjectPage,
  ExploreReactionsResponse,
} from './dto/explore-response.dto';
import { CreateCommentDto } from './dto/comment.dto';
import { isReactionKind, REACTION_KINDS } from './devlog-social';

class SuccessResponse {
  success: boolean;
}

const viewer = (req: Request) => ({
  userId: req.user.userId,
  roles: req.user.roles ?? [],
});

const reactionKind = (kind: string) => {
  if (!isReactionKind(kind)) {
    throw new BadRequestException(
      `Unknown reaction; use one of ${REACTION_KINDS.join(', ')}`,
    );
  }
  return kind;
};

// The dashboard's explore window: what everyone else is making. Signed-in
// users only (the global AuthGuard; banned users are already turned away
// there), and only public data: the same projects and fields the public
// project page already shows, with each author shown by the display name they
// set in their profile. People can react to and comment on devlogs.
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
    @Req() req: Request,
    @Query('cursor', new ParseIntPipe({ optional: true })) cursor?: number,
  ) {
    return this.explore.devlogs(req.user.userId, cursor);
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

  @Put('devlogs/:devlogId/reactions/:kind')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Add your reaction to a devlog' })
  @ApiParam({ name: 'kind', enum: [...REACTION_KINDS] })
  @ApiOkResponse({ type: ExploreReactionsResponse })
  async react(
    @Req() req: Request,
    @Param('devlogId', ParseIntPipe) devlogId: number,
    @Param('kind') kind: string,
  ) {
    return this.explore.react(
      devlogId,
      req.user.userId,
      reactionKind(kind),
      true,
    );
  }

  @Delete('devlogs/:devlogId/reactions/:kind')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Take your reaction off a devlog' })
  @ApiParam({ name: 'kind', enum: [...REACTION_KINDS] })
  @ApiOkResponse({ type: ExploreReactionsResponse })
  async unreact(
    @Req() req: Request,
    @Param('devlogId', ParseIntPipe) devlogId: number,
    @Param('kind') kind: string,
  ) {
    return this.explore.react(
      devlogId,
      req.user.userId,
      reactionKind(kind),
      false,
    );
  }

  @Get('devlogs/:devlogId/comments')
  @ApiOperation({ summary: "A devlog's comments, oldest first" })
  @ApiOkResponse({ type: [ExploreComment] })
  async comments(
    @Req() req: Request,
    @Param('devlogId', ParseIntPipe) devlogId: number,
  ) {
    return this.explore.comments(devlogId, viewer(req));
  }

  @Post('devlogs/:devlogId/comments')
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: 'Comment on a devlog' })
  @ApiCreatedResponse({ type: ExploreComment })
  async addComment(
    @Req() req: Request,
    @Param('devlogId', ParseIntPipe) devlogId: number,
    @Body() dto: CreateCommentDto,
  ) {
    return this.explore.addComment(devlogId, viewer(req), dto.body);
  }

  @Delete('comments/:commentId')
  @ApiOperation({
    summary: 'Delete a comment (your own, or any for admins and reviewers)',
  })
  @ApiOkResponse({ type: SuccessResponse })
  async deleteComment(
    @Req() req: Request,
    @Param('commentId', ParseIntPipe) commentId: number,
  ) {
    return this.explore.deleteComment(commentId, viewer(req));
  }
}
